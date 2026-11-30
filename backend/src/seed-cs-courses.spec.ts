import { readFileSync } from 'fs';
import { join } from 'path';
import { CS_COURSES } from './seed-cs-courses';

const corpusDir = join(__dirname, '../../ml/retrieval-eval/corpus');

/** "# Course" then "## Lesson" sections; blank lines separate paragraphs. */
function parseCorpus(file: string) {
  const lessons: { title: string; paragraphs: string[] }[] = [];
  for (const line of readFileSync(join(corpusDir, file), 'utf8').split(
    /\r?\n/,
  )) {
    if (line.startsWith('## ')) {
      lessons.push({ title: line.slice(3).trim(), paragraphs: [] });
    } else if (!line.startsWith('# ') && lessons.length && line.trim()) {
      lessons[lessons.length - 1].paragraphs.push(line.trim());
    }
  }
  return lessons.map((l) => ({
    title: l.title,
    content: l.paragraphs.join('\n\n'),
  }));
}

const FENCE = '```';
const LANGUAGES = ['python', 'sql', 'http', 'bash', 'javascript'];

describe('computer-science demo courses', () => {
  it('has three courses of six text lessons with one quiz each', () => {
    expect(CS_COURSES.map((c) => c.key)).toEqual(['ds', 'sql', 'net']);
    expect(new Set(CS_COURSES.map((c) => c.title)).size).toBe(3);
    for (const c of CS_COURSES) {
      expect(c.description.length).toBeGreaterThan(40);
      expect(c.lessons).toHaveLength(6);
      expect(new Set(c.lessons.map((l) => l.title)).size).toBe(6);
      expect(c.quiz.questions).toHaveLength(12);
      expect(c.quiz.passingScore).toBeGreaterThan(0);
      expect(c.quiz.passingScore).toBeLessThanOrEqual(100);
    }
  });

  it.each(CS_COURSES.map((c) => [c.title, c] as const))(
    '%s: every question is valid and every lesson has exactly two questions',
    (_title, c) => {
      const texts = new Set<string>();
      const perSkill = new Map<string, number>();
      for (const q of c.quiz.questions) {
        expect(q.options.length).toBeGreaterThanOrEqual(2);
        expect(q.options.length).toBeLessThanOrEqual(6);
        expect(Number.isInteger(q.correctIndex)).toBe(true);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.options.length);
        expect(new Set(q.options).size).toBe(q.options.length); // no duplicate options
        expect(q.skill.length).toBeLessThanOrEqual(80); // quiz_responses.skill is varchar(80)
        // every demo question explains its answer; the API accepts at most 1000 characters
        expect(q.explanation.length).toBeGreaterThanOrEqual(40);
        expect(q.explanation.length).toBeLessThanOrEqual(1000);
        expect(q.explanation).toBe(q.explanation.trim());
        texts.add(q.text);
        perSkill.set(q.skill, (perSkill.get(q.skill) ?? 0) + 1);
      }
      expect(texts.size).toBe(12); // no duplicate questions
      const explanations = c.quiz.questions.map((q) => q.explanation);
      expect(new Set(explanations).size).toBe(12); // no copy-pasted explanations
      // skills are the lesson titles, two questions each
      expect([...perSkill.keys()].sort()).toEqual(
        c.lessons.map((l) => l.title).sort(),
      );
      expect([...perSkill.values()].every((n) => n === 2)).toBe(true);
      // the right answer is not always in the same position
      const positions = c.quiz.questions.map((q) => q.correctIndex);
      expect(new Set(positions).size).toBeGreaterThanOrEqual(3);
      for (const p of new Set(positions)) {
        expect(positions.filter((x) => x === p).length).toBeLessThanOrEqual(6);
      }
    },
  );

  it('each lesson has exactly one balanced code block with a known language', () => {
    for (const c of CS_COURSES) {
      for (const l of c.lessons) {
        const fences = l.content
          .split('\n')
          .filter((line) => line.startsWith(FENCE));
        expect(fences).toHaveLength(2);
        expect(LANGUAGES).toContain(fences[0].slice(FENCE.length));
        expect(fences[1]).toBe(FENCE);
        // the study assistant splits lessons at blank lines, so a blank line inside a
        // code block would cut the example in half
        const block = /```[a-z]+\n([\s\S]*?)\n```/.exec(l.content);
        expect(block).not.toBeNull();
        const code = block![1];
        expect(code).not.toMatch(/\n\s*\n/);
        expect(code.trim().length).toBeGreaterThan(20);
      }
    }
  });

  it('is plain ASCII, like the corpus the retrieval evaluation chunked', () => {
    for (const c of CS_COURSES) {
      for (const l of c.lessons) {
        expect(Buffer.byteLength(l.content, 'utf8')).toBe(l.content.length);
      }
    }
  });

  it('contains exactly the evaluated lesson text, so the demo and the benchmark cannot drift apart', () => {
    for (const c of CS_COURSES) {
      const corpus = parseCorpus(`${c.key}.md`);
      expect(c.lessons.map((l) => l.title)).toEqual(corpus.map((l) => l.title));
      for (const [i, l] of c.lessons.entries()) {
        expect(l.content.startsWith(corpus[i].content)).toBe(true);
        // what follows the corpus text is only the example: an intro line and one fence
        const rest = l.content.slice(corpus[i].content.length);
        expect(rest.startsWith('\n\n')).toBe(true);
        expect(rest.split('\n\n')).toHaveLength(3);
      }
    }
  });
});
