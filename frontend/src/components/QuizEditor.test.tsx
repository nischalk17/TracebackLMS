import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import QuizEditor from './QuizEditor';
import { quizService } from '../services/quizService';

vi.mock('../services/quizService', () => ({
  quizService: { get: vi.fn(), save: vi.fn(), remove: vi.fn() },
}));

const existing = {
  id: 'q1',
  courseId: 'c1',
  title: 'Basics',
  passingScore: 60,
  revealAnswers: 'after_pass' as const,
  questions: [
    {
      id: 'a',
      text: 'What is 2 + 2?',
      options: ['3', '4'],
      correctIndex: 1,
      skill: 'Arithmetic',
      explanation: 'Two plus two is four.',
    },
    { id: 'b', text: 'Capital?', options: ['Paris', 'Rome'], correctIndex: 0, skill: 'Geography', explanation: null },
  ],
};

beforeEach(() => {
  vi.mocked(quizService.get).mockReset();
  vi.mocked(quizService.save).mockReset().mockResolvedValue(existing);
});

describe('QuizEditor feedback settings', () => {
  it('loads the saved setting and each explanation', async () => {
    vi.mocked(quizService.get).mockResolvedValue(existing);
    render(<QuizEditor courseId="c1" />);
    const policy = (await screen.findByLabelText('After a student submits, show them')) as HTMLSelectElement;
    expect(policy.value).toBe('after_pass');
    expect(screen.getByLabelText('Explanation for question 1')).toHaveValue('Two plus two is four.');
    expect(screen.getByLabelText('Explanation for question 2')).toHaveValue(''); // none written yet
  });

  it('a new quiz starts with the learning-friendly default and offers all three settings', async () => {
    vi.mocked(quizService.get).mockResolvedValue(null);
    render(<QuizEditor courseId="c1" />);
    const policy = (await screen.findByLabelText('After a student submits, show them')) as HTMLSelectElement;
    expect(policy.value).toBe('after_attempt');
    expect([...policy.options].map((o) => o.value)).toEqual(['after_attempt', 'after_pass', 'never']);
    expect(screen.getByText(/never see the right answers or explanations/)).toBeInTheDocument();
  });

  it('saves the changed setting, edited and cleared explanations, and keeps question ids', async () => {
    vi.mocked(quizService.get).mockResolvedValue(existing);
    const user = userEvent.setup();
    render(<QuizEditor courseId="c1" />);

    await user.selectOptions(await screen.findByLabelText('After a student submits, show them'), 'never');
    const first = screen.getByLabelText('Explanation for question 1');
    await user.clear(first); // clearing sends an empty string, which the server turns into "none"
    await user.type(screen.getByLabelText('Explanation for question 2'), 'Paris is the capital.');
    await user.click(screen.getByRole('button', { name: 'Update quiz' }));

    expect(quizService.save).toHaveBeenCalledTimes(1);
    const [courseId, draft] = vi.mocked(quizService.save).mock.calls[0];
    expect(courseId).toBe('c1');
    expect(draft.revealAnswers).toBe('never');
    expect(draft.questions.map((q) => q.id)).toEqual(['a', 'b']);
    expect(draft.questions.map((q) => q.explanation)).toEqual(['', 'Paris is the capital.']);
    expect(await screen.findByText('Quiz saved.')).toBeInTheDocument();
  });

  it('limits an explanation to 1000 characters, matching the server', async () => {
    vi.mocked(quizService.get).mockResolvedValue(existing);
    render(<QuizEditor courseId="c1" />);
    expect(await screen.findByLabelText('Explanation for question 1')).toHaveAttribute('maxlength', '1000');
  });
});
