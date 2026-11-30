# Traceback LMS: Test Report

Run on 2026-11-30, Node 26, PostgreSQL (local, throwaway database). Counts below were measured on this commit, not carried over.

## Summary

| Area | Check | Result |
|---|---|---|
| Backend | Lint (ESLint + Prettier) | Pass, 0 errors, 0 warnings |
| Backend | Type check, build | Pass |
| Backend | Unit tests (Jest) | **72 / 72 pass** (6 suites) |
| Backend | E2E tests (Jest + supertest, real Postgres) | **85 / 85 pass** (5 suites: 52 core + 8 study assistant + 4 class-based mastery + 12 instructor approval + 9 quiz feedback) |
| Backend | Migrations from an empty database, then seed (run twice to prove it is idempotent) | Pass: `InitialSchema`, `AddQuestions`, `AddAdminRole`, `AddQuizzes`, `AddQuizResponses`, `FixQuizResponseQuizId`, `AddModuleChunks` |
| Backend | Compiled build smoke test (`node dist/main`, production mode) | Pass, see "Production smoke checks" |
| Frontend | Lint (`--max-warnings 0`), type check, production build | Pass |
| Frontend | UI tests (Vitest + Testing Library, jsdom), including a palette contrast test (WCAG AA, both themes) | **109 / 109 pass** (14 files) |
| ML | ruff lint + format, pytest (features, leakage, golden parity, pipeline on simulated data, sequence models) | **43 / 43 pass** locally (the 4 sequence tests need PyTorch and skip in CI; the other 39 run in CI) |

## What the tests cover

**Backend unit (67):** `AuthService` (hashing, lower-cased emails, default role, duplicate email, valid/invalid login), `ProgressService` (enrollment ownership, module must belong to the course, completion at 100%), `validateEnv` (JWT secret required, 32+ characters in production), the mastery features (parity with the Python implementation through a shared golden file, model prediction, fallback estimate, confidence levels), the skill-difficulty feature (golden parity with Python for the difficulty values, the neutral rule below 10 other students, and the full 8-feature vector; mastery with and without class data), and the study-assistant chunker and cosine similarity (empty text, packing, size limit, overlap without losing text, and identical output to the Python port used by the retrieval evaluation on 7 edge cases and 18 lessons x 4 chunk sizes).

**Backend e2e (52 core tests):**
- **Auth:** public health check reports the database; registration never returns a password hash; duplicate email (409) and invalid input (400); wrong vs correct login; 401 without or with a bad token; admin role cannot be chosen at registration.
- **Roles and ownership:** students cannot create courses; other instructors cannot edit or delete a course or its modules (IDOR); only students can enroll; malformed UUIDs return 400.
- **Visibility:** drafts hidden from students; lesson content hidden until enrollment and for non-owner instructors; enrolled students keep access after a course is unpublished; admins can open any course with full content; the catalog leaks no password hashes.
- **Enrollment and progress:** double enrollment returns 409; progress values (150, -1, "abc") are rejected; other students' enrollments return 404; completion and overall progress are computed correctly.
- **Concurrency:** two simultaneous enrollments give one 201 and one 409; two simultaneous sign-ups with one email give one 201 and one 409 (never a 500).
- **Input safety:** `javascript:` module URLs are rejected with 400; empty URL fields are accepted and stored as null.
- **Q&A:** non-members get 403; enrolled students can ask; only the course instructor can answer.
- **Quizzes (5):** only the owner can create or edit; invalid answer keys and empty quizzes are rejected; students and the unenrolled never see `correctIndex` in the quiz they open (a failed attempt shows the right answers only as the quiz's reveal policy allows; see "Quiz feedback"); submissions are validated (wrong count, out-of-range option, wrong type, wrong role); grading gives 100/50/0 correctly; attempt history is kept; updates replace questions; deletion returns 404 afterwards.
- **Quiz response logging (4):** skill tags are stored and default to the course title; one response row per question is written for every attempt (6 rows for 3 attempts x 2 questions, with correct flags and the selected option); editing a quiz keeps existing question ids and the history linked to them, while removed questions leave orphaned-but-intact rows (skill snapshot and result survive); malformed question ids are rejected.
- **Mastery (4):** per-skill mastery is reported weakest first as an estimate when no model is loaded (the test unloads the shipped model itself, so it does not depend on what is shipped; values checked by hand); switches to the model path when one is provided; private to enrolled students (401 / 403 for not enrolled and for instructors, 404 for unknown course); instructors see their class's weakest skills only once a skill has at least 5 answers.
- **Instructor analytics (2):** students, average progress and unanswered-question counts per course; scoped to the instructor's own courses; 403 for students.
- **Admin (8):** 403 for non-admins and 401 for anonymous users; stats; user search and pagination (limits above 50 rejected); role changes apply immediately, invalid roles rejected, no self role change; moderation (unpublish, delete); user deletion cascades and self-deletion is blocked.
- **Cleanup:** deleting a course with enrollments works (an earlier test found a 500 here, fixed with foreign-key cascades).

**Computer-science demo content (7 backend unit tests, 10 frontend tests):** three courses of six lessons with one quiz each; every question has 2 to 6 distinct options, a valid correct index, a skill of at most 80 characters (the database column limit), no duplicate questions, exactly two questions per lesson-skill, and the right answer is not always in the same position; each lesson has exactly one balanced code block in a known language with no blank line inside it (the study assistant chunks at blank lines, so one would cut the example in half); the content is plain ASCII like the corpus the retrieval evaluation chunked; and **each lesson contains the evaluated corpus text verbatim**, followed only by the example, so the demo and the benchmark cannot drift apart. These tests caught blank lines inside several code examples and unbalanced answer positions while the data was being written. Frontend: the lesson parser (paragraphs, fenced code with language and indentation, blank lines inside code, unclosed fences, Windows line endings, empty text) and the renderer (code in `pre` and `code` with a language label and keyboard-scrollable, lesson text never becomes HTML, old single-line lessons unchanged), plus a study-assistant answer containing a fenced block rendering as code.

**Class-based mastery e2e (4, real database, fixture model whose only weight is on the difficulty feature):** other students' answers drive the number and it is flagged as used; the scored student's own answers are excluded and each student's first 5 answers are the ones counted (hand-calculated expectation); with 9 other students it stays exactly neutral whatever they answered; alone in a course it is neutral; another course's class has no effect. Breaking the "exclude the student" SQL clause makes the main test fail (checked once by hand).

**Study assistant e2e (8, with a fake model, no network):** an enrolled student gets an answer with sources from that course only; another course's text never reaches the prompt and lesson text is sent as data; unenrolled students and other instructors get 403 while the owner is allowed; a missing login (401), too-short or too-long questions (400) and an unknown course (404) are rejected; status reports indexed and skipped (video/PDF) lessons; a lesson is re-embedded only when it changes and its passages are removed when it is deleted; the daily per-user cap returns 429; no provider configured returns 503 and status says unavailable.

**Frontend (61):** error-message helper (API messages, validation arrays, plain strings, network failure); API client (token attached, a failed login does not reload the page, an expired session logs out and redirects); Login page shows the server's error message and its labels are linked to the inputs; quiz taker (hidden when no quiz, submit enabled only when everything is answered, result shown, errors shown); mastery panel (bands, early-estimate flag, estimate vs trained-model wording, a note only on the skills where class data was used, empty and error states); study assistant card (hidden without an AI key, answer with cited and uncited sources, readable error).

**ML (43):** hand-calculated feature values; no-history prior fallback; the vectorised training features equal a plain reference definition at every step; features never use future answers; golden-file consistency; the training pipeline runs end to end on simulated data with a student-level split and beats chance; a model trained on simulated data can never be exported; the simulator is reproducible; sequence models (needs PyTorch): windows cover every answer exactly once and never mix students, **a prediction never depends on the answer at that step or any later one** (flip an answer, earlier predictions do not move; checked for the GRU and the DKT), and outputs are valid probabilities; skill difficulty (6 tests, no PyTorch): leave-one-student-out removes exactly the scored student's own answers (hand-calculated), changing only that student's answers does not change their own feature, smoothing toward the base rate, class sampling caps students and answers per student, unseen skills fall back to the base rate, and the cross-validation folds are student-level and cover every student once; golden parity for the difficulty values and the 8-feature vector, the neutral rule below 10 other students, and that the 8th feature is appended without touching the first seven; retrieval evaluation (22 tests, no network): the corpus has 3 courses of 6 lessons in plain ASCII, the question set has the planned shape, **every evidence string occurs exactly once in the lesson it names and nowhere else in the course**, unanswerable questions use terms absent from the course, the Python chunker reproduces the golden file, chunks never exceed the limit and keep every word, and the hit rule, recall, MRR, ranking ties, cosine, BM25, rank fusion, bootstrap and AUC match hand-calculated values. The validators caught a real typo in a gold sentence while the questions were being written.

## UI refresh: what is and is not verified

- **Verified:** every text/background token pair meets WCAG AA in light and dark (automated test that reads the real stylesheet and also checks the RGB channels match the documented hex values); no legacy palette, gradient, glass or emoji classes remain; lint, typecheck and production build pass; the real components render with the real built stylesheet.
- **Not verified:** the refresh has not been checked in a real browser at phone and desktop widths, and focus rings, hover states and the dark theme have not been inspected on the live pages. A manual pass through every page in both themes is still needed.

## Knowledge tracing: what is and is not verified

- **Verified:** the feature definitions agree between Python and TypeScript; training and evaluation run end to end; the API and UI behave correctly with and without a model; the demo seed is deterministic and idempotent.
- **Real-data training done.** The model was trained and evaluated on the public ASSISTments 2009-2010 skill-builder data with a student-level split: history-only AUC 0.712 against 0.689 for the best baseline, on 833 held-out students; with the class-based skill-difficulty feature 0.724 (95% bootstrap interval 0.719 to 0.727, difficulty from a simulated class of 30). Full table, plots and limits are in [ml/README.md](ml/README.md); the numbers come from `ml/knowledge-tracing/results/results.json`.
- **Cross-validation and sequence models:** 5-fold student-level CV gives logistic regression 0.714 +- 0.004 AUC; a skill-agnostic GRU gains only +0.006 (below the 0.01 bar fixed before the run), so it was not shipped; the skill-id DKT (0.747) cannot be deployed. An exploratory follow-up is reported separately and labeled as such. See [ml/README.md](ml/README.md#sequence-models-and-cross-validation).
- **Skill-difficulty feature (shipped):** passed its pre-set rule offline (+0.009 AUC in 5-fold CV with a simulated class of 30, +0.014 best case, log loss better in every fold; a class of 10 gains little), then integrated: the shipped model now has 8 features, single-split held-out AUC 0.724 (history-only 0.712). The LMS uses it only where at least 10 other students answered the skill. A smoke run of the built app against a freshly migrated and seeded database (boot seed) returned mastery from the real exported model for the demo student: method "model", held-out AUC 0.723, and class data used on all three seeded skills (the simulated learners provide the class). This is the only run of the real exported model through the API; the e2e tests use a fixture model. A sign error in the experiment's own rule-checking code printed a wrong verdict on the first run; it was caught because the per-fold numbers contradicted it, fixed, and the rule was not changed.
- **Not verified:** the model has not been tested on LMS data (the dataset is school math, the LMS teaches computer science), and the sequence models used one seed per fold and untuned hyperparameters.
- **Bug found by these tests:** `quiz_responses.quizId` was created as `varchar` without a foreign key (from the logging work), which broke any join to `quizzes`. Fixed with a data-preserving migration.
- **Bug found by CI after the model shipped:** an e2e test assumed no model existed and failed once the real model was loaded. The test now sets the model to `null` itself.

## Study assistant: what is and is not verified

- **Verified:** access control, course isolation, re-indexing, the daily cap and the no-key path (e2e, fake model). The migration runs on an empty database. One live run against the real Gemini API (with the built app and the boot seed) answered a question from the lessons with a correct citation and refused an off-topic question. The boot-time demo seed (`SEED_ON_BOOT`) ran against a real database: accounts first, content a couple of seconds later.
- **Observed, not explained:** the first question after indexing took about 28 seconds in that run (a repeat took about 1 second). Gemini returned "high demand" errors during testing, so retries are a likely cause, but this was not measured.
- **Not verified:** retrieval quality (Recall@k, MRR) and answer faithfulness have not been evaluated, so none are claimed. PDF and video lessons are not searched. The per-user daily cap is counted in memory and resets on restart. The chat card has not been checked in a real browser.

## README screenshots and two more fixes they uncovered

- **Screenshots:** nine, taken in Chrome from a clean, freshly seeded local database (so they show the same data as the live demo, with no leftover test accounts): catalog, lesson with a code block, quiz review, mastery, a real cited assistant answer, instructor view, admin requests, dark mode and a phone. All are under 300 KB and each was looked at before it was kept.
- **Bug found by looking at them: the lesson dim layer started 32 px too low.** Measured in the browser: the overlay's rect was `top: 32, height: 768` in an 800 px window, so the top of the page was never dimmed and the dialog sat slightly off-centre. Cause: the overlay was a child of the page's `space-y-8` container, and that utility puts a 32 px top margin on every sibling after the first; fixed elements honour margins. Fix: the dialog is rendered in a portal on `document.body`. After the fix the overlay is `top: 0, height: 800` and covers the header. A test now asserts the dialog is rendered on `document.body`, outside any parent's layout rules.
- **Bug found by looking at them: assistant passage previews were cut mid-word with no ellipsis, and code passages showed raw backticks on one line.** A small `makeSnippet` helper now drops code fences, collapses whitespace and cuts at a word boundary with an ellipsis (5 tests: tidy short text, word-boundary cut, fences dropped, hard cut when there is no space, length never exceeds the limit).
- **Not verified:** the deployed site has not been updated with these two fixes yet; screenshots are of the local build, which shows the same demo data; only Chrome was used.

## Quiz feedback and explanations: what is and is not verified

- **Behaviour:** after an attempt a student gets a review of every question (the option they chose, right or wrong in words and marks, and, as the quiz's setting allows, the right answer, an explanation and a link to the matching lesson). The instructor chooses per quiz: after every attempt (default), only after passing, or never. The quiz a student opens, and the attempt history, never carry the answer key or explanations.
- **Tests (9 end-to-end on a real database):** the quiz a student opens has no `correctIndex` and no `explanation`; the owner sees both; by default an attempt returns, in question order, the chosen option, right or wrong, the right answer and the explanation (null where none was written); a right answer is marked right and its explanation still shown; `after_pass` reveals nothing on a failed attempt and everything on a passing one; `never` reveals nothing even for a perfect score; the attempt history never leaks under any policy; saving without the setting keeps it, explanations round-trip with trimming and clearing, and question ids are kept; an invalid policy and a 1001-character explanation are 400 (1000 is accepted); only the course owner can change either. The existing end-to-end assertion that a failed attempt carries no `correctIndex` was deliberately changed to describe the new default. Frontend: 6 tests for the review component (right and wrong marks, "Your answer" and "Correct answer" tags, explanations, both hidden modes, lesson buttons only for wrong answers with a matching lesson, and an older server that sends no review), 2 for the quiz section and 4 for the editor (loads the setting and explanations, defaults for a new quiz, saves changes including clearing, 1000-character limit).
- **Mutation checks:** always revealing regardless of policy failed 2 of the 9 end-to-end tests; leaking the explanation into the student's quiz failed 1; both passed again after restoring.
- **Migration and seed on an existing database:** the migration (two columns with safe defaults) applied on boot; the seed then added explanations to all 47 existing demo questions, a second run changed nothing, and every quiz got the default policy.
- **Real browser (Chrome, headless, local stack), 20 of 20 checks:** a student takes the Data Structures quiz with 3 deliberate mistakes: the banner says 75%, 9 questions show "✓ Correct" and 3 "✗ Incorrect", every question shows "Your answer", every right answer is tagged "Correct answer" with its explanation, only the 3 wrong answers offer a lesson button, the button opens the matching lesson and Escape closes it; the instructor sees the policy and all 12 explanations in the editor, switches to "only after passing" and saves; a failing attempt then shows "Not passed yet", the "shown once you pass" message and no right answers or explanations while each question is still marked incorrect; a passing attempt reveals them; the policy is restored. Screenshots of a wrong answer were checked in light and dark mode.
- **Also changed:** the instructor module form had "Upload Video File" and "Upload PDF" buttons that could not work (they made a browser-only `blob:` link, which the server rejects because only http and https links are accepted). They are removed; the form now says that files cannot be uploaded and to paste a link. Checked in the browser: no file input remains.
- **Not verified:** the deployed site does not have this yet; only Chrome was used and phone widths were emulated; explanations were written with an AI assistant and not reviewed by a subject-matter expert; a student cannot revisit the review of an older attempt (it is shown only right after submitting); because retakes are unlimited, the default policy lets a student reach the answers by failing on purpose (use "after passing" or "never" for stricter quizzes).

## Instructor approval and two UI fixes: what is and is not verified

- **Behaviour:** choosing Instructor at sign-up creates a student with a pending request (default `INSTRUCTOR_SIGNUP=approval`); an admin approves or rejects on the Admin page; approval works at once with the token the person already has (the role is read from the database); students can ask later or ask again after a refusal; `INSTRUCTOR_SIGNUP=open` restores the old behaviour; people who registered as instructors earlier keep their role.
- **Tests:** 9 unit tests (default is approval, `open` is exact and any other value fails safe to approval, plain students get no request, the token carries the student role, asking twice while pending writes nothing, instructors and admins cannot ask) and 12 end-to-end tests on a real database (the full request, approve, reject, ask-again lifecycle; only admins can list or decide; approval works with the old token; a hand-made role change settles an open request; approving without a request is 400, an unknown user 404, a malformed id 400; earlier instructors are grandfathered; `open` mode; the profile and login tell the UI which mode applies). Frontend: 6 tests for the admin request list and 7 for the student card.
- **Mutation check:** making sign-up always grant instructor failed 7 of the 11 end-to-end tests and 6 of the unit tests, and passed again once restored.
- **Migration:** applied on boot to an existing database with 17 users; all kept, none given a request.
- **Real browser (Chrome, headless, local stack):** 10 of 10 checks pass for the whole flow: the register page explains approval; the new instructor lands as a student with a "waiting for an admin" card and no instructor links; the admin sees the request with a pending badge; approving removes it; "Check status" turns the same session into an instructor dashboard and the instructor pages open; no sideways scroll on the admin page at phone width.
- **Bug 1, reported by the repository owner: lesson text could not be scrolled.** Reproduced on the live site in Chrome (window 600 px high: the end of the lesson at y=678, mouse wheel did nothing). Cause: the lesson window had `overflow-hidden` and no height cap, and the overlay behind it does not scroll. Fix: a `ModuleDialog` component capped at 90% of the screen height with an internal scroll area, a fixed title bar and close button, Escape and backdrop-click to close, a body-scroll lock and an accessible dialog role. Verified in Chrome after the fix: 774 px of content scrolls inside a 540 px window and the end is reachable; on a 390 px phone it scrolls 936 px to the end. jsdom cannot scroll, so the unit tests only guard the classes that make it work; the real check was the browser.
- **Bug 2, found while checking: every logged-in page scrolled sideways on a phone.** The header (logo, links, theme toggle, name, logout) did not wrap and was 592 px wide on a 390 px screen. Fix: the header wraps and hides the long name below 640 px. Verified in Chrome: no page scrolls sideways at 320, 360, 390 and 768 px for the student, instructor and admin pages (20 combinations).
- **Not verified:** the deployed site has not been updated yet; only Chrome was used (not Firefox, Safari or Edge), and phone widths were emulated, not real phones; keyboard and screen-reader use of the new cards was not tested; no email is sent to the person asking.

## Computer-science demo content: what is and is not verified

- **Verified:** the tests above; on a real database, a fresh seed (about 10 seconds) creates the three courses, three quizzes and the simulated learners' history; on a **live-like database** (simulated learners present, CS courses missing) a second run recreated the courses and added quiz history for all 14 existing simulated learners; a third run changed nothing (idempotent). Through the built API as the demo student: the CS courses are in the catalog, a lesson carries its code example, mastery comes from the model with class data used on all six skills (15 students per skill), and the study assistant answered two course questions with citations and refused an off-topic one. First question 15.5 s including indexing six lessons, then 4.4 s and 1.7 s.
- **Found while checking:** the assistant's answer to a linked-list question contained a fenced code block, shown as raw backticks; the answer card now uses the lesson renderer.
- **Not verified:** how the code blocks and quizzes look in a real browser in both themes; the quiz questions and lessons were written by an AI assistant (Claude) and have not been reviewed by a subject-matter expert, so please review them for accuracy; the simulated learners' history is synthetic.

## Retrieval evaluation: what is and is not verified

- **Verified:** the benchmark data is internally consistent (tests above); the production chunker and the evaluation's Python port produce identical chunks (shared golden file, checked by a Python and a TypeScript test); the whole evaluation reproduces from the embedding cache. On 48 answerable questions the shipped setup scores Recall@5 0.979 and MRR 0.919; no other arm passed the decision rule fixed before the first run. Details and caveats: [ml/retrieval-eval/README.md](ml/retrieval-eval/README.md).
- **Not verified:** the benchmark is small, synthetic, written by a single author (an AI assistant, with no independent review yet) and nearly saturated (one question missed), so it cannot tell good setups apart and says nothing certain about real student questions; 19 arms were compared (18 against the shipped setup); answer faithfulness is not evaluated; the similarity-based "not covered" finding rests on 12 questions and is not implemented.

## Issues found and fixed in the final audit

| Issue | Impact | Fix |
|---|---|---|
| A wrong password reloaded the login page via the 401 interceptor | The error message was never visible | Interceptor ignores login/register requests |
| The login error text was always the generic "Login failed" | The server message was lost | Helper handles plain strings, errors, validation arrays |
| Network failures showed the generic fallback | A sleeping free-tier API looked like "wrong password" | Clear "cannot reach the server, it may be waking up" message |
| Rate limiting used the proxy's IP | On Render all users would share one login limit | `trust proxy` enabled |
| Helmet's CSP could break Swagger UI | `/docs` blank in browsers | CSP off for this JSON API |
| `FRONTEND_URL` with a trailing slash | Every API call blocked by CORS, silently | Origins normalized |
| `javascript:` URLs allowed in video/PDF links | XSS via iframe or `window.open` | http(s) validation; PDF opens with `noopener` |
| Simultaneous double-click enroll or sign-up | 500 error | Transaction plus 409 on unique violation |
| Enrollment was not atomic | Possible half-enrolled student | Single transaction |
| Unpublishing a course locked enrolled students out (404) | Broken "My courses" links | Enrolled students keep access |
| Other instructors could click lessons that were empty | Looked broken | Access based on ownership or enrollment |
| Opening a lesson auto-marked it complete | Misleading progress | Explicit "Mark as complete" button |
| Admin could not view drafts they moderate | Moderation without visibility | Admins see everything |
| Module order ties were nondeterministic | Lessons could reorder | Secondary sort on creation time |
| Password label not linked to the input (Login, Register) | Click-to-focus and screen readers broken | Control now wraps the input |
| Failed data loads showed an empty page | Looked like "no data" | Visible error banners |
| Well-known admin password on a public deployment | Anyone could log in as admin | Production seed skips admin unless `SEED_ADMIN_PASSWORD` is set |
| Short `JWT_SECRET` accepted in production | Weak tokens | App refuses to start below 32 characters |
| Passwords over 72 bytes silently truncated by bcrypt | Surprising behavior | Max length 72 |
| `%` and `_` in admin search acted as wildcards | Wrong results | Escaped |
| `/health` always returned OK | A broken database went unnoticed | Checks the database (503 when down) |

## Production smoke checks (compiled build, production mode)

- Refuses to start with a short `JWT_SECRET`.
- With `FRONTEND_URL=http://localhost:5173/` (trailing slash) the CORS header is `http://localhost:5173`.
- `/health` returns `{"status":"ok","database":"up"}`.
- `/docs` serves Swagger UI with no Content-Security-Policy header.

## Not tested (be aware)

- **The UI was not exercised in a real browser** (no browser tooling was available). Frontend behavior is covered by the jsdom tests above, lint, type checks and the production build. Manual check: log in as each demo role and walk the flows (create a course, add a quiz, enroll, take the quiz, ask and answer a question, use the Admin page).
- **Docker / `docker compose up`:** not run (Docker is not installed on the development machine). Verify in a Codespace.
- **GitHub Actions:** the workflow runs on every push (it caught the model/test mismatch above); this report does not reproduce its results.
- **Neon, Render and Vercel:** deployed by the repository owner; the live site was not tested as part of this report.
- **Load, performance and penetration testing** were not done.

## Known remaining risks

- Backend `npm audit`: production dependencies have 3 moderate advisories (glob/minimatch, via the Nest toolchain); no critical ones.
- Frontend `npm audit`: `react-router` 6 has two moderate advisories (open redirect via `<Link>`/`useNavigate` with attacker-controlled targets, and an SSR hydration issue). This app only navigates to hard-coded paths and does not use SSR, so they do not apply; the fix is a breaking upgrade to v7. Dev-only test tooling (Vitest chain) has advisories that never ship to users.
- Instructor approval is by an admin on the Admin page; there is no email to the person asking, so they see the decision on their dashboard. A refused student can ask again without a cooldown.
- The JWT lives in localStorage.
