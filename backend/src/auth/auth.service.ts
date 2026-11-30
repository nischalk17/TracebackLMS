import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { User, UserRole } from '../entities/user.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { isUniqueViolation } from '../common/db-errors';
import { instructorSignupMode } from './instructor-signup';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private jwtService: JwtService,
  ) {}

  private toAuthResponse(user: User) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      instructorRequestStatus: user.instructorRequestStatus ?? null,
      instructorSignup: instructorSignupMode(),
      accessToken: this.jwtService.sign({
        sub: user.id,
        email: user.email,
        role: user.role,
      }),
    };
  }

  async register(registerDto: RegisterDto) {
    const email = registerDto.email.toLowerCase();
    const existingUser = await this.userRepository.findOne({
      where: { email },
    });
    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    // Asking to be an instructor does not make you one: in approval mode (the default) the
    // account starts as a student with a pending request that an admin decides on.
    const wantsInstructor = registerDto.role === UserRole.INSTRUCTOR;
    const needsApproval =
      wantsInstructor && instructorSignupMode() === 'approval';
    const user = this.userRepository.create({
      ...registerDto,
      email,
      password: await bcrypt.hash(registerDto.password, 10),
      role: needsApproval
        ? UserRole.STUDENT
        : (registerDto.role ?? UserRole.STUDENT),
      instructorRequestStatus: needsApproval ? 'pending' : null,
      instructorRequestedAt: needsApproval ? new Date() : null,
    });
    try {
      return this.toAuthResponse(await this.userRepository.save(user));
    } catch (err) {
      // two simultaneous sign-ups with the same email: the DB constraint wins
      if (isUniqueViolation(err)) {
        throw new ConflictException('Email already exists');
      }
      throw err;
    }
  }

  async login(loginDto: LoginDto) {
    // password column is select:false, so request it explicitly
    const user = await this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email: loginDto.email.toLowerCase() })
      .getOne();

    if (!user || !(await bcrypt.compare(loginDto.password, user.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return this.toAuthResponse(user);
  }

  /**
   * A signed-in student asks to become an instructor (or asks again after a rejection).
   * Asking twice while a request is pending changes nothing.
   */
  async requestInstructorAccess(userId: string) {
    if (instructorSignupMode() === 'open') {
      throw new BadRequestException(
        'Instructor requests are not used on this server',
      );
    }
    const user = await this.validateUserById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    if (user.role !== UserRole.STUDENT) {
      throw new BadRequestException(
        'Only students can request instructor access',
      );
    }
    if (user.instructorRequestStatus !== 'pending') {
      user.instructorRequestStatus = 'pending';
      user.instructorRequestedAt = new Date();
      await this.userRepository.save(user);
    }
    return { instructorRequestStatus: user.instructorRequestStatus };
  }

  validateUserById(userId: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id: userId } });
  }

  async getProfile(userId: string) {
    const user = await this.validateUserById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    // `instructorSignup` lets the UI offer "request instructor access" only when it is used
    return { ...user, instructorSignup: instructorSignupMode() };
  }
}
