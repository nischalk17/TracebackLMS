import { FormEvent, useEffect, useState } from "react";
import {
  assistantService,
  AssistantAnswer,
  AssistantStatus,
} from "../services/assistantService";
import { getErrorMessage } from "../utils/errors";
import ErrorMessage from "./ErrorMessage";
import LessonContent from "./LessonContent";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card";

/**
 * "Ask this course": answers only from the course's text lessons, with the
 * passages it used listed underneath. Hidden when the server has no AI key.
 */
const StudyAssistant = ({ courseId }: { courseId: string }) => {
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AssistantAnswer | null>(null);
  const [asked, setAsked] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    assistantService
      .status(courseId)
      .then((s) => !cancelled && setStatus(s))
      .catch(() => !cancelled && setStatus(null));
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  if (!status?.available) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || loading) return;
    setLoading(true);
    setError("");
    try {
      setResult(await assistantService.ask(courseId, q));
      setAsked(q);
      setQuestion("");
    } catch (err) {
      setError(getErrorMessage(err, "The assistant could not answer"));
    } finally {
      setLoading(false);
    }
  };

  const skipped = status.skippedModules;
  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Ask this course</CardTitle>
        <CardDescription>
          Answers come only from this course&apos;s text lessons (
          {status.indexedModules} lesson{status.indexedModules === 1 ? "" : "s"}
          {skipped > 0
            ? `; ${skipped} video/PDF lesson${skipped === 1 ? " is" : "s are"} not searched`
            : ""}
          ). AI-generated: check it against the lessons.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="flex gap-2">
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. What does a provider do in NestJS?"
            maxLength={500}
            aria-label="Your question"
          />
          <Button type="submit" disabled={loading || question.trim().length < 3}>
            {loading ? "Thinking..." : "Ask"}
          </Button>
        </form>
        {loading && (
          <p className="text-sm text-muted-foreground" role="status">
            Searching the lessons. The first question after a lesson changes can
            take up to half a minute.
          </p>
        )}
        {error && <ErrorMessage message={error} />}
        {result && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-muted-foreground">
              You asked: {asked}
            </p>
            {/* answers can contain fenced code copied from the lessons */}
            <LessonContent content={result.answer} />
            {result.sources.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Passages searched
                </p>
                <ul className="space-y-2">
                  {result.sources.map((s) => (
                    <li
                      key={s.n}
                      className={`rounded-md border p-3 text-sm ${s.cited ? "border-primary/50 bg-muted" : "opacity-70"}`}
                    >
                      <span className="font-medium">
                        [{s.n}] {s.moduleTitle}
                        {s.cited ? " (cited)" : ""}
                      </span>
                      <p className="mt-1 text-muted-foreground">{s.snippet}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default StudyAssistant;
