import { useCallback, useEffect, useState } from 'react';
import { adminService, InstructorRequest } from '../services/adminService';
import { getErrorMessage } from '../utils/errors';
import ErrorMessage from './ErrorMessage';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '');

/**
 * Admin: people who asked to become instructors. Pending requests come first. Approving makes
 * the person an instructor at once; rejecting keeps them a student and shows them the refusal.
 */
const InstructorRequests = ({
  reloadKey = 0,
  onChanged,
}: {
  /** Change this to reload (for example after the admin changes a role elsewhere on the page). */
  reloadKey?: number;
  /** Called after an approval or rejection so the page can refresh its counts. */
  onChanged?: () => void;
}) => {
  const [items, setItems] = useState<InstructorRequest[] | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await adminService.instructorRequests();
      setItems(data.items);
      setPending(data.pending);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load instructor requests'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const decide = async (r: InstructorRequest, action: 'approve' | 'reject') => {
    setBusyId(r.id);
    try {
      if (action === 'approve') await adminService.approveInstructor(r.id);
      else await adminService.rejectInstructor(r.id);
      await load();
      onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, `Could not ${action} this request`));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle className="text-xl">Instructor requests</CardTitle>
          {pending > 0 && <Badge variant="warning">{pending} pending</Badge>}
        </div>
        <CardDescription>
          Approving makes the person an instructor straight away. Rejecting keeps them a student.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <ErrorMessage message={error} />}
        {items === null && !error && <p className="text-sm text-muted-foreground">Loading...</p>}
        {items !== null && items.length === 0 && (
          <p className="text-sm text-muted-foreground">No instructor requests.</p>
        )}
        {items !== null && items.length > 0 && (
          <ul className="divide-y divide-border">
            {items.map((r) => (
              <li
                key={r.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    {r.firstName} {r.lastName}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {r.email}
                    {r.instructorRequestedAt && ` · asked ${when(r.instructorRequestedAt)}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={r.instructorRequestStatus === 'pending' ? 'warning' : 'secondary'}>
                    {r.instructorRequestStatus === 'pending' ? 'Pending' : 'Rejected'}
                  </Badge>
                  <Button
                    size="sm"
                    disabled={busyId === r.id}
                    aria-label={`Approve ${r.email}`}
                    onClick={() => void decide(r, 'approve')}
                  >
                    Approve
                  </Button>
                  {r.instructorRequestStatus === 'pending' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === r.id}
                      aria-label={`Reject ${r.email}`}
                      onClick={() => void decide(r, 'reject')}
                    >
                      Reject
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};

export default InstructorRequests;
