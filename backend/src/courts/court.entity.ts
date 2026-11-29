import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Venue } from './venue.entity';

@Entity('courts')
export class TournamentCourt {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Column() venueId: number;
  @ManyToOne(() => Venue, { onDelete: 'RESTRICT' }) @JoinColumn({ name: 'venueId' }) venue: Venue;
  @Column({ type: 'varchar', nullable: true }) address: string | null;
  @Column({ type: 'varchar', nullable: true }) city: string | null;
  @Column({ type: 'varchar', nullable: true }) provinceName: string | null;
  @Column({ type: 'boolean', default: true }) active: boolean;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

/** @deprecated Use TournamentCourt. This table represents operational courts used by tournament scheduling. */
export { TournamentCourt as Court };
