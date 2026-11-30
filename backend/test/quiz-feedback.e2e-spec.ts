import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';

/** Quiz feedback: when students see the right answers and explanations, and when they must not. */
describe('Quiz feedback (e2e)', () => {
  let app: INestApplication;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const server = () => app.getHttpServer() as Parameters<typeof request>[0];

  const register = (email: string, role: 'student' | 'instructor') =>
    request(server())
      .post('/auth/register')
      .send({
        email,
        password: 'Password123!',
        firstName: 'T',
        lastName: role,
        role,
      })
      .then((r) => (r.body as { accessToken: string }).accessToken);

  let ivy: string; // owns the course
  let olga: string; // another instructor
  let sam: string; // enrolled student
  let sue: string; // not enrolled
  let courseId: string;
  const quizUrl = () => `/courses/${courseId}/quiz`;

  type OwnerQuiz = {
    title: string;
    passingScore: number;
    revealAnswers: string;
    questions: {
      id: string;
      text: string;
      options: string[];
      correctIndex: number;
      explanation: string | null;
    }[];
  };
  const ownerQuiz = () =>
    request(server())
      .get(quizUrl())
      .set(auth(ivy))
      .expect(200)
      .then((r) => r.body as OwnerQuiz);
  /** Re-saves the quiz as the owner, keeping question ids, with some fields changed. */
  const resave = async (
    patch: { revealAnswers?: string },
    explanations?: (string | undefined)[],
  ) => {
    const q = await ownerQuiz();
    return request(server())
      .put(quizUrl())
      .set(auth(ivy))
      .send({
        title: q.title,
        passingScore: q.passingScore,
        ...patch,
        questions: q.questions.map((x, i) => ({
          id: x.id,
          text: x.text,
          options: x.options,
          correctIndex: x.correctIndex,
          ...(explanations
            ? { explanation: explanations[i] }
            : { explanation: x.explanation ?? undefined }),
        })),
      });
  };
  const attempt = (answers: number[], token = sam) =>
    request(server())
      .post(`${quizUrl()}/attempts`)
      .set(auth(token))
      .send({ answers });

  type Attempt = {
    score: number;
    passed: boolean;
    results: boolean[];
    answersRevealed: boolean;
    revealPolicy: string;
    review: {
      questionId: string;
      selectedIndex: number;
      correct: boolean;
      correctIndex?: number;
      explanation?: string | null;
    }[];
  };
  const mustNotLeak = (body: unknown) => {
    const text = JSON.stringify(body);
    expect(text).not.toContain('correctIndex');
    expect(text).not.toContain('explanation');
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    await app.get(DataSource).synchronize(true);

    ivy = await register('ivy@qf.dev', 'instructor');
    olga = await register('olga@qf.dev', 'instructor');
    sam = await register('sam@qf.dev', 'student');
    sue = await register('sue@qf.dev', 'student');

    const course = await request(server())
      .post('/courses')
      .set(auth(ivy))
      .send({ title: 'Quiz course', description: 'd', isPublished: true })
      .expect(201);
    courseId = (course.body as { id: string }).id;
    await request(server())
      .post(`/enrollments/courses/${courseId}`)
      .set(auth(sam))
      .expect(201);

    await request(server())
      .put(quizUrl())
      .set(auth(ivy))
      .send({
        title: 'Check',
        passingScore: 60,
        questions: [
          {
            text: 'Q1?',
            options: ['a', 'b', 'c'],
            correctIndex: 1,
            explanation: 'Because b.',
          },
          {
            text: 'Q2?',
            options: ['x', 'y'],
            correctIndex: 0,
            explanation: 'Because x.',
          },
          { text: 'Q3?', options: ['p', 'q'], correctIndex: 1 },
        ],
      })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('the quiz a student opens never carries the answer key or the explanations', async () => {
    const res = await request(server())
      .get(quizUrl())
      .set(auth(sam))
      .expect(200);
    mustNotLeak(res.body);
    expect((res.body as { revealAnswers: string }).revealAnswers).toBe(
      'after_attempt',
    );
    await request(server()).get(quizUrl()).set(auth(sue)).expect(403);
  });

  it('the owner sees the key and the explanations (null where none was written)', async () => {
    const q = await ownerQuiz();
    expect(q.revealAnswers).toBe('after_attempt'); // the default
    expect(q.questions.map((x) => x.correctIndex)).toEqual([1, 0, 1]);
    expect(q.questions.map((x) => x.explanation)).toEqual([
      'Because b.',
      'Because x.',
      null,
    ]);
  });

  it('by default an attempt shows, per question, the answer given, whether it was right, the right answer and why', async () => {
    const res = await attempt([0, 1, 0]).expect(201); // all wrong
    const body = res.body as Attempt;
    expect(body).toMatchObject({
      score: 0,
      passed: false,
      answersRevealed: true,
      revealPolicy: 'after_attempt',
      results: [false, false, false],
    });
    expect(body.review.map((r) => r.selectedIndex)).toEqual([0, 1, 0]);
    expect(body.review.map((r) => r.correct)).toEqual([false, false, false]);
    expect(body.review.map((r) => r.correctIndex)).toEqual([1, 0, 1]);
    expect(body.review.map((r) => r.explanation)).toEqual([
      'Because b.',
      'Because x.',
      null,
    ]);
    // the review is in question order and points at real questions
    const q = await ownerQuiz();
    expect(body.review.map((r) => r.questionId)).toEqual(
      q.questions.map((x) => x.id),
    );
  });

  it('a right answer is marked right, and its explanation is still shown', async () => {
    const body = (await attempt([1, 1, 1]).expect(201)).body as Attempt; // Q1 and Q3 right
    expect(body.review.map((r) => r.correct)).toEqual([true, false, true]);
    expect(body.review[0]).toMatchObject({
      selectedIndex: 1,
      correctIndex: 1,
      explanation: 'Because b.',
    });
  });

  it('after_pass: a failed attempt shows only right or wrong, a passing one shows everything', async () => {
    await resave({ revealAnswers: 'after_pass' }).then((r) => {
      expect(r.status).toBe(200);
    });

    const failed = await attempt([0, 1, 0]).expect(201); // 0%
    expect(failed.body).toMatchObject({
      passed: false,
      answersRevealed: false,
      revealPolicy: 'after_pass',
      results: [false, false, false],
    });
    mustNotLeak(failed.body);
    expect((failed.body as Attempt).review.map((r) => r.correct)).toEqual([
      false,
      false,
      false,
    ]);

    // Q1 and Q3 right = 67%, which meets the 60% pass mark
    const passed = (await attempt([1, 1, 1]).expect(201)).body as Attempt;
    expect(passed).toMatchObject({ passed: true, answersRevealed: true });
    expect(passed.review.map((r) => r.correctIndex)).toEqual([1, 0, 1]);
    expect(passed.review[1].explanation).toBe('Because x.');
  });

  it('never: even a perfect attempt reveals only which answers were right', async () => {
    expect((await resave({ revealAnswers: 'never' })).status).toBe(200);
    for (const answers of [
      [1, 0, 1],
      [0, 1, 0],
    ]) {
      const res = await attempt(answers).expect(201);
      expect(res.body).toMatchObject({
        answersRevealed: false,
        revealPolicy: 'never',
      });
      mustNotLeak(res.body);
    }
  });

  it('the attempt history never carries the key or the explanations, under any policy', async () => {
    for (const policy of ['after_attempt', 'never']) {
      await resave({ revealAnswers: policy });
      const res = await request(server())
        .get(`${quizUrl()}/attempts/mine`)
        .set(auth(sam))
        .expect(200);
      mustNotLeak(res.body);
    }
  });

  it('saving without revealAnswers keeps the current setting; the setting and explanations round-trip', async () => {
    await resave({ revealAnswers: 'after_pass' });
    expect((await ownerQuiz()).revealAnswers).toBe('after_pass');
    await resave({}); // field left out
    expect((await ownerQuiz()).revealAnswers).toBe('after_pass');

    // edit one explanation, trim another, clear the third
    const before = await ownerQuiz();
    const res = await resave({}, ['  Because b, not a.  ', '', undefined]);
    expect(res.status).toBe(200);
    const after = await ownerQuiz();
    expect(after.questions.map((x) => x.explanation)).toEqual([
      'Because b, not a.',
      null, // an empty string clears it
      null,
    ]);
    // same questions: ids are kept, so answer history stays linked
    expect(after.questions.map((x) => x.id)).toEqual(
      before.questions.map((x) => x.id),
    );
  });

  it('validates the setting and the explanation length, and only the course owner may change either', async () => {
    const q = await ownerQuiz();
    const body = (over: Record<string, unknown>, explanation?: string) => ({
      title: q.title,
      passingScore: q.passingScore,
      questions: q.questions.map((x) => ({
        id: x.id,
        text: x.text,
        options: x.options,
        correctIndex: x.correctIndex,
        explanation,
      })),
      ...over,
    });
    const put = (token: string, b: unknown) =>
      request(server())
        .put(quizUrl())
        .set(auth(token))
        .send(b as object);

    await put(ivy, body({ revealAnswers: 'whenever' })).expect(400);
    await put(ivy, body({}, 'x'.repeat(1001))).expect(400);
    await put(ivy, body({}, 'x'.repeat(1000))).expect(200); // the limit itself is fine
    await put(olga, body({ revealAnswers: 'never' })).expect(403);
    await put(sam, body({ revealAnswers: 'never' })).expect(403);
    expect((await ownerQuiz()).revealAnswers).toBe('after_pass'); // unchanged
  });
});
