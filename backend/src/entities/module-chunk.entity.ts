import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Module } from './module.entity';

/** One retrievable passage of a text module, with its embedding. */
@Entity('module_chunks')
export class ModuleChunk {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Module, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'moduleId' })
  module: Module;

  @Column('uuid')
  moduleId: string;

  /** Denormalised so retrieval can be restricted to one course in one query. */
  @Index()
  @Column('uuid')
  courseId: string;

  @Column()
  position: number;

  @Column('text')
  text: string;

  @Column('jsonb')
  embedding: number[];

  /** Hash of the module title and content when this chunk was made (staleness check). */
  @Column()
  sourceHash: string;

  @CreateDateColumn()
  createdAt: Date;
}
