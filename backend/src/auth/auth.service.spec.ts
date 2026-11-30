import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { User, UserRole } from '../entities/user.entity';

describe('AuthService', () => {
  let service: AuthService;
  const repo = {
    findOne: jest.fn(),
    create: jest.fn((u: Partial<User>) => u),
    save: jest.fn((u: Partial<User>) => Promise.resolve({ id: 'u1', ...u })),
    createQueryBuilder: jest.fn(),
  };
  const jwt = { sign: jest.fn(() => 'signed-token') };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: repo },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  const mockLookup = (user: Partial<User> | null) =>
    repo.createQueryBuilder.mockReturnValue({
      addSelect: () => ({ where: () => ({ getOne: () => user }) }),
    });

  describe('register', () => {
    const dto = {
      email: 'New@Example.com',
      password: 'secret1',
      firstName: 'A',
      lastName: 'B',
    };

    it('hashes the password, lowercases the email, defaults to student', async () => {
      repo.findOne.mockResolvedValue(null);
      const res = await service.register(dto);

      const saved = repo.save.mock.calls[0][0] as User;
      expect(saved.password).not.toBe('secret1');
      expect(await bcrypt.compare('secret1', saved.password)).toBe(true);
      expect(saved.email).toBe('new@example.com');
      expect(res.role).toBe(UserRole.STUDENT);
      expect(res.accessToken).toBe('signed-token');
      expect(res).not.toHaveProperty('password');
    });

    it('throws Conflict when the email exists', async () => {
      repo.findOne.mockResolvedValue({ id: 'x' });
      await expect(service.register(dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('instructor approval', () => {
    const dto = {
      email: 'teach@example.com',
      password: 'secret1',
      firstName: 'T',
      lastName: 'Eacher',
      role: UserRole.INSTRUCTOR,
    };
    const saved = () => repo.save.mock.calls[0][0] as User;
    let original: string | undefined;

    beforeEach(() => {
      original = process.env.INSTRUCTOR_SIGNUP;
      delete process.env.INSTRUCTOR_SIGNUP; // the default is approval
      repo.findOne.mockResolvedValue(null);
    });
    afterEach(() => {
      if (original === undefined) delete process.env.INSTRUCTOR_SIGNUP;
      else process.env.INSTRUCTOR_SIGNUP = original;
    });

    it('registering as an instructor makes a student with a pending request by default', async () => {
      const res = await service.register(dto);
      expect(saved().role).toBe(UserRole.STUDENT);
      expect(saved().instructorRequestStatus).toBe('pending');
      expect(saved().instructorRequestedAt).toBeInstanceOf(Date);
      expect(res.role).toBe(UserRole.STUDENT);
      expect(res.instructorRequestStatus).toBe('pending');
      // the token must not carry the role that was asked for
      expect(jwt.sign).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRole.STUDENT }),
      );
    });

    it('INSTRUCTOR_SIGNUP=open keeps the old behaviour: an instructor straight away', async () => {
      process.env.INSTRUCTOR_SIGNUP = 'open';
      const res = await service.register(dto);
      expect(saved().role).toBe(UserRole.INSTRUCTOR);
      expect(saved().instructorRequestStatus).toBeNull();
      expect(res.role).toBe(UserRole.INSTRUCTOR);
    });

    it('any other value of the setting still means approval (fails safe)', async () => {
      process.env.INSTRUCTOR_SIGNUP = 'OPEN ';
      await service.register(dto);
      expect(saved().role).toBe(UserRole.STUDENT);
    });

    it('a plain student sign-up has no request in either mode', async () => {
      await service.register({ ...dto, role: UserRole.STUDENT });
      expect(saved().instructorRequestStatus).toBeNull();
      expect(saved().instructorRequestedAt).toBeNull();
    });

    describe('requestInstructorAccess', () => {
      const student = (over: Partial<User> = {}) => ({
        id: 'u1',
        role: UserRole.STUDENT,
        instructorRequestStatus: null,
        instructorRequestedAt: null,
        ...over,
      });

      it('lets a student ask, and records when', async () => {
        const user = student();
        repo.findOne.mockResolvedValue(user);
        const res = await service.requestInstructorAccess('u1');
        expect(res).toEqual({ instructorRequestStatus: 'pending' });
        expect(user.instructorRequestedAt).toBeInstanceOf(Date);
        expect(repo.save).toHaveBeenCalledTimes(1);
      });

      it('lets a rejected student ask again', async () => {
        const user = student({ instructorRequestStatus: 'rejected' });
        repo.findOne.mockResolvedValue(user);
        await service.requestInstructorAccess('u1');
        expect(user.instructorRequestStatus).toBe('pending');
      });

      it('asking again while pending changes nothing (no new timestamp, no write)', async () => {
        const when = new Date('2026-01-01');
        repo.findOne.mockResolvedValue(
          student({
            instructorRequestStatus: 'pending',
            instructorRequestedAt: when,
          }),
        );
        await service.requestInstructorAccess('u1');
        expect(repo.save).not.toHaveBeenCalled();
      });

      it('refuses instructors and admins (they have nothing to request)', async () => {
        for (const role of [UserRole.INSTRUCTOR, UserRole.ADMIN]) {
          repo.findOne.mockResolvedValue(student({ role }));
          await expect(
            service.requestInstructorAccess('u1'),
          ).rejects.toBeInstanceOf(BadRequestException);
        }
      });

      it('is not used when sign-up is open, and rejects an unknown user', async () => {
        process.env.INSTRUCTOR_SIGNUP = 'open';
        await expect(
          service.requestInstructorAccess('u1'),
        ).rejects.toBeInstanceOf(BadRequestException);
        delete process.env.INSTRUCTOR_SIGNUP;
        repo.findOne.mockResolvedValue(null);
        await expect(
          service.requestInstructorAccess('ghost'),
        ).rejects.toBeInstanceOf(UnauthorizedException);
      });
    });
  });

  describe('login', () => {
    it('returns a token for valid credentials', async () => {
      mockLookup({
        id: 'u1',
        email: 'a@b.c',
        role: UserRole.INSTRUCTOR,
        password: await bcrypt.hash('pw12345', 4),
      });
      const res = await service.login({ email: 'a@b.c', password: 'pw12345' });
      expect(res.accessToken).toBe('signed-token');
      expect(res).not.toHaveProperty('password');
    });

    it('rejects a wrong password and an unknown user alike', async () => {
      mockLookup({ password: await bcrypt.hash('right', 4) });
      await expect(
        service.login({ email: 'a@b.c', password: 'wrong' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      mockLookup(null);
      await expect(
        service.login({ email: 'x@y.z', password: 'whatever' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
