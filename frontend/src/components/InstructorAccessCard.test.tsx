import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import InstructorAccessCard from './InstructorAccessCard';
import { useAuth } from '../contexts/AuthContext';

vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }));

type TestUser = {
  role: 'student' | 'instructor' | 'admin';
  instructorRequestStatus?: 'pending' | 'rejected' | null;
  instructorSignup?: 'approval' | 'open';
} | null;

const setup = (user: TestUser, over: Record<string, unknown> = {}) => {
  const request = vi.fn().mockResolvedValue({});
  const refresh = vi.fn().mockResolvedValue({});
  vi.mocked(useAuth).mockReturnValue({
    user,
    requestInstructorAccess: request,
    refresh,
    ...over,
  } as unknown as ReturnType<typeof useAuth>);
  const view = render(<InstructorAccessCard />);
  return { request, refresh, ...view };
};

describe('InstructorAccessCard', () => {
  it('shows nothing for instructors, admins or a signed-out visitor', () => {
    for (const user of [
      { role: 'instructor', instructorSignup: 'approval' },
      { role: 'admin', instructorSignup: 'approval' },
      null,
    ] as TestUser[]) {
      const { container, unmount } = setup(user);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it('shows nothing to a student when the server lets anyone teach (open sign-up)', () => {
    const { container } = setup({ role: 'student', instructorSignup: 'open' });
    expect(container).toBeEmptyDOMElement();
  });

  it('invites a student to ask, and sends the request when clicked', async () => {
    const { request } = setup({ role: 'student', instructorSignup: 'approval' });
    expect(screen.getByText('Want to teach?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Request instructor access' }));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('while pending: explains the wait and offers only "Check status"', async () => {
    const { refresh, request } = setup({
      role: 'student',
      instructorRequestStatus: 'pending',
      instructorSignup: 'approval',
    });
    expect(screen.getByText('Waiting for an admin')).toBeInTheDocument();
    expect(screen.getByText(/you can use the app as a student/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Request/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check status' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it('after a refusal: says so and lets the student ask again', async () => {
    const { request } = setup({
      role: 'student',
      instructorRequestStatus: 'rejected',
      instructorSignup: 'approval',
    });
    expect(screen.getByText('Declined')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Request again' }));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('still shows an existing request even if the server later switches to open sign-up', () => {
    setup({ role: 'student', instructorRequestStatus: 'pending', instructorSignup: 'open' });
    expect(screen.getByText('Waiting for an admin')).toBeInTheDocument();
  });

  it('shows a readable error when the request fails', async () => {
    setup(
      { role: 'student', instructorSignup: 'approval' },
      { requestInstructorAccess: vi.fn().mockRejectedValue('Could not send your request') }
    );
    await userEvent.click(screen.getByRole('button', { name: 'Request instructor access' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not send your request');
  });
});
