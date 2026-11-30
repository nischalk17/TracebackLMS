import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getErrorMessage } from '../utils/errors';
import ErrorMessage from './ErrorMessage';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';

/**
 * For students: ask an admin for instructor access, see where the request stands, or ask again
 * after a refusal. Shown only on servers that use approval (or when the student already has a
 * request), because with open sign-up there is nothing to ask for.
 */
const InstructorAccessCard = () => {
  const { user, requestInstructorAccess, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!user || user.role !== 'student') return null;
  const status = user.instructorRequestStatus ?? null;
  if (!status && user.instructorSignup !== 'approval') return null;

  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(getErrorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="space-y-1">
        <div className="flex items-center gap-2">
          <CardTitle className="text-lg">
            {status ? 'Your instructor request' : 'Want to teach?'}
          </CardTitle>
          {status === 'pending' && <Badge variant="warning">Waiting for an admin</Badge>}
          {status === 'rejected' && <Badge variant="destructive">Declined</Badge>}
        </div>
        <CardDescription>
          {status === 'pending' &&
            'An admin has not decided yet. Until your request is approved you can use the app as a student.'}
          {status === 'rejected' && 'An admin declined your request. You can ask again.'}
          {!status &&
            'Instructors create courses and quizzes. An admin reviews every request.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <ErrorMessage message={error} />}
        {status === 'pending' ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void run(() => refresh(), 'Could not check your request')}
          >
            {busy ? 'Checking...' : 'Check status'}
          </Button>
        ) : (
          <Button
            disabled={busy}
            onClick={() =>
              void run(() => requestInstructorAccess(), 'Could not send your request')
            }
          >
            {busy ? 'Sending...' : status === 'rejected' ? 'Request again' : 'Request instructor access'}
          </Button>
        )}
      </CardContent>
    </Card>
  );
};

export default InstructorAccessCard;
