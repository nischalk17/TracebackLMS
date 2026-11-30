import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import InstructorRequests from './InstructorRequests';
import { adminService, InstructorRequest } from '../services/adminService';

vi.mock('../services/adminService', () => ({
  adminService: {
    instructorRequests: vi.fn(),
    approveInstructor: vi.fn(),
    rejectInstructor: vi.fn(),
  },
}));

const row = (over: Partial<InstructorRequest>): InstructorRequest => ({
  id: 'u1',
  email: 'anna@example.com',
  firstName: 'Anna',
  lastName: 'Lee',
  instructorRequestStatus: 'pending',
  instructorRequestedAt: '2026-11-30T10:00:00.000Z',
  createdAt: '2026-11-30T10:00:00.000Z',
  ...over,
});

const two = {
  items: [
    row({}),
    row({ id: 'u2', email: 'ben@example.com', firstName: 'Ben', instructorRequestStatus: 'rejected' }),
  ],
  pending: 1,
};

beforeEach(() => {
  vi.mocked(adminService.instructorRequests).mockReset().mockResolvedValue(two);
  vi.mocked(adminService.approveInstructor).mockReset().mockResolvedValue();
  vi.mocked(adminService.rejectInstructor).mockReset().mockResolvedValue();
});

describe('InstructorRequests', () => {
  it('lists requests with the pending count; a rejected one can only be approved', async () => {
    render(<InstructorRequests />);
    expect(await screen.findByText('Anna Lee')).toBeInTheDocument();
    expect(screen.getByText('1 pending')).toBeInTheDocument();
    expect(screen.getByText(/anna@example.com/)).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Approve anna@example.com' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject anna@example.com' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve ben@example.com' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject ben@example.com' })).not.toBeInTheDocument();
  });

  it('says so when there are no requests', async () => {
    vi.mocked(adminService.instructorRequests).mockResolvedValue({ items: [], pending: 0 });
    render(<InstructorRequests />);
    expect(await screen.findByText('No instructor requests.')).toBeInTheDocument();
    expect(screen.queryByText(/pending/)).not.toBeInTheDocument();
  });

  it('approving calls the API, reloads the list and tells the page', async () => {
    const onChanged = vi.fn();
    render(<InstructorRequests onChanged={onChanged} />);
    vi.mocked(adminService.instructorRequests).mockResolvedValue({ items: [two.items[1]], pending: 0 });

    await userEvent.click(await screen.findByRole('button', { name: 'Approve anna@example.com' }));

    expect(adminService.approveInstructor).toHaveBeenCalledWith('u1');
    await waitFor(() => expect(screen.queryByText('Anna Lee')).not.toBeInTheDocument());
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(adminService.instructorRequests).toHaveBeenCalledTimes(2);
  });

  it('rejecting calls the reject endpoint, not approve', async () => {
    render(<InstructorRequests />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reject anna@example.com' }));
    expect(adminService.rejectInstructor).toHaveBeenCalledWith('u1');
    expect(adminService.approveInstructor).not.toHaveBeenCalled();
  });

  it('shows an error if loading fails, and if a decision fails (and does not report a change)', async () => {
    vi.mocked(adminService.instructorRequests).mockRejectedValueOnce(new Error('boom'));
    const { unmount } = render(<InstructorRequests />);
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
    unmount();

    const onChanged = vi.fn();
    vi.mocked(adminService.approveInstructor).mockRejectedValue('This user has no instructor request');
    render(<InstructorRequests onChanged={onChanged} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve anna@example.com' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This user has no instructor request');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('reloads when told to (for example after a role change elsewhere on the page)', async () => {
    const { rerender } = render(<InstructorRequests reloadKey={0} />);
    await screen.findByText('Anna Lee');
    rerender(<InstructorRequests reloadKey={1} />);
    await waitFor(() => expect(adminService.instructorRequests).toHaveBeenCalledTimes(2));
  });
});
