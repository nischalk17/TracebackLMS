import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { Course } from './course.entity';
import { Enrollment } from './enrollment.entity';

export enum UserRole {
  STUDENT = 'student',
  INSTRUCTOR = 'instructor',
  ADMIN = 'admin',
}

/** An open request to become an instructor ('pending'), or its refusal ('rejected'). */
export type InstructorRequestStatus = 'pending' | 'rejected';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column({ select: false })
  password: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column({
    type: 'enum',
    enum: UserRole,
    default: UserRole.STUDENT,
  })
  role: UserRole;

  /**
   * Set while someone has asked to become an instructor. The role stays STUDENT until an
   * admin approves (the request is then cleared back to null). 'rejected' keeps the answer
   * visible to the user and the admin.
   */
  @Column({ type: 'varchar', length: 16, nullable: true })
  instructorRequestStatus: InstructorRequestStatus | null;

  @Column({ type: 'timestamp', nullable: true })
  instructorRequestedAt: Date | null;

  @OneToMany(() => Course, (course) => course.instructor)
  courses: Course[];

  @OneToMany(() => Enrollment, (enrollment) => enrollment.student)
  enrollments: Enrollment[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
