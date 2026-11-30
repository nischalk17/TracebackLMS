import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';

/** Instructor approval: asking to teach does not make you an instructor until an admin says so. */
describe('Instructor approval (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let before: string | undefined;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const server = () => app.getHttpServer() as Parameters<typeof request>[0];

  const register = (email: string, role: 'student' | 'instructor') =>
    request(server()).post('/auth/register').send({
      email,
      password: 'Password123!',
      firstName: 'T',
      lastName: role,
      role,
    });
  const asBody = (res: request.Response) =>
    res.body as {
      accessToken: string;
      id: string;
      role: string;
      instructorRequestStatus: string | null;
    };
  const createCourse = (token: string) =>
    request(server())
      .post('/courses')
      .set(auth(token))
      .send({ title: 'Mine', description: 'd', isPublished: false });
  const profile = (token: string) =>
    request(server())
      .get('/auth/profile')
      .set(auth(token))
      .then(
        (r) =>
          r.body as {
            role: string;
            instructorRequestStatus: string | null;
          },
      );
  const requests = (token: string) =>
    request(server())
      .get('/admin/instructor-requests')
      .set(auth(token))
      .then(
        (r) =>
          r.body as {
            items: {
              id: string;
              email: string;
              instructorRequestStatus: string;
            }[];
            pending: number;
          },
      );

  let admin: string;
  let anna: { token: string; id: string }; // will be approved
  let ben: { token: string; id: string }; // will be rejected, then ask again
  let cara: { token: string; id: string }; // admin changes her role by hand
  let plain: { token: string; id: string }; // a normal student

  beforeAll(async () => {
    before = process.env.INSTRUCTOR_SIGNUP;
    process.env.INSTRUCTOR_SIGNUP = 'approval'; // the default; the shared test setup uses "open"
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get(DataSource);
    await db.synchronize(true);

    const a = asBody(await register('admin@ia.dev', 'student').expect(201));
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [a.id]);
    admin = a.accessToken; // the role is read from the database, so the old token is an admin now
  });

  afterAll(async () => {
    if (before === undefined) delete process.env.INSTRUCTOR_SIGNUP;
    else process.env.INSTRUCTOR_SIGNUP = before;
    await app.close();
  });

  it('registering as an instructor creates a student with a pending request, who cannot teach yet', async () => {
    const res = asBody(await register('anna@ia.dev', 'instructor').expect(201));
    expect(res.role).toBe('student');
    expect(res.instructorRequestStatus).toBe('pending');
    anna = { token: res.accessToken, id: res.id };

    await createCourse(anna.token).expect(403); // not an instructor yet
    expect(await profile(anna.token)).toMatchObject({
      role: 'student',
      instructorRequestStatus: 'pending',
    });

    ben = await mk('ben@ia.dev');
    cara = await mk('cara@ia.dev');
  });

  async function mk(email: string) {
    const r = asBody(await register(email, 'instructor').expect(201));
    return { token: r.accessToken, id: r.id };
  }

  it('a normal student has no request, and does not appear in the admin list', async () => {
    const res = asBody(await register('plain@ia.dev', 'student').expect(201));
    expect(res.instructorRequestStatus).toBeNull();
    plain = { token: res.accessToken, id: res.id };
    const list = await requests(admin);
    expect(list.items.map((i) => i.email)).not.toContain('plain@ia.dev');
  });

  it('the admin sees the pending requests, oldest first, without any password', async () => {
    const res = await request(server())
      .get('/admin/instructor-requests')
      .set(auth(admin))
      .expect(200);
    const body = res.body as {
      items: { email: string; instructorRequestStatus: string }[];
      pending: number;
    };
    expect(body.pending).toBe(3);
    expect(body.items.map((i) => i.email)).toEqual([
      'anna@ia.dev',
      'ben@ia.dev',
      'cara@ia.dev',
    ]);
    expect(JSON.stringify(body)).not.toContain('password');
  });

  it('only admins can see or decide on requests', async () => {
    await request(server()).get('/admin/instructor-requests').expect(401);
    for (const who of [plain.token, anna.token]) {
      await request(server())
        .get('/admin/instructor-requests')
        .set(auth(who))
        .expect(403);
      await request(server())
        .post(`/admin/instructor-requests/${anna.id}/approve`)
        .set(auth(who))
        .expect(403);
      await request(server())
        .post(`/admin/instructor-requests/${anna.id}/reject`)
        .set(auth(who))
        .expect(403);
    }
    // nothing changed
    expect((await profile(anna.token)).role).toBe('student');
  });

  it('approving makes the person an instructor at once, with the token they already have', async () => {
    await request(server())
      .post(`/admin/instructor-requests/${anna.id}/approve`)
      .set(auth(admin))
      .expect(201);
    await createCourse(anna.token).expect(201); // same token, no re-login
    expect(await profile(anna.token)).toMatchObject({
      role: 'instructor',
      instructorRequestStatus: null,
    });
    const list = await requests(admin);
    expect(list.items.map((i) => i.email)).not.toContain('anna@ia.dev');
    expect(list.pending).toBe(2);
    // approving again: there is no request any more
    await request(server())
      .post(`/admin/instructor-requests/${anna.id}/approve`)
      .set(auth(admin))
      .expect(400);
  });

  it('rejecting keeps them a student, shows the refusal, and can only happen to a pending request', async () => {
    await request(server())
      .post(`/admin/instructor-requests/${ben.id}/reject`)
      .set(auth(admin))
      .expect(201);
    await createCourse(ben.token).expect(403);
    expect(await profile(ben.token)).toMatchObject({
      role: 'student',
      instructorRequestStatus: 'rejected',
    });
    const list = await requests(admin);
    expect(list.items.find((i) => i.email === 'ben@ia.dev')).toMatchObject({
      instructorRequestStatus: 'rejected',
    });
    expect(list.pending).toBe(1);
    await request(server())
      .post(`/admin/instructor-requests/${ben.id}/reject`)
      .set(auth(admin))
      .expect(400);
  });

  it('a rejected student can ask again; instructors and admins cannot ask', async () => {
    const res = await request(server())
      .post('/auth/instructor-request')
      .set(auth(ben.token))
      .expect(201);
    expect(res.body).toEqual({ instructorRequestStatus: 'pending' });
    expect((await profile(ben.token)).instructorRequestStatus).toBe('pending');

    // asking twice while pending is harmless
    await request(server())
      .post('/auth/instructor-request')
      .set(auth(ben.token))
      .expect(201);

    for (const who of [anna.token, admin]) {
      await request(server())
        .post('/auth/instructor-request')
        .set(auth(who))
        .expect(400);
    }
    await request(server()).post('/auth/instructor-request').expect(401);
  });

  it('a plain student can ask later too, and a role change by hand settles an open request', async () => {
    await request(server())
      .post('/auth/instructor-request')
      .set(auth(plain.token))
      .expect(201);
    expect((await requests(admin)).items.map((i) => i.email)).toContain(
      'plain@ia.dev',
    );

    // the admin promotes Cara with the existing role endpoint instead of the request buttons
    await request(server())
      .patch(`/admin/users/${cara.id}/role`)
      .set(auth(admin))
      .send({ role: 'instructor' })
      .expect(200);
    expect(await profile(cara.token)).toMatchObject({
      role: 'instructor',
      instructorRequestStatus: null,
    });
    expect((await requests(admin)).items.map((i) => i.email)).not.toContain(
      'cara@ia.dev',
    );
  });

  it('rejects approving someone with no request, an unknown user and a malformed id', async () => {
    const ghost = '00000000-0000-4000-8000-000000000000';
    const a = await asAdminPost(plainNoRequest());
    expect(a).toBe(400);
    await request(server())
      .post(`/admin/instructor-requests/${ghost}/approve`)
      .set(auth(admin))
      .expect(404);
    await request(server())
      .post(`/admin/instructor-requests/not-a-uuid/approve`)
      .set(auth(admin))
      .expect(400);

    async function plainNoRequest() {
      const r = asBody(await register('noask@ia.dev', 'student').expect(201));
      return r.id;
    }
    async function asAdminPost(idPromise: Promise<string>) {
      const id = await idPromise;
      const res = await request(server())
        .post(`/admin/instructor-requests/${id}/approve`)
        .set(auth(admin));
      return res.status;
    }
  });

  it('people who were instructors before approval existed keep their role', async () => {
    // an instructor created while sign-up was open (as on the live demo before this change)
    process.env.INSTRUCTOR_SIGNUP = 'open';
    const old = asBody(await register('old@ia.dev', 'instructor').expect(201));
    process.env.INSTRUCTOR_SIGNUP = 'approval';
    expect(old.role).toBe('instructor');
    const login = await request(server())
      .post('/auth/login')
      .send({ email: 'old@ia.dev', password: 'Password123!' })
      .expect(201);
    expect((login.body as { role: string }).role).toBe('instructor');
    await createCourse(old.accessToken).expect(201);
  });

  it('INSTRUCTOR_SIGNUP=open restores instant instructors and turns requests off', async () => {
    process.env.INSTRUCTOR_SIGNUP = 'open';
    try {
      const res = asBody(
        await register('open@ia.dev', 'instructor').expect(201),
      );
      expect(res.role).toBe('instructor');
      expect(res.instructorRequestStatus).toBeNull();
      await createCourse(res.accessToken).expect(201);
      const stu = asBody(await register('stu@ia.dev', 'student').expect(201));
      await request(server())
        .post('/auth/instructor-request')
        .set(auth(stu.accessToken))
        .expect(400);
    } finally {
      process.env.INSTRUCTOR_SIGNUP = 'approval';
    }
  });

  it('login and profile tell the UI which mode the server is in', async () => {
    const mode = async () => {
      const login = await request(server())
        .post('/auth/login')
        .send({ email: 'plain@ia.dev', password: 'Password123!' })
        .expect(201);
      const body = login.body as {
        accessToken: string;
        instructorSignup: string;
      };
      const prof = await request(server())
        .get('/auth/profile')
        .set(auth(body.accessToken))
        .expect(200);
      expect((prof.body as { instructorSignup: string }).instructorSignup).toBe(
        body.instructorSignup,
      );
      return body.instructorSignup;
    };
    expect(await mode()).toBe('approval');
    process.env.INSTRUCTOR_SIGNUP = 'open';
    try {
      expect(await mode()).toBe('open');
    } finally {
      process.env.INSTRUCTOR_SIGNUP = 'approval';
    }
  });
});
