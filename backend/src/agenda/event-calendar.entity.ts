import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { AgendaEntry } from './agenda-entry.entity';

@Entity('event_calendars')
export class EventCalendar {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'integer', unique: true }) year: number;
  @Column({ type: 'varchar', length: 140 }) title: string;
  @Column({ type: 'boolean', default: true }) published: boolean;
  @OneToMany(() => AgendaEntry, (entry) => entry.calendar) entries: AgendaEntry[];
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
