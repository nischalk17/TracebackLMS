# Traceback LMS

*Find where it went wrong.*

**Live demo: <https://traceback-lms.vercel.app>** (API docs: <https://tracebacklms.onrender.com/docs>). Log in with the [demo accounts](#demo-credentials). The API runs on a free tier and sleeps when idle, so the first request after a quiet spell can take up to a minute.

A learning platform for computer science. Instructors build skill-tagged courses and quizzes; students see where they are strong and where they need practice, and instructors see where a whole class is struggling. Built with React, NestJS and PostgreSQL, with role-based access, a documented REST API, a **knowledge-tracing model** trained on real student data (ASSISTments, held-out AUC 0.72) that powers per-skill mastery, and an **AI study assistant** that answers from a course's own lessons. See [Machine learning](#machine-learning).

The name is the Python/JavaScript term for the report of where a program failed. Here it means the same thing for a learner: trace a wrong answer back to the skill behind it.

## Screenshots

Taken from the seeded demo data (the other learners are synthetic). Light theme unless noted.

<table>
<tr>
<td valign="top"><b>Course catalog</b><br><br><img src="screenshots/01-catalog.png" alt="Course catalog with five courses, each showing its module count and instructor"></td>
<td valign="top"><b>A lesson with a code example</b><br><br><img src="screenshots/02-lesson-code.png" alt="A lesson window with paragraphs and a formatted Python code block"></td>
</tr>
<tr>
<td valign="top"><b>Quiz review: the answer you chose, the right answer and why</b><br><br><img src="screenshots/03-quiz-review.png" alt="Quiz review showing a passed banner, a wrong answer marked Incorrect with the right option and an explanation, and a correct answer"></td>
<td valign="top"><b>Mastery from the trained model, adjusted for the class</b><br><br><img src="screenshots/04-mastery.png" alt="Per-skill mastery bars from a model trained on ASSISTments data, with a note where classmates answers were used"></td>
</tr>
<tr>
<td valign="top"><b>Ask this course: a cited answer from the lessons</b><br><br><img src="screenshots/05-assistant.png" alt="Study assistant answer with citations and the list of passages searched, cited ones highlighted"></td>
<td valign="top"><b>Instructor view: weakest skills per course</b><br><br><img src="screenshots/06-instructor-analytics.png" alt="Instructor course list showing students, average progress and the weakest skills of each course"></td>
</tr>
<tr>
<td valign="top"><b>Admin: instructor requests awaiting approval</b><br><br><img src="screenshots/07-admin-requests.png" alt="Admin card listing a pending instructor request with Approve and Reject buttons"></td>
<td valign="top"><b>Dark mode: a wrong answer in the quiz review</b><br><br><img src="screenshots/09-dark-quiz-review.png" alt="A wrong quiz answer in dark mode with the right option, the explanation and a lesson button"></td>
</tr>
<tr>
<td valign="top" colspan="2" align="center"><b>On a phone</b><br><br><img src="screenshots/08-phone-lesson.png" alt="A DNS lesson on a phone-sized screen with a code block that fits" width="280"></td>
</tr>
</table>

## Features

- **Auth with three roles:** register as a *student*, or ask to be an *instructor*: choosing Instructor creates a student account with a pending request, and an admin approves or rejects it on the Admin page (admins are created by the seed or promoted by another admin; `INSTRUCTOR_SIGNUP=open` lets anyone teach straight away). Students can also request access later or ask again after a refusal. JWT-protected API; bcrypt password hashing; login/register rate limiting.
- **Instructors:** create, edit, publish/unpublish and delete their own courses; add, edit and delete text, video (YouTube embed) and PDF-link modules. Ownership is enforced on every write. Videos and PDFs are links: files cannot be uploaded (that would need object storage), YouTube links play inside the lesson and PDFs open in a new tab.
- **Code in lessons:** text lessons can contain fenced code blocks (three backticks and a language), shown as formatted, scrollable code with a language label. Lesson text is always rendered as plain text, never as HTML, so a lesson cannot inject markup or script. Long lessons scroll inside their window (with the title bar and close button fixed), and Escape closes it. The study assistant's answers use the same renderer, because answers can quote code from the lessons.
- **Students:** browse the published catalog, enroll, open lessons, mark modules complete, and see per-course progress on a dashboard.
- **Instructor analytics:** per course, enrolled students, average progress and unanswered questions.
- **Admin:** a dashboard with platform stats, **instructor requests** (approve or reject; approval takes effect immediately), a searchable and paginated user list (change roles, delete users) and course moderation (unpublish, delete). Admins cannot change or delete themselves.
- **Quizzes:** instructors build one multiple-choice quiz per course (passing score, 2-6 options per question, an optional **explanation** per question). Enrolled students get an instant score and a **review of every question**: which option they chose, whether it was right (in words and marks, not colour alone) and, as far as the quiz's setting allows, the right answer, the explanation and a button to the lesson the question belongs to. The instructor chooses per quiz when students see answers and explanations: **after every attempt (the default, best for learning)**, only after the student passes, or never (exam mode). While a student is taking the quiz, and in the attempt history, the answer key and explanations are never sent. Each question has a skill tag, and every answer is logged per question (the data behind mastery tracking). Editing a quiz keeps existing question ids, so a student's answer history survives edits.
- **Mastery tracking:** students see predicted mastery per skill (weakest first, with early-estimate warnings); instructors see their class's weakest skills per course. The percentage comes from a logistic-regression model trained on public ASSISTments data, and the card says so with the dataset name and held-out AUC. Where at least 10 other students have answered a skill it also uses how the class does on it, and says so on that skill. A student with no history on a skill gets a smoothed-accuracy **estimate**, labeled as one. Method and limits: [Machine learning](#machine-learning) and [ml/README.md](ml/README.md).
- **Study assistant ("Ask this course"):** answers a student's question using only the course's **text** lessons and lists the passages it used, marking which it cited. Lessons are split into passages, embedded with Google Gemini, stored in Postgres and searched by cosine similarity. The model is told to say "That is not covered in this course." instead of guessing, and lesson text is sent as data, not instructions. Access: enrolled students, the course's own instructor, admins. Limits: 10 questions per minute and 30 per user per day (configurable). Video and PDF lessons are not searched, and the UI says how many were skipped. It is off (hidden) unless `GEMINI_API_KEY` is set. Answers are AI-generated and can be wrong.
- **Course Q&A:** enrolled students ask questions on a course; only that course's instructor can answer. Non-members get a 403.
- **Access rules:** drafts are visible only to their owner and admins; lesson content stays hidden until the student enrolls (students keep access if a course is later unpublished).
- **Hardening:** password hashes never leave the API, module links must be http(s) (blocks `javascript:` URLs), validated UUID params, rate limiting that works behind a proxy, Helmet, atomic enrollment with proper 409s on double-clicks, and a required 32+ character `JWT_SECRET` in production.
- **Dark mode**, form validation (zod + React Hook Form), password visibility toggle.
- **API docs:** Swagger UI at `/docs`; `/health` also checks the database.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 18, TypeScript, Vite, Redux Toolkit, React Router, Tailwind CSS, React Hook Form + zod, Axios |
| Backend | NestJS 11, TypeORM, Passport JWT, class-validator, Swagger, Helmet, Throttler |
| Database | PostgreSQL 16 (migrations + seed script) |
| ML | Python (pandas, scikit-learn, matplotlib) for training and evaluation; the exported logistic-regression model runs in TypeScript inside the API, so there is no extra service to host. Study assistant: Google Gemini (free tier) for embeddings and answers |
| Tooling | Jest (unit + e2e with supertest), Vitest, pytest, ESLint, Prettier, ruff, Docker Compose, GitHub Actions |

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React SPA] -- "HTTPS + Bearer JWT" --> A[NestJS API]
  A --> G{Global guards<br/>Throttler, JWT, Roles}
  G --> M[Auth / Courses / Enrollments / Progress / Quizzes]
  G --> K[Mastery module<br/>logistic regression in TypeScript]
  G --> S[Study assistant module]
  M -- TypeORM --> D[(PostgreSQL)]
  K -- "reads quiz_responses" --> D
  S -- "chunks + embeddings" --> D
  S -- "embed + generate (HTTPS)" --> L[Google Gemini API]
```

Training is offline (see [Machine learning](#machine-learning)). The API never calls a Python service: the trained coefficients are committed as a TypeScript file.

## Data model

```mermaid
erDiagram
  USER ||--o{ COURSE : "teaches (instructor)"
  COURSE ||--o{ MODULE : contains
  USER ||--o{ ENROLLMENT : "enrolls (student)"
  COURSE ||--o{ ENROLLMENT : has
  ENROLLMENT ||--o{ PROGRESS : tracks
  COURSE ||--o{ QUESTION : "Q&A"
  USER ||--o{ QUESTION : asks
  COURSE ||--o| QUIZ : has
  QUIZ ||--o{ QUIZ_QUESTION : contains
  QUIZ ||--o{ QUIZ_ATTEMPT : "graded attempts"
  QUIZ_ATTEMPT ||--o{ QUIZ_RESPONSE : "answer per question"
  USER ||--o{ QUIZ_ATTEMPT : takes
  MODULE ||--o{ PROGRESS : "progress on"
  MODULE ||--o{ MODULE_CHUNK : "split into passages"
  USER {
    uuid id PK
    string email UK
    string password
    enum role "student, instructor, admin"
    string instructorRequestStatus "pending, rejected"
    timestamp instructorRequestedAt
  }
  COURSE {
    uuid id PK
    string title
    text description
    bool isPublished
  }
  MODULE {
    uuid id PK
    string title
    enum type
    int order
  }
  ENROLLMENT {
    uuid id PK
    uuid studentId
    uuid courseId
  }
  QUESTION {
    uuid id PK
    text body
    text answer
    timestamp answeredAt
  }
  QUIZ {
    uuid id PK
    string title
    int passingScore
    enum revealAnswers "after_attempt, after_pass, never"
  }
  QUIZ_QUESTION {
    uuid id PK
    text text
    jsonb options
    int correctIndex
    string skill
    text explanation
  }
  QUIZ_ATTEMPT {
    uuid id PK
    int score
    bool passed
  }
  QUIZ_RESPONSE {
    uuid id PK
    string skill
    int selectedIndex
    bool correct
  }
  PROGRESS {
    uuid id PK
    bool isCompleted
    float completionPercentage
  }
  MODULE_CHUNK {
    uuid id PK
    uuid courseId
    int position
    text text
    jsonb embedding
    string sourceHash
  }
```

`ENROLLMENT (studentId, courseId)` and `PROGRESS (enrollmentId, moduleId)` are unique pairs.

## Machine learning

Two features use ML. Both are described honestly here, including what is **not** measured.

### 1. Knowledge tracing: per-skill mastery

**Task.** Predict whether a student's *next* answer on a skill will be correct, from their quiz history. The LMS shows that probability as *mastery*.

```mermaid
flowchart LR
  A[ASSISTments 2009-2010<br/>public dataset] --> B[Clean: drop rows without a skill,<br/>one row per answer]
  B --> C[8 features: the student's history<br/>plus how the class does on the skill]
  C --> D[Student-level split<br/>80% train / 20% test]
  D --> E[Baselines + logistic regression]
  E --> F[Metrics, plots, results.json]
  E --> G[Export coefficients<br/>mastery-model.ts]
  G --> H[NestJS computes mastery<br/>from quiz_responses]
```

**Data.** 283,105 answers from 4,163 students across 112 skills (public ASSISTments 2009-2010 "skill builder" set). The raw file is never committed.

**Features.** Seven are computed from the student's earlier answers only; the eighth is how *other* students do on the skill. The model never sees a skill id, because the dataset's ids do not exist in the LMS. That is what lets it apply to skills it has never seen.

| Feature | Meaning |
|---|---|
| `skill_rate` | Smoothed accuracy on this skill |
| `overall_rate` | Smoothed accuracy across all skills |
| `last_correct` | Was the last answer on this skill correct |
| `recent_rate` | Smoothed accuracy over the last 3 answers on this skill |
| `log_n_skill`, `log_n_overall` | log(1 + number of previous answers) on the skill / overall |
| `has_history` | Whether the student has tried this skill before |
| `skill_difficulty` | How other students in the course do on this skill (smoothed; neutral with fewer than 10 other students; never includes the student being scored) |

Accuracies are smoothed toward 0.5 with weight 2, so one lucky answer does not read as 100%. Skill difficulty is smoothed toward the base rate with weight 10.

**Evaluation.** Students are split into train and test sets, so no student appears in both (3,330 train, 833 test students, 57,213 test answers). Splitting by row would leak a student's habits into the test set and inflate every number.

| Model | AUC (95% CI) | Accuracy | Log loss | Brier |
|---|---|---|---|---|
| Majority class | 0.500 (0.500 to 0.500) | 0.658 | 0.643 | 0.225 |
| Overall-accuracy heuristic | 0.673 (0.654 to 0.690) | 0.693 | 0.595 | 0.203 |
| Skill-accuracy heuristic | 0.689 (0.673 to 0.704) | 0.684 | 0.613 | 0.212 |
| Logistic regression, history only | 0.712 (0.695 to 0.730) | 0.714 | 0.571 | 0.193 |
| **Logistic regression + skill difficulty (shipped)** | 0.724 (0.709 to 0.739) | 0.717 | 0.564 | 0.190 |

AUC intervals come from a 1,000-resample bootstrap over the 833 test students (whole students are resampled, because one student's answers are correlated). Lower log loss and Brier are better. The shipped row scores test students the way the LMS would see them: skill difficulty comes from a random class of 30 students per skill (first 5 answers each, neutral below 10 students), the interval is for one such class, and the mean AUC over 3 random classes is 0.723. With difficulty from all training students (best case) the AUC is 0.726.

![AUC by model](ml/knowledge-tracing/results/model_comparison.png)

| ROC curve | Calibration |
|---|---|
| ![ROC curve on held-out students](ml/knowledge-tracing/results/roc.png) | ![Calibration plot](ml/knowledge-tracing/results/calibration.png) |

**How to read this.** The model ranks answers better than every baseline, and its interval does not overlap the best baseline's, so the gain is real. It is also modest: 0.724 against 0.689 for "just use the student's accuracy on this skill", and 0.712 for the same model without the class feature. In 5-fold cross-validation the class feature adds +0.009 AUC (the conservative figure; this single split shows +0.012). Calibration (do 70% predictions come true 70% of the time?) is close to the diagonal, which matters because the UI shows a percentage to a student. The lowest-probability decile is slightly over-confident (0.26 predicted, 0.23 observed). The largest coefficients are `overall_rate`, `skill_difficulty` and `skill_rate`: how the student does in general, how hard the class finds the skill, and how the student does on it.

**How it ships.** Logistic regression is a dot product plus a sigmoid, so the trained coefficients are exported to `backend/src/mastery/mastery-model.ts` and evaluated inside the API (no Python service, no cold start). The API also runs one grouped query for the other students' answers on each skill (first 5 answers per student, the scored student excluded, aggregates only). The Python and TypeScript feature code are pinned to the same numbers by a shared golden file and tests. If no model is loaded, or a student has no history, the API falls back to a smoothed accuracy and the UI labels it an **estimate**; with fewer than 10 other students on a skill the class feature is neutral.

**Does a neural network help?** Not enough to ship. A skill-agnostic GRU was compared with logistic regression in 5-fold cross-validation over students: 0.720 against 0.714 AUC. It won every fold but by only +0.0059 on average, below the 0.01 bar set before the run, so the simpler model stays. The classic skill-id DKT reaches 0.747 but needs skill ids the LMS does not have. An exploratory follow-up suggests much of that lead is just knowing which skill is asked. Full tables, chart and caveats: [ml/README.md](ml/README.md#sequence-models-and-cross-validation).

![Cross-validated AUC by model](ml/knowledge-tracing/results/cv_comparison.png)

**A cheaper idea that did help, and shipped.** One extra feature, how *other* students do on the skill, was tested the same way (5-fold CV, a rule fixed beforehand, difficulty estimated from simulated classes of 10, 30 and 100 students so it mimics a real LMS). With a class of 30 it gains +0.0091 AUC and improves log loss in every fold; a class of 10 gains little, so the LMS only uses it when at least 10 other students have answered the skill. Details, caveats and the integration notes: [ml/README.md](ml/README.md#skill-difficulty-feature-experiment).

**Limits.**
- ASSISTments is school math; the LMS teaches computer science. The model learns how history predicts the next answer, not subject content. It has **not** been validated on LMS data.
- A student's mastery now depends on classmates' aggregate answers where at least 10 others have answered the skill; small courses fall back to a neutral value, and real cohorts may differ from the simulated classes used to evaluate it.
- One dataset. Cross-validation gives an error bar (logistic regression 0.714 +- 0.004 across 5 folds), but there is no second dataset.
- The seeded demo learners (`Simulated Learner NN`) are synthetic. Their numbers show that the screens work, not that the model is accurate.

Reproduce it: see [ml/README.md](ml/README.md).

### 2. Study assistant: "Ask this course"

Retrieval-augmented generation (RAG) over the course's own lessons.

```mermaid
sequenceDiagram
  participant S as Student
  participant A as NestJS API
  participant D as PostgreSQL
  participant G as Gemini
  S->>A: question (JWT)
  A->>A: access check (enrolled / owner / admin)
  A->>D: lessons changed? re-embed passages
  A->>G: embed question
  A->>D: load course passages
  A->>A: top 5 by cosine similarity
  A->>G: passages as data + question, answer only from them
  G-->>A: answer with [n] citations
  A-->>S: answer + passages searched (cited ones marked)
```

- **Indexing:** text lessons are split into passages (about 900 characters, paragraph-aware) and embedded with `gemini-embedding-001`. Vectors are stored as JSON in Postgres and searched in the API. A content hash means a lesson is re-embedded only when it changes.
- **Answering:** the model must cite passages like `[1]` and say "That is not covered in this course." when the passages do not answer. Lesson text and the question are passed as data, and the prompt tells the model to ignore instructions inside them.
- **Safety and cost controls:** enrolled students, the course's own instructor and admins only; retrieval is restricted to that course (tested); 10 questions per minute and 30 per user per day; hidden unless `GEMINI_API_KEY` is set. Overloaded models are retried and fall back to another model.
- **Tested:** e2e tests with a fake model cover access control, course isolation, re-indexing, the daily cap and the no-key case; a golden file proves the retrieval evaluation chunks text exactly like the production chunker. One live run against the real API answered a question correctly with a citation and refused an off-topic one.
- **Retrieval quality (measured, with caveats):** on a small hand-written benchmark (48 questions over three courses) the shipped setup puts the passage with the evidence in the top 5 for 47 of 48 questions (Recall@5 0.979, MRR 0.919). No other embedding model, chunk size or keyword/embedding fusion passed a decision rule fixed beforehand, so the setup is unchanged; 300-character passages are clearly worse and a keyword baseline is statistically indistinguishable on this benchmark. The benchmark is small, synthetic and nearly saturated; see [ml/retrieval-eval/README.md](ml/retrieval-eval/README.md).
- **Not measured:** whether answers are faithful to the retrieved passages, and anything on real student questions. Video and PDF lessons are not searched. Answers are AI-generated and can be wrong.

## Quick start

Requires Node 22+ and a PostgreSQL database (a free [Neon](https://neon.tech) project works, no local install needed).

```bash
# API
cd backend
cp .env.example .env        # set JWT_SECRET and either DATABASE_URL (Neon) or DB_* (local Postgres)
npm ci
npm run migration:run       # create tables
npm run seed                # demo users and courses
npm run start:dev           # http://localhost:3000  (Swagger UI: /docs)

# Web (second terminal)
cd frontend
cp .env.example .env        # VITE_API_URL=http://localhost:3000
npm ci
npm run dev                 # http://localhost:5173
```

### Optional: Docker

If you have Docker, one command starts Postgres, the API and the web app (migrations and the demo seed run on first boot):

```bash
docker compose up --build
```

Web: <http://localhost:5173> · API: <http://localhost:3000> · Swagger: <http://localhost:3000/docs>

No local Docker? Open the repo in a GitHub Codespace (green **Code** button, then **Codespaces**), which has Docker preinstalled, and run the same command in its terminal.

## Design

The interface uses three colours, each with one job, defined once as design tokens in `frontend/src/index.css`:

| Role | Light | Dark | Used for |
|---|---|---|---|
| Forest green (structure) | `#1F4D3A` | mint `#8CCBA9` | Navigation bar, links, outline buttons, progress fill |
| Cream (page) | `#F7F1E3` | deep green-black `#0F1A15` | Page background; cards sit on it with a hairline border instead of heavy shadows |
| Coral (action) | `#F26B5B` | `#F47E70` | The main button on a screen and the current-page marker. Always carries dark text, never used as text colour |

Success, warning and error use their own colours and are always paired with words, not colour alone. Typography is Figtree for text and Bricolage Grotesque for headings, bundled with the app (no third-party font requests). There are no gradients, glass effects or emoji icons.

Every text and background pair is checked against WCAG AA (4.5:1) in both themes by an automated test, so changing a token cannot silently break readability.

## Demo credentials

Created by the seed script (password for both: `Password123!`):

| Role | Email |
|---|---|
| Instructor | `instructor@lms.dev` |
| Student | `student@lms.dev` |
| Admin | `admin@lms.dev` (created locally; in production only when `SEED_ADMIN_PASSWORD` is set) |

Anyone can register as a student. Choosing **Instructor** at sign-up creates a student account with a pending request that an admin approves on the Admin page, so visitors who want to try instructor features should use the demo instructor account above. People who registered as instructors before approval existed keep their role. Setting `INSTRUCTOR_SIGNUP=open` restores instant instructor sign-up (the old demo behaviour). The admin role cannot be chosen at registration.

## Demo content

The seed (`npm run seed`, or `SEED_ON_BOOT=true` on a host without a shell) creates these courses, skipping any title that already exists:

| Course | Lessons | Quiz |
|---|---|---|
| TypeScript Fundamentals | 3 (two text, one video) | 6 questions |
| Intro to REST APIs with NestJS | 2 text | 5 questions |
| **Data Structures Essentials** | 6 text, each with a code example (Python) | 12 questions, 6 skills |
| **SQL and Relational Databases** | 6 text, each with a code example (SQL) | 12 questions, 6 skills |
| **Networking and the Web** | 6 text, each with a code example (HTTP, Python, shell, JavaScript) | 12 questions, 6 skills |
| Draft: Advanced SQL (unpublished) | none | none, visible only to its instructor |

- **The three computer-science courses** use exactly the lesson text the study assistant's retrieval was evaluated on ([ml/retrieval-eval/corpus](ml/retrieval-eval/corpus)), plus one short code example per lesson. A unit test keeps the demo and the benchmark identical. Every quiz question is tagged with its lesson's topic as the skill, two questions per skill, so the mastery bars have meaning. The data is generated by `backend/scripts/make-cs-seed.mjs` from the corpus and `backend/seed-data/cs-extras.json` into `backend/src/seed-cs-courses.ts`, which is committed because the API is deployed from `backend/` alone.
- **Simulated learners:** 14 synthetic students (`sim01@demo.lms.dev` and so on, labeled "Simulated Learner") have quiz histories in every course that has a quiz. They supply the class data: the class-based mastery feature needs at least 10 other students on a skill. The demo student has history in TypeScript Fundamentals and Data Structures Essentials, so mastery shows right after login. These learners are synthetic, not real students.
- **Authorship:** the computer-science lessons, code examples and quiz questions were written with an AI assistant and reviewed by me. They have not been checked by an independent subject-matter expert.
- **Explanations:** all 47 demo quiz questions have an explanation (written with an AI assistant and reviewed by me). A database seeded earlier gets them too: the seed fills only empty explanations by question text and never overwrites one an instructor wrote.
- **Idempotent:** seeding is idempotent per course, per learner and per quiz, so adding a course later also fills it on a database that was seeded before.

## Testing

```bash
cd backend
npm run lint && npm run typecheck
npm test                    # unit tests (auth, progress, env validation, mastery features, chunker)
npm run test:e2e            # API flows against a real Postgres (TEST_DB_* env vars, default lms_test on localhost:5432)
cd ../frontend && npm run lint && npm test && npm run build   # UI tests: Vitest + Testing Library
cd ../ml && ruff check . && pytest                            # feature and pipeline tests (no dataset needed)
```

The e2e suite covers registration/login, role checks, ownership (IDOR) checks, draft visibility, enrollment, content gating, progress tracking, quizzes (grading, answer-key secrecy), mastery, the study assistant (access control, course isolation, daily cap; with a fake model), Q&A permissions, instructor analytics, admin moderation, and concurrency edge cases (double enroll, double sign-up). CI runs all of the above on every push.

## Deployment (free tier)

- **Database:** Neon (free Postgres). Use its connection string as `DATABASE_URL`.
- **API:** Render web service, root `backend`, build `npm ci --include=dev && npm run build` (the build needs dev dependencies), start `npm run start:prod`. Env: `DATABASE_URL`, `JWT_SECRET` (32+ characters), `FRONTEND_URL` (your Vercel URL), `NODE_ENV=production`; optionally `INSTRUCTOR_SIGNUP=open` (anyone may register as an instructor; the default is admin approval), `SEED_ADMIN_PASSWORD` (creates `admin@lms.dev`; skipped otherwise so a public site never ships a well-known admin password), `SEED_ON_BOOT=true` (creates the demo accounts, courses and simulated activity on startup, for hosts without a shell) and `GEMINI_API_KEY` (enables the study assistant; free key from Google AI Studio). To add new demo courses to a deployment that was seeded earlier, set `SEED_ON_BOOT=true` for one deploy and remove it afterwards: the seed only adds what is missing. Region: choose a US region (the live API runs in Oregon). Gemini's free tier refuses requests from some regions, including Singapore, with "User location is not supported", and the assistant then reports that it is unavailable. Health check path: `/health`. The free tier sleeps when idle, so the first request can take about a minute.
- **Web:** Vercel, root `frontend`, framework Vite, env `VITE_API_URL` set to the Render URL. The live deployment is at <https://traceback-lms.vercel.app> (web) and <https://tracebacklms.onrender.com> (API).

## Roadmap: AI/ML features

Planned in this order, one branch per step, each merged and deployable on its own. Status is stated plainly; nothing below is claimed as working unless it says so.

| Step | What | Status |
|---|---|---|
| 1. Foundations | Log every quiz answer per question with a skill tag, so there is real data to learn from | Done |
| 2. Knowledge tracing | Predict the chance a student answers the next question correctly; show per-skill mastery to students and the class's weakest skills to instructors. Trained on real ASSISTments data (held-out AUC 0.723 vs 0.689 for the best baseline) with a class-based skill-difficulty feature (+0.009 AUC in 5-fold CV) and shipped; a GRU was tried and not shipped; not validated on LMS data. See [Machine learning](#machine-learning) | Done |
| 3. UI refresh | A calmer, more distinctive visual identity: a defined colour palette as design tokens, readable typography, no template-style gradients or glass effects, accessible contrast in light and dark mode. See [Design](#design) | Done |
| 4. Course study assistant | An "ask this course" assistant that answers only from the course's own lessons and cites them (Gemini free tier). Built and tested with a fake model plus one live run, and its retrieval was evaluated on a small benchmark: Recall@5 0.979, MRR 0.919, no alternative setup passed the pre-set rule. Answer faithfulness is **not** evaluated. See [ml/retrieval-eval/README.md](ml/retrieval-eval/README.md) | Done (faithfulness not evaluated) |

Evaluated and deliberately left out for now: at-risk student prediction, similar-question suggestions in Q&A, a summary faithfulness checker, next-lesson recommendations and an LLM quiz generator. A standalone prompt-injection detector was dropped because it is already covered by a separate research project.

## What I'd do next

- Make the retrieval benchmark harder (bigger courses, real student questions), evaluate answer faithfulness, and try a similarity cut-off that refuses before calling the language model (top-1 similarity separated answerable from not-covered questions with AUC 0.99 on 12 examples, which is only a lead).
- Validate mastery on LMS data once real students have answered enough questions (does predicted mastery match later answers?), and re-check the skill-difficulty feature and its 10-student minimum on real cohorts.
- Index PDF and video lessons for the study assistant (needs safe fetching: block private addresses, cap size and time).
- Refresh tokens in httpOnly cookies instead of a token in localStorage (needs `SameSite=None` cookies and CSRF handling because the web app and API live on different domains).
- File uploads for PDFs and thumbnails (needs external object storage; free hosts have ephemeral disks).
- Notifications when a question is answered, and threaded Q&A replies.
- Server-side pagination for the public catalog (search and paging currently run in the browser, which is fine at this size).
- Playwright end-to-end tests for the full browser flows.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Nischal Dhoj Kunwar ([@nischalk17](https://github.com/nischalk17)).
