import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';
import { MasteryService } from '../src/mastery/mastery.service';
import type { MasteryModel } from '../src/mastery/mastery.model';
import { User, UserRole } from '../src/entities/user.entity';
import { QuizAttempt, QuizResponse } from '../src/entities/quiz.entity';

/**
 * Mastery with the skill-difficulty feature, against a real database.
 * The model is a fixture where ONLY the difficulty feature has weight, so the
 * result depends on nothing but what the class (other students) did.
 */
describe('Mastery uses the class, never the student themselves (e2e)', () => {
  let app: INestApplication;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
  // z = (difficulty - 0.6) / 0.1, so a skill the class finds easy scores > 0.5
  const fixture: MasteryModel = {
    version: 2,
    features: [],
    mean: [0, 0, 0, 0, 0, 0, 0, 0.6],
    scale: [1, 1, 1, 1, 1, 1, 1, 0.1],
    coef: [0, 0, 0, 0, 0, 0, 0, 1],
    intercept: 0,
    prior: 0.5,
    priorWeight: 2,
    recentWindow: 3,
    difficulty: {
      priorWeight: 10,
      baseRate: 0.6,
      minOtherStudents: 10,
      maxAnswersPerStudent: 5,
    },
    trainedOn: { dataset: 'test-fixture', rows: 1, students: 1 },
    heldOut: { auc: 0.7, accuracy: 0.7 },
  };
  const diff = (correct: number, answers: number) =>
    (correct + 10 * 0.6) / (answers + 10);

  let service: MasteryService;
  let db: DataSource;
  let n = 0;

  const register = (email: string, role: string) =>
    request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email,
        password: 'Password123!',
        firstName: 'T',
        lastName: role,
        role,
      })
      .then((r) => (r.body as { accessToken: string }).accessToken);

  /** A course with a two-skill quiz, one student who answers everything wrong. */
  async function world(tag: string) {
    const instructor = await register(`ivy-${tag}@mc.dev`, 'instructor');
    const student = await register(`sam-${tag}@mc.dev`, 'student');
    const server = app.getHttpServer();
    const course = await request(server)
      .post('/courses')
      .set(auth(instructor))
      .send({ title: `Course ${tag}`, description: 'd', isPublished: true })
      .expect(201);
    const courseId = (course.body as { id: string }).id;
    const quiz = await request(server)
      .put(`/courses/${courseId}/quiz`)
      .set(auth(instructor))
      .send({
        title: 'Check',
        passingScore: 50,
        questions: [
          {
            skill: 'Skill A',
            text: 'A?',
            options: ['x', 'y'],
            correctIndex: 0,
          },
          {
            skill: 'Skill B',
            text: 'B?',
            options: ['x', 'y'],
            correctIndex: 0,
          },
        ],
      })
      .expect(200);
    const quizId = (quiz.body as { id: string }).id;
    await request(server)
      .post(`/enrollments/courses/${courseId}`)
      .set(auth(student))
      .expect(201);
    // the student's OWN answers: wrong on both skills, 3 times. If these leaked
    // into their own feature the expectations below would not hold.
    for (let i = 0; i < 3; i++) {
      await request(server)
        .post(`/courses/${courseId}/quiz/attempts`)
        .set(auth(student))
        .send({ answers: [1, 1] })
        .expect(201);
    }
    return { courseId, quizId, student };
  }

  /** Another student's answers, written straight to the database. */
  async function classmate(
    quizId: string,
    answers: { skill: string; correct: boolean }[],
  ) {
    n++;
    const user = await db.getRepository(User).save(
      db.getRepository(User).create({
        email: `mate${n}@mc.dev`,
        password: 'x',
        firstName: 'Mate',
        lastName: `${n}`,
        role: UserRole.STUDENT,
      }),
    );
    const attempt = await db.getRepository(QuizAttempt).save(
      db.getRepository(QuizAttempt).create({
        quizId,
        studentId: user.id,
        score: 0,
        passed: false,
      }),
    );
    for (const [i, a] of answers.entries()) {
      await db.getRepository(QuizResponse).insert({
        attemptId: attempt.id,
        quizId,
        studentId: user.id,
        skill: a.skill,
        selectedIndex: a.correct ? 0 : 1,
        correct: a.correct,
        // strictly increasing so "first N answers" is well defined
        createdAt: new Date(Date.now() + n * 10_000 + i * 1000),
      });
    }
  }

  const mastery = async (courseId: string, student: string) => {
    const res = await request(app.getHttpServer())
      .get(`/courses/${courseId}/mastery/me`)
      .set(auth(student))
      .expect(200);
    const skills = (
      res.body as {
        skills: { skill: string; mastery: number; usesClassData: boolean }[];
      }
    ).skills;
    return (name: string) => skills.find((s) => s.skill === name)!;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get(DataSource);
    await db.synchronize(true);
    service = app.get(MasteryService);
    service.model = fixture;
  });

  afterAll(async () => {
    await app.close();
  });

  it('feeds on the other students only: own answers excluded, first 5 answers each, flagged as used', async () => {
    const { courseId, quizId, student } = await world('big');
    // Skill A: 11 classmates answer once, correctly; a 12th answers 8 times
    // (5 right, then 3 wrong). Only each student's first 5 count:
    // 12 students, 11 + 5 = 16 correct of 16 answers.
    for (let i = 0; i < 11; i++) {
      await classmate(quizId, [
        { skill: 'Skill A', correct: true },
        { skill: 'Skill B', correct: false },
      ]);
    }
    await classmate(quizId, [
      ...Array.from({ length: 5 }, () => ({ skill: 'Skill A', correct: true })),
      ...Array.from({ length: 3 }, () => ({
        skill: 'Skill A',
        correct: false,
      })),
      { skill: 'Skill B', correct: false },
    ]);

    const get = await mastery(courseId, student);
    // Skill A is easy for the class, Skill B is hard: the student's own (all wrong)
    // history has no weight in this fixture, so only the class can explain the gap.
    expect(get('Skill A').mastery).toBeCloseTo(
      sigmoid((diff(16, 16) - 0.6) / 0.1),
      3,
    );
    expect(get('Skill B').mastery).toBeCloseTo(
      sigmoid((diff(0, 12) - 0.6) / 0.1),
      3,
    );
    expect(get('Skill A').mastery).toBeGreaterThan(0.5);
    expect(get('Skill B').mastery).toBeLessThan(0.5);
    expect(get('Skill A').usesClassData).toBe(true);
    expect(get('Skill B').usesClassData).toBe(true);
  });

  it('stays neutral with fewer than 10 other students, whatever they answered', async () => {
    const { courseId, quizId, student } = await world('small');
    for (let i = 0; i < 9; i++) {
      await classmate(quizId, [
        { skill: 'Skill A', correct: true },
        { skill: 'Skill B', correct: false },
      ]);
    }
    const get = await mastery(courseId, student);
    expect(get('Skill A').mastery).toBeCloseTo(0.5, 3); // neutral: z = 0
    expect(get('Skill B').mastery).toBeCloseTo(0.5, 3);
    expect(get('Skill A').usesClassData).toBe(false);
  });

  it('never counts the student themselves: alone in a course, difficulty is neutral', async () => {
    const { courseId, student } = await world('alone');
    const get = await mastery(courseId, student);
    expect(get('Skill A').mastery).toBeCloseTo(0.5, 3);
    expect(get('Skill A').usesClassData).toBe(false);
  });

  it("does not mix courses: another course's class has no effect", async () => {
    const other = await world('other');
    for (let i = 0; i < 12; i++) {
      await classmate(other.quizId, [{ skill: 'Skill A', correct: true }]);
    }
    const { courseId, student } = await world('isolated');
    const get = await mastery(courseId, student);
    expect(get('Skill A').usesClassData).toBe(false);
    expect(get('Skill A').mastery).toBeCloseTo(0.5, 3);
  });
});
