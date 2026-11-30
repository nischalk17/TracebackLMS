import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import StudyAssistant from './StudyAssistant';
import { assistantService } from '../services/assistantService';

vi.mock('../services/assistantService', () => ({
  assistantService: { status: vi.fn(), ask: vi.fn() },
}));

const status = (available: boolean) => ({ available, indexedModules: 2, skippedModules: 1 });

describe('StudyAssistant', () => {
  it('renders nothing when the server has no AI key', async () => {
    vi.mocked(assistantService.status).mockResolvedValue(status(false));
    const { container } = render(<StudyAssistant courseId="c1" />);
    await vi.waitFor(() => expect(assistantService.status).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the answer with its sources and marks cited passages', async () => {
    vi.mocked(assistantService.status).mockResolvedValue(status(true));
    vi.mocked(assistantService.ask).mockResolvedValue({
      answer: 'Providers hold logic [1].',
      sources: [
        { n: 1, moduleId: 'm1', moduleTitle: 'Providers', snippet: 'A provider is...', score: 0.9, cited: true },
        { n: 2, moduleId: 'm2', moduleTitle: 'DTOs', snippet: 'DTOs validate...', score: 0.4, cited: false },
      ],
    });
    render(<StudyAssistant courseId="c1" />);

    expect(await screen.findByText(/2 lessons; 1 video\/PDF lesson is not searched/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Your question'), 'What is a provider?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(await screen.findByText('Providers hold logic [1].')).toBeInTheDocument();
    expect(assistantService.ask).toHaveBeenCalledWith('c1', 'What is a provider?');
    expect(screen.getByText(/\[1\] Providers \(cited\)/)).toBeInTheDocument();
    expect(screen.getByText(/\[2\] DTOs$/)).toBeInTheDocument();
  });

  it('shows code in an answer as a code block, not as raw backticks', async () => {
    vi.mocked(assistantService.status).mockResolvedValue(status(true));
    vi.mocked(assistantService.ask).mockResolvedValue({
      answer: ['Insert after a held node [1].', '', '```python', 'head.next = Node(99, head.next)', '```'].join(
        '\n'
      ),
      sources: [],
    });
    const { container } = render(<StudyAssistant courseId="c1" />);
    await userEvent.type(await screen.findByLabelText('Your question'), 'how to insert?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText('Insert after a held node [1].')).toBeInTheDocument();
    expect(container.querySelector('pre code')!.textContent).toBe('head.next = Node(99, head.next)');
    expect(container.textContent).not.toContain('```');
  });

  it('shows a readable error when the assistant fails', async () => {
    vi.mocked(assistantService.status).mockResolvedValue(status(true));
    vi.mocked(assistantService.ask).mockRejectedValue('The study assistant is busy right now. Try again in a minute.');
    render(<StudyAssistant courseId="c1" />);
    await userEvent.type(await screen.findByLabelText('Your question'), 'anything');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText(/busy right now/)).toBeInTheDocument();
  });
});
