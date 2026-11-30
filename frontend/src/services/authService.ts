import api from './api';

export type InstructorRequestStatus = 'pending' | 'rejected';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'student' | 'instructor' | 'admin';
  /** Open request to become an instructor, if any. */
  instructorRequestStatus?: InstructorRequestStatus | null;
  /** Server setting: "approval" means instructors need an admin's approval. */
  instructorSignup?: 'approval' | 'open';
}

export interface AuthResponse {
  accessToken: string;
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'student' | 'instructor' | 'admin';
  instructorRequestStatus?: InstructorRequestStatus | null;
  instructorSignup?: 'approval' | 'open';
}

export const authService = {
  async register(data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    role?: 'student' | 'instructor';
  }): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>('/auth/register', data);
    return response.data;
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>('/auth/login', {
      email,
      password,
    });
    return response.data;
  },

  async requestInstructorAccess(): Promise<{
    instructorRequestStatus: InstructorRequestStatus;
  }> {
    const response = await api.post<{
      instructorRequestStatus: InstructorRequestStatus;
    }>('/auth/instructor-request');
    return response.data;
  },

  async getProfile(): Promise<User> {
    const response = await api.get<User>('/auth/profile');
    return response.data;
  },
};

