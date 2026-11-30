export type LessonBlock =
  | { type: 'text'; text: string }
  | { type: 'code'; language: string; code: string };

const FENCE = '```';

/**
 * Splits lesson text into paragraphs and fenced code blocks.
 *
 * A line starting with three backticks opens a code block (the rest of the line is the
 * language); the next such line closes it. Blank lines separate paragraphs, and single
 * line breaks inside a paragraph are kept. An unclosed fence runs to the end of the text,
 * so a half-typed block still shows as code instead of swallowing the page.
 */
export function parseLesson(content: string): LessonBlock[] {
  const blocks: LessonBlock[] = [];
  let paragraph: string[] = [];
  let code: string[] | null = null;
  let language = '';

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'text', text: paragraph.join('\n') });
    paragraph = [];
  };
  const flushCode = () => {
    if (code) blocks.push({ type: 'code', language, code: code.join('\n') });
    code = null;
    language = '';
  };

  for (const line of content.split(/\r?\n/)) {
    if (code === null) {
      if (line.trimStart().startsWith(FENCE)) {
        flushParagraph();
        code = [];
        language = line.trimStart().slice(FENCE.length).trim().toLowerCase();
      } else if (line.trim() === '') {
        flushParagraph();
      } else {
        paragraph.push(line);
      }
    } else if (line.trimStart().startsWith(FENCE)) {
      flushCode();
    } else {
      code.push(line);
    }
  }
  flushParagraph();
  flushCode();
  return blocks;
}

/**
 * Renders a text lesson. Everything is rendered as React text, never as HTML, so a lesson
 * cannot inject markup or script.
 */
const LessonContent = ({ content }: { content: string }) => (
  <div className="space-y-3 text-foreground">
    {parseLesson(content).map((block, i) =>
      block.type === 'text' ? (
        <p key={i} className="whitespace-pre-line">
          {block.text}
        </p>
      ) : (
        <figure key={i} className="overflow-hidden rounded-md border border-border bg-muted">
          {block.language && (
            <figcaption className="border-b border-border px-3 py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {block.language}
            </figcaption>
          )}
          {/* focusable so keyboard users can scroll long lines */}
          <pre tabIndex={0} className="overflow-x-auto p-3 text-sm leading-relaxed">
            <code className="font-mono">{block.code}</code>
          </pre>
        </figure>
      )
    )}
  </div>
);

export default LessonContent;
