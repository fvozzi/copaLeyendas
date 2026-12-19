import { Column, CreateDateColumn, Entity, JoinColumn, OneToMany, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { AgendaEntry } from './agenda-entry.entity';
import { FriendlyTournamentPhoto } from './friendly-tournament-photo.entity';

@Entity('friendly_tournaments')
export class FriendlyTournament {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'integer', unique: true }) agendaEntryId: number;
  @OneToOne(() => AgendaEntry, (entry) => entry.friendlyTournament, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'agendaEntryId' }) agendaEntry: AgendaEntry;
  @Column({ type: 'varchar', unique: true, length: 180 }) slug: string;
  @Column({ type: 'text', nullable: true }) summary: string | null;
  @OneToMany(() => FriendlyTournamentPhoto, (photo) => photo.friendlyTournament, { cascade: true }) photos: FriendlyTournamentPhoto[];
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
