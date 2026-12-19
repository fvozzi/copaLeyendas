import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { FriendlyTournament } from './friendly-tournament.entity';

@Entity('friendly_tournament_photos')
export class FriendlyTournamentPhoto {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'integer' }) friendlyTournamentId: number;
  @ManyToOne(() => FriendlyTournament, (tournament) => tournament.photos, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'friendlyTournamentId' }) friendlyTournament: FriendlyTournament;
  @Column({ type: 'varchar' }) storedName: string;
  @Column({ type: 'varchar' }) originalName: string;
  @Column({ type: 'varchar', nullable: true }) caption: string | null;
  @Column({ type: 'date', nullable: true }) takenAt: string | null;
  @Column({ type: 'integer', default: 0 }) sortOrder: number;
  @CreateDateColumn() createdAt: Date;
}
