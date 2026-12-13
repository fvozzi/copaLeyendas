import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import { Locality } from '../localities/locality.entity';
import { Tournament } from '../tournaments/tournament.entity';
import { Player } from './player.entity';
import { Category } from '../categories/category.entity';

@Entity('tournament_player_assignments')
@Unique('UQ_tournament_player_assignment', ['tournamentId', 'playerId'])
export class TournamentPlayerAssignment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  tournamentId: number;

  @ManyToOne(() => Tournament, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tournamentId' })
  tournament: Tournament;

  @Column({ type: 'integer' })
  playerId: number;

  @ManyToOne(() => Player, (player) => player.assignments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'playerId' })
  player: Player;

  @Column({ type: 'integer' })
  localityId: number;

  @ManyToOne(() => Locality, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'localityId' })
  locality: Locality;

  @Column({ type: 'integer', nullable: true })
  categoryId: number | null;

  @ManyToOne(() => Category, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'categoryId' })
  category: Category | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
