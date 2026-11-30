export type InstructorSignupMode = 'approval' | 'open';

/**
 * Who may become an instructor.
 * - "approval" (default): choosing Instructor at sign-up creates a student with a pending
 *   request, and an admin approves or rejects it.
 * - "open": anyone can register as an instructor immediately (the old demo behaviour),
 *   switched on with INSTRUCTOR_SIGNUP=open.
 *
 * Read on every call, not at import, so it can be changed without rebuilding and tests can flip it.
 */
export function instructorSignupMode(): InstructorSignupMode {
  return process.env.INSTRUCTOR_SIGNUP === 'open' ? 'open' : 'approval';
}
