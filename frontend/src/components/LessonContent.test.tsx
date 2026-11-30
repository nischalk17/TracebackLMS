import { render, screen } from '@testing-library/react';
import LessonContent, { parseLesson } from './LessonContent';

describe('parseLesson', () => {
  it('splits paragraphs at blank lines and keeps single line breaks', () => {
    expect(parseLesson('one\ntwo\n\nthree')).toEqual([
      { type: 'text', text: 'one\ntwo' },
      { type: 'text', text: 'three' },
    ]);
  });

  it('turns a fenced block into code with its language and exact indentation', () => {
    const blocks = parseLesson('Intro\n\n```python\ndef f():\n    return 1\n```\n\nOutro');
    expect(blocks).toEqual([
      { type: 'text', text: 'Intro' },
      { type: 'code', language: 'python', code: 'def f():\n    return 1' },
      { type: 'text', text: 'Outro' },
    ]);
  });

  it('keeps blank lines inside a code block', () => {
    expect(parseLesson('```sql\nSELECT 1;\n\nSELECT 2;\n```')).toEqual([
      { type: 'code', language: 'sql', code: 'SELECT 1;\n\nSELECT 2;' },
    ]);
  });

  it('accepts a fence with no language and mixed-case or spaced language names', () => {
    expect(parseLesson('```\nx\n```')[0]).toMatchObject({ language: '' });
    expect(parseLesson('```  SQL \nx\n```')[0]).toMatchObject({ language: 'sql' });
  });

  it('treats an unclosed fence as code to the end instead of losing the rest', () => {
    expect(parseLesson('Before\n```js\nlet a = 1;\nlet b = 2;')).toEqual([
      { type: 'text', text: 'Before' },
      { type: 'code', language: 'js', code: 'let a = 1;\nlet b = 2;' },
    ]);
  });

  it('handles Windows line endings and empty content', () => {
    expect(parseLesson('a\r\n\r\n```x\r\ncode\r\n```')).toEqual([
      { type: 'text', text: 'a' },
      { type: 'code', language: 'x', code: 'code' },
    ]);
    expect(parseLesson('')).toEqual([]);
  });
});

describe('LessonContent', () => {
  it('renders prose as paragraphs and code inside pre/code with a language label', () => {
    const { container } = render(
      <LessonContent content={'Some text.\n\n```sql\nSELECT *\n  FROM t;\n```'} />
    );
    expect(screen.getByText('Some text.').tagName).toBe('P');
    expect(screen.getByText('sql')).toBeInTheDocument();
    const pre = container.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre!.querySelector('code')!.textContent).toBe('SELECT *\n  FROM t;');
    expect(pre).toHaveAttribute('tabindex', '0');
  });

  it('never turns lesson text into HTML', () => {
    const { container } = render(
      <LessonContent
        content={'<img src=x onerror="alert(1)"> and <b>bold</b>\n\n```html\n<script>alert(1)</script>\n```'}
      />
    );
    expect(container.querySelector('img, b, script')).toBeNull();
    expect(screen.getByText(/<img src=x onerror="alert\(1\)"> and <b>bold<\/b>/)).toBeInTheDocument();
    expect(container.querySelector('code')!.textContent).toBe('<script>alert(1)</script>');
  });

  it('renders old single-line lessons exactly as before', () => {
    render(<LessonContent content="TypeScript adds static types to JavaScript." />);
    expect(screen.getByText('TypeScript adds static types to JavaScript.')).toBeInTheDocument();
  });
});
