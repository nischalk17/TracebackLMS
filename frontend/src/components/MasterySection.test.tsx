import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import MasterySection from './MasterySection';
import { masteryService, MasteryReport } from '../services/masteryService';

vi.mock('../services/masteryService', () => ({
  masteryService: { mine: vi.fn() },
}));

const report = (over: Partial<MasteryReport> = {}): MasteryReport => ({
  courseId: 'c1',
  method: 'estimate',
  model: null,
  totalAnswers: 9,
  skills: [
    { skill: 'Generics', attempts: 2, correct: 0, mastery: 0.25, method: 'estimate', confidence: 'low', usesClassData: false },
    { skill: 'Interfaces', attempts: 6, correct: 5, mastery: 0.75, method: 'estimate', confidence: 'medium', usesClassData: false },
  ],
  ...over,
});

describe('MasterySection', () => {
  it('shows each skill with a labelled bar and flags early estimates', async () => {
    vi.mocked(masteryService.mine).mockResolvedValue(report());
    render(<MasterySection courseId="c1" />);

    expect(await screen.findByText('Generics')).toBeInTheDocument();
    expect(screen.getByText(/25% · Needs practice/)).toBeInTheDocument();
    expect(screen.getByText(/75% · Strong/)).toBeInTheDocument();
    expect(screen.getAllByText('Early estimate')).toHaveLength(1); // only the 2-answer skill
    expect(screen.getByRole('progressbar', { name: 'Generics mastery' })).toHaveAttribute(
      'aria-valuenow',
      '25'
    );
    expect(screen.getByText(/from your quiz accuracy/)).toBeInTheDocument();
  });

  it('is honest about what produced the number when a trained model is used', async () => {
    vi.mocked(masteryService.mine).mockResolvedValue(
      report({ method: 'model', model: { dataset: 'assistments', heldOutAuc: 0.74 } })
    );
    render(<MasterySection courseId="c1" />);
    expect(await screen.findByText(/trained on assistments \(held-out AUC 0\.74\)/)).toBeInTheDocument();
  });

  it('says when class data was used, and only for those skills', async () => {
    const base = report({ method: 'model', model: { dataset: 'assistments', heldOutAuc: 0.72 } });
    base.skills[1] = { ...base.skills[1], method: 'model', usesClassData: true };
    vi.mocked(masteryService.mine).mockResolvedValue(base);
    render(<MasterySection courseId="c1" />);
    expect(await screen.findByText(/it also uses how they do on the skill/)).toBeInTheDocument();
    expect(screen.getAllByText(/adjusted for how your class does on this skill/)).toHaveLength(1);
  });

  it('does not mention classmates when none of the numbers used them', async () => {
    vi.mocked(masteryService.mine).mockResolvedValue(
      report({ method: 'model', model: { dataset: 'assistments', heldOutAuc: 0.72 } })
    );
    render(<MasterySection courseId="c1" />);
    await screen.findByText('Generics');
    expect(screen.queryByText(/classmates|your class/)).not.toBeInTheDocument();
  });

  it('renders nothing before the student has answered any question', async () => {
    vi.mocked(masteryService.mine).mockResolvedValue(report({ skills: [], totalAnswers: 0 }));
    const { container } = render(<MasterySection courseId="c1" />);
    await vi.waitFor(() => expect(masteryService.mine).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('shows an error instead of failing silently', async () => {
    vi.mocked(masteryService.mine).mockRejectedValue(new Error('boom'));
    render(<MasterySection courseId="c1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });
});
