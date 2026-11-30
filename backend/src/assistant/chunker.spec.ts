import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { chunkText, cosine } from './chunker';

// Written by ml/retrieval-eval/make_chunker_golden.py from the Python port that the
// retrieval evaluation uses. If this test passes, the evaluation chunks text exactly
// like the production study assistant.
const golden = JSON.parse(
  readFileSync(
    join(__dirname, '../../../ml/retrieval-eval/chunker_golden.json'),
    'utf8',
  ),
) as {
  overlap: number;
  edgeCases: {
    name: string;
    text: string;
    maxChars: number;
    overlap: number;
    chunks: string[];
  }[];
  lessons: {
    title: string;
    text: string;
    bySize: Record<string, string[]>;
  }[];
};
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

describe('chunkText matches the Python port used by the retrieval evaluation', () => {
  it.each(golden.edgeCases.map((c) => [c.name, c] as const))(
    'edge case: %s',
    (_name, c) => {
      expect(chunkText(c.text, c.maxChars, c.overlap)).toEqual(c.chunks);
    },
  );

  it('produces identical chunks for every lesson at every size', () => {
    expect(golden.lessons).toHaveLength(18);
    for (const lesson of golden.lessons) {
      for (const [size, hashes] of Object.entries(lesson.bySize)) {
        const got = chunkText(lesson.text, Number(size), golden.overlap).map(
          sha1,
        );
        expect({ lesson: lesson.title, size, got }).toEqual({
          lesson: lesson.title,
          size,
          got: hashes,
        });
      }
    }
  });
});

describe('chunkText', () => {
  it('returns nothing for empty text', () => {
    expect(chunkText('  \n\n  ')).toEqual([]);
  });

  it('packs short paragraphs into one chunk', () => {
    expect(chunkText('one\n\ntwo\n\nthree')).toEqual(['one\n\ntwo\n\nthree']);
  });

  it('starts a new chunk when the size limit is reached', () => {
    const out = chunkText(['a'.repeat(60), 'b'.repeat(60)].join('\n\n'), 100);
    expect(out).toEqual(['a'.repeat(60), 'b'.repeat(60)]);
  });

  it('splits one oversized paragraph with overlap and loses no text', () => {
    const text = Array.from({ length: 300 }, (_, i) => i % 10).join('');
    const out = chunkText(text, 100, 20);
    expect(out.every((c) => c.length <= 100)).toBe(true);
    expect(out.length).toBeGreaterThan(2);
    expect(out[0].slice(-20)).toBe(out[1].slice(0, 20));
    expect(out[out.length - 1].endsWith(text.slice(-10))).toBe(true);
  });
});

describe('cosine', () => {
  it('is 1 for identical, 0 for orthogonal, 0 for zero vectors', () => {
    expect(cosine([1, 2], [1, 2])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
});
