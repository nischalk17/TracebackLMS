import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import QuizReview from './QuizReview';
import type { QuizQuestion, ReviewItem } from '../services/quizService';

const questions: QuizQuestion[] = [
  { id: 'a', text: 'What is 2 + 2?', options: ['3', '4', '5'], skill: 'Arithmetic' },
  { id: 'b', text: 'Capital of France?', options: ['Paris', 'Rome'], skill: 'Geography' },
];
const review: ReviewItem[] = [
  { questionId: 'a', selectedIndex: 0, correct: false, correctIndex: 1, explanation: 'Two plus two is four.' },
  { questionId: 'b', selectedIndex: 0, correct: true, correctIndex: 0, explanation: null },
];

const row = (text: string) => screen.getByText(text).closest('li') as HTMLElement;

describe('QuizReview', () => {
  it('shows, per question, the answer given, whether it was right, the right answer and why', () => {
    render(
      <QuizReview
        questions={questions}
        answers={[0, 0]}
        results={[false, true]}
        review={review}
        answersRevealed
        revealPolicy="after_attempt"
      />
    );
    // status in words, not colour alone
    expect(screen.getByText('✗ Incorrect')).toBeInTheDocument();
    expect(screen.getByText('✓ Correct')).toBeInTheDocument();

    // question 1: chose "3" (wrong), the right answer is "4"
    expect(within(row('3')).getByText('Your answer')).toBeInTheDocument();
    expect(within(row('4')).getByText('Correct answer')).toBeInTheDocument();
    expect(within(row('5')).queryByText(/answer/)).not.toBeInTheDocument();
    expect(screen.getByText(/Two plus two is four\./)).toBeInTheDocument();
    expect(screen.getByText('Why:')).toBeInTheDocument();

    // question 2 was right: the chosen option is also the correct one; no explanation was written
    const paris = row('Paris');
    expect(within(paris).getByText('Your answer')).toBeInTheDocument();
    expect(within(paris).getByText('Correct answer')).toBeInTheDocument();
    expect(screen.getAllByText('Why:')).toHaveLength(1);
  });

  it('after_pass, before passing: shows right or wrong and the answer given, but never the right answer', () => {
    render(
      <QuizReview
        questions={questions}
        answers={[0, 1]}
        results={[false, false]}
        review={[
          { questionId: 'a', selectedIndex: 0, correct: false },
          { questionId: 'b', selectedIndex: 1, correct: false },
        ]}
        answersRevealed={false}
        revealPolicy="after_pass"
      />
    );
    expect(screen.getByText(/shown once you pass this quiz/)).toBeInTheDocument();
    expect(screen.getAllByText('✗ Incorrect')).toHaveLength(2);
    expect(within(row('3')).getByText('Your answer')).toBeInTheDocument();
    expect(screen.queryByText('Correct answer')).not.toBeInTheDocument();
    expect(screen.queryByText('Why:')).not.toBeInTheDocument();
  });

  it('never: says the instructor does not show the right answers', () => {
    render(
      <QuizReview
        questions={questions}
        answers={[1, 0]}
        results={[true, true]}
        answersRevealed={false}
        revealPolicy="never"
      />
    );
    expect(screen.getByText(/does not show the right answers for this quiz/)).toBeInTheDocument();
    expect(screen.queryByText('Correct answer')).not.toBeInTheDocument();
    expect(screen.getAllByText('✓ Correct')).toHaveLength(2);
  });

  it('works with a server that does not send a review at all (older API)', () => {
    render(
      <QuizReview questions={questions} answers={[1, 1]} results={[true, false]} answersRevealed={false} />
    );
    expect(screen.getByText('✓ Correct')).toBeInTheDocument();
    expect(screen.getByText('✗ Incorrect')).toBeInTheDocument();
    expect(within(row('Rome')).getByText('Your answer')).toBeInTheDocument();
    expect(screen.queryByText(/shown once you pass|does not show/)).not.toBeInTheDocument();
  });

  describe('lesson links', () => {
    const lessons = [
      { id: 'm1', title: 'arithmetic' }, // matches the skill "Arithmetic" ignoring case
      { id: 'm2', title: 'Something else' },
    ];

    it('offers the matching lesson for a wrong answer only, and opens it when clicked', async () => {
      const onOpenLesson = vi.fn();
      render(
        <QuizReview
          questions={questions}
          answers={[0, 1]}
          results={[false, false]}
          review={review}
          answersRevealed
          lessons={[...lessons, { id: 'm3', title: 'Geography' }]}
          onOpenLesson={onOpenLesson}
        />
      );
      const buttons = screen.getAllByRole('button', { name: /Review the lesson/ });
      expect(buttons).toHaveLength(2);
      await userEvent.click(screen.getByRole('button', { name: 'Review the lesson: arithmetic' }));
      expect(onOpenLesson).toHaveBeenCalledWith('m1');
    });

    it('offers nothing for a right answer, for a question with no matching lesson, or without a handler', () => {
      const { rerender } = render(
        <QuizReview
          questions={questions}
          answers={[1, 0]}
          results={[true, true]}
          review={review}
          answersRevealed
          lessons={lessons}
          onOpenLesson={vi.fn()}
        />
      );
      expect(screen.queryByRole('button')).not.toBeInTheDocument(); // both right

      rerender(
        <QuizReview
          questions={questions}
          answers={[0, 1]}
          results={[false, false]}
          review={review}
          answersRevealed
          lessons={[{ id: 'm2', title: 'Something else' }]}
          onOpenLesson={vi.fn()}
        />
      );
      expect(screen.queryByRole('button')).not.toBeInTheDocument(); // nothing matches

      rerender(
        <QuizReview
          questions={questions}
          answers={[0, 1]}
          results={[false, false]}
          review={review}
          answersRevealed
          lessons={lessons}
        />
      );
      expect(screen.queryByRole('button')).not.toBeInTheDocument(); // nothing to call
    });
  });
});
