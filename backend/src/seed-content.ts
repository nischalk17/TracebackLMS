import { DataSource } from 'typeorm';
import { Course } from './entities/course.entity';
import { Module, ModuleType } from './entities/module.entity';
import { Quiz, QuizQuestion } from './entities/quiz.entity';
import { User } from './entities/user.entity';
import { CS_COURSES } from './seed-cs-courses';

interface DemoQuestion {
  skill: string;
  text: string;
  options: string[];
  correctIndex: number;
  /** Why the right answer is right; shown to students after an attempt. */
  explanation?: string;
}

interface DemoQuiz {
  courseTitle: string;
  title: string;
  passingScore: number;
  questions: DemoQuestion[];
}

/** Explanations for the two original demo quizzes, by question text. */
const ORIGINAL_EXPLANATIONS: Record<string, string> = {
  'What does TypeScript add to JavaScript?':
    'TypeScript adds static types on top of JavaScript and compiles down to plain JavaScript. It does not replace the runtime or add a database.',
  'When are TypeScript type errors reported?':
    'The compiler checks types before the code runs, so many bugs are caught at compile time instead of in production.',
  'Which keyword declares a reusable object shape?':
    'An interface describes the shape of an object so it can be reused. import brings in modules and await waits for a promise.',
  'Can a class implement an interface?':
    'Yes: a class can use implements to promise it has the members an interface describes, and the compiler checks the promise.',
  'What does function id<T>(x: T): T use?':
    'The <T> is a type parameter, which makes the function generic: it works for any type, and the return type matches the input.',
  'What does Array<string> mean?':
    'Array<string> is a generic array type whose elements are all strings. string[] is the same type written differently.',
  'Which building block holds business logic in Nest?':
    'Providers (services) hold the logic and are injected where needed. Controllers only handle HTTP, pipes validate or transform input, and guards authorize requests.',
  'Which class handles incoming HTTP routes?':
    'A controller maps routes to handler methods. A repository talks to the database.',
  'Which library validates DTO classes in Nest?':
    'class-validator decorators on DTO classes, used by ValidationPipe, reject bad input. lodash and axios do not validate DTOs.',
  'What does whitelist: true do in ValidationPipe?':
    'whitelist removes any property that has no validation decorator, which stops clients from sending unexpected fields (mass assignment).',
  'What does a JWT guard check?':
    'A JWT guard verifies the signed token sent with the request and rejects requests without a valid one. It does not look at the database schema.',
};

/** Demo courses, modules and quizzes. Idempotent: existing titles are skipped. */
export async function seedContent(ds: DataSource, instructor: User) {
  const courseRepo = ds.getRepository(Course);
  const moduleRepo = ds.getRepository(Module);

  const demoCourses = [
    {
      title: 'TypeScript Fundamentals',
      description:
        'Types, interfaces, generics and the tooling you need to write safer JavaScript.',
      isPublished: true,
      modules: [
        {
          title: 'Why TypeScript?',
          type: ModuleType.TEXT,
          content:
            'TypeScript adds static types to JavaScript so many bugs are caught before you run the code.',
        },
        {
          title: 'Types and interfaces',
          type: ModuleType.VIDEO,
          videoUrl: 'https://www.youtube.com/watch?v=zQnBQ4tB3ZA',
        },
        {
          title: 'Generics',
          type: ModuleType.TEXT,
          content:
            'Generics let you write reusable code that stays type safe: function id<T>(x: T): T.',
        },
      ],
    },
    {
      title: 'Intro to REST APIs with NestJS',
      description:
        'Build a REST API with controllers, providers, DTO validation and JWT auth.',
      isPublished: true,
      modules: [
        {
          title: 'Modules, controllers, providers',
          type: ModuleType.TEXT,
          content:
            'A Nest app is a tree of modules. Controllers handle HTTP, providers hold the logic.',
        },
        {
          title: 'Validation with DTOs',
          type: ModuleType.TEXT,
          content:
            'class-validator decorators on DTO classes plus ValidationPipe reject bad input.',
        },
      ],
    },
    // Computer-science demo courses: lesson text is the corpus the study assistant's
    // retrieval was evaluated on, plus one code example per lesson (seed-cs-courses.ts).
    ...CS_COURSES.map((c) => ({
      title: c.title,
      description: c.description,
      isPublished: true,
      modules: c.lessons.map((l) => ({
        title: l.title,
        type: ModuleType.TEXT,
        content: l.content,
      })),
    })),
    {
      title: 'Draft: Advanced SQL (unpublished)',
      description: 'A draft course, visible to its instructor only.',
      isPublished: false,
      modules: [],
    },
  ];

  for (const [i, data] of demoCourses.entries()) {
    if (await courseRepo.exists({ where: { title: data.title } })) continue;
    const { modules, ...courseData } = data;
    const course = await courseRepo.save(
      courseRepo.create({ ...courseData, instructorId: instructor.id }),
    );
    await moduleRepo.save(
      modules.map((m, order) =>
        moduleRepo.create({ ...m, order, courseId: course.id }),
      ),
    );
    console.log(`Seeded course ${i + 1}: ${data.title}`);
  }

  // demo quizzes; every question carries a skill tag for knowledge tracing
  const demoQuizzes: DemoQuiz[] = [
    {
      courseTitle: 'TypeScript Fundamentals',
      title: 'TypeScript basics check',
      passingScore: 60,
      questions: [
        {
          skill: 'Static typing',
          text: 'What does TypeScript add to JavaScript?',
          options: ['Static types', 'A new runtime', 'A database'],
          correctIndex: 0,
        },
        {
          skill: 'Static typing',
          text: 'When are TypeScript type errors reported?',
          options: ['At compile time', 'Only in production', 'Never'],
          correctIndex: 0,
        },
        {
          skill: 'Interfaces',
          text: 'Which keyword declares a reusable object shape?',
          options: ['interface', 'import', 'await'],
          correctIndex: 0,
        },
        {
          skill: 'Interfaces',
          text: 'Can a class implement an interface?',
          options: ['Yes', 'No'],
          correctIndex: 0,
        },
        {
          skill: 'Generics',
          text: 'What does function id<T>(x: T): T use?',
          options: ['A decorator', 'A generic', 'A namespace'],
          correctIndex: 1,
        },
        {
          skill: 'Generics',
          text: 'What does Array<string> mean?',
          options: ['An array of strings', 'A string of arrays'],
          correctIndex: 0,
        },
      ],
    },
    {
      courseTitle: 'Intro to REST APIs with NestJS',
      title: 'NestJS essentials',
      passingScore: 60,
      questions: [
        {
          skill: 'Modules and providers',
          text: 'Which building block holds business logic in Nest?',
          options: ['A provider (service)', 'A pipe', 'A guard'],
          correctIndex: 0,
        },
        {
          skill: 'Modules and providers',
          text: 'Which class handles incoming HTTP routes?',
          options: ['Controller', 'Repository'],
          correctIndex: 0,
        },
        {
          skill: 'Validation',
          text: 'Which library validates DTO classes in Nest?',
          options: ['class-validator', 'lodash', 'axios'],
          correctIndex: 0,
        },
        {
          skill: 'Validation',
          text: 'What does whitelist: true do in ValidationPipe?',
          options: [
            'Strips properties without decorators',
            'Allows every property',
            'Disables validation',
          ],
          correctIndex: 0,
        },
        {
          skill: 'Authentication',
          text: 'What does a JWT guard check?',
          options: ['A signed token on the request', 'The database schema'],
          correctIndex: 0,
        },
      ],
    },
    ...CS_COURSES.map((c) => ({
      courseTitle: c.title,
      title: c.quiz.title,
      passingScore: c.quiz.passingScore,
      questions: c.quiz.questions,
    })),
  ];

  for (const quiz of demoQuizzes) {
    for (const q of quiz.questions) {
      if (!q.explanation) q.explanation = ORIGINAL_EXPLANATIONS[q.text];
    }
  }

  for (const demo of demoQuizzes) {
    const course = await courseRepo.findOne({
      where: { title: demo.courseTitle },
    });
    const quizRepo = ds.getRepository(Quiz);
    if (
      !course ||
      (await quizRepo.exists({ where: { courseId: course.id } }))
    ) {
      continue;
    }
    const quiz = await quizRepo.save(
      quizRepo.create({
        courseId: course.id,
        title: demo.title,
        passingScore: demo.passingScore,
      }),
    );
    const questionRepo = ds.getRepository(QuizQuestion);
    await questionRepo.save(
      demo.questions.map((q, order) =>
        questionRepo.create({ ...q, order, quizId: quiz.id }),
      ),
    );
    console.log(`Seeded quiz: ${demo.title}`);
  }

  // Explanations were added after the first seed. Fill in any that are still empty, matching by
  // question text, so a database seeded earlier gets them too. An explanation an instructor wrote
  // is never overwritten (one cleared on purpose in a demo quiz comes back on the next seed).
  const questionRepo = ds.getRepository(QuizQuestion);
  let filled = 0;
  for (const demo of demoQuizzes) {
    const course = await courseRepo.findOne({
      where: { title: demo.courseTitle },
    });
    const quiz = course
      ? await ds.getRepository(Quiz).findOne({ where: { courseId: course.id } })
      : null;
    if (!quiz) continue;
    const stored = await questionRepo.find({ where: { quizId: quiz.id } });
    for (const q of stored) {
      const wanted = demo.questions.find((d) => d.text === q.text)?.explanation;
      if (wanted && !q.explanation) {
        q.explanation = wanted;
        await questionRepo.save(q);
        filled++;
      }
    }
  }
  if (filled) {
    console.log(`Added explanations to ${filled} existing demo quiz questions`);
  }
}
