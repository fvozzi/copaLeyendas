import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { EventCalendar } from './event-calendar.entity';
import { FriendlyTournament } from './friendly-tournament.entity';
import { Tournament } from '../tournaments/tournament.entity';

export enum AgendaEntryType { FRIENDLY = 'FRIENDLY', COPA_LEYENDAS = 'COPA_LEYENDAS' }

@Entity('agenda_entries')
export class AgendaEntry {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'integer' }) calendarId: number;
  @ManyToOne(() => EventCalendar, (calendar) => calendar.entries, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'calendarId' }) calendar: EventCalendar;
  @Column({ type: 'enum', enum: AgendaEntryType, enumName: 'agenda_entry_type' }) type: AgendaEntryType;
  @Column({ type: 'varchar', length: 180 }) title: string;
  @Column({ type: 'text', nullable: true }) description: string | null;
  @Column({ type: 'date' }) startsAt: string;
  @Column({ type: 'date' }) endsAt: string;
  @Column({ type: 'varchar', length: 180 }) placeName: string;
  @Column({ type: 'varchar', length: 240, nullable: true }) address: string | null;
  @Column({ type: 'varchar', length: 120 }) locality: string;
  @Column({ type: 'varchar', length: 120 }) province: string;
  @Column({ type: 'varchar', length: 120, default: 'Argentina' }) country: string;
  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true }) latitude: number | null;
  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true }) longitude: number | null;
  @Column({ type: 'integer', nullable: true }) tournamentId: number | null;
  @ManyToOne(() => Tournament, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'tournamentId' }) tournament: Tournament | null;
  @Column({ type: 'varchar', nullable: true }) flyerStoredName: string | null;
  @Column({ type: 'varchar', nullable: true }) flyerOriginalName: string | null;
  @Column({ type: 'boolean', default: true }) published: boolean;
  @OneToOne(() => FriendlyTournament, (friendly) => friendly.agendaEntry) friendlyTournament: FriendlyTournament | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
