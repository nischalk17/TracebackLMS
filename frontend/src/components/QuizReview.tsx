import { QuizQuestion, ReviewItem, RevealPolicy } from '../services/quizService';
import { Button } from './ui/button';

export interface LessonRef {
  id: string;
  title: string;
}

const NOT_SHOWN: Record<string, string> = {
  after_pass: 'The right answers and explanations are shown once you pass this quiz.',
  never: 'Your instructor does not show the right answers for this quiz.',
};

/**
 * What a student sees after an attempt: for every question, the answer they gave, whether it was
 * right, and (when the quiz's setting allows it) the right answer and why. Right and wrong are
 * shown in words and marks, not by colour alone. For a wrong answer, a button opens the lesson
 * the question belongs to when the question's topic matches a lesson title.
 */
const QuizReview = ({
  questions,
  answers,
  results,
  review,
  answersRevealed,
  revealPolicy,
  lessons = [],
  onOpenLesson,
}: {
  questions: QuizQuestion[];
  /** The option the student picked for each question. */
  answers: number[];
  /** Whether each answer was right. */
  results: boolean[];
  /** Right answers and explanations, present only when the quiz allows showing them. */
  review?: ReviewItem[];
  answersRevealed: boolean;
  revealPolicy?: RevealPolicy;
  lessons?: LessonRef[];
  onOpenLesson?: (lessonId: string) => void;
}) => {
  const lessonFor = (skill?: string | null) =>
    skill
      ? lessons.find((l) => l.title.trim().toLowerCase() === skill.trim().toLowerCase())
      : undefined;

  return (
    <div className="space-y-4">
      {!answersRevealed && revealPolicy && NOT_SHOWN[revealPolicy] && (
        <p className="text-sm text-muted-foreground">{NOT_SHOWN[revealPolicy]}</p>
      )}
      <ol className="space-y-4">
        {questions.map((q, i) => {
          const correct = results[i];
          const item = review?.[i];
          const rightIndex = answersRevealed ? item?.correctIndex : undefined;
          const lesson = correct ? undefined : lessonFor(q.skill);
          return (
            <li
              key={q.id ?? i}
              className={`rounded-lg border p-4 ${
                correct ? 'border-success/30' : 'border-destructive/30'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium text-foreground">
                  {i + 1}. {q.text}
                </p>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                    correct
                      ? 'border-success/30 bg-success/10 text-success'
                      : 'border-destructive/30 bg-destructive/10 text-destructive'
                  }`}
                >
                  {correct ? '✓ Correct' : '✗ Incorrect'}
                </span>
              </div>

              <ul className="mt-2 space-y-1 text-sm">
                {q.options.map((option, oi) => {
                  const chosen = oi === answers[i];
                  const isRight = oi === rightIndex;
                  return (
                    <li
                      key={oi}
                      className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-1.5 ${
                        isRight
                          ? 'border-success/40 bg-success/10'
                          : chosen
                            ? 'border-destructive/40 bg-destructive/10'
                            : 'border-transparent'
                      }`}
                    >
                      <span className="text-foreground">{option}</span>
                      {chosen && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
                          Your answer
                        </span>
                      )}
                      {isRight && (
                        <span className="rounded bg-success/20 px-1.5 py-0.5 text-xs font-medium text-success">
                          Correct answer
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>

              {answersRevealed && item?.explanation && (
                <p className="mt-3 rounded-md bg-muted p-3 text-sm text-foreground">
                  <span className="font-semibold">Why: </span>
                  {item.explanation}
                </p>
              )}

              {lesson && onOpenLesson && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => onOpenLesson(lesson.id)}
                >
                  Review the lesson: {lesson.title}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default QuizReview;
