import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { ShirtSize } from '../registrations/registration.enums';
import { PlayerSex } from './player-sex';
import { ShirtModel } from './shirt-model';
import { TournamentPlayerAssignment } from './tournament-player-assignment.entity';

@Entity('players')
export class Player {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  fullName: string;

  @Column({ unique: true })
  dni: string;

  @Column({ type: 'varchar', nullable: true, unique: true })
  cuil: string | null;

  @Column({ type: 'enum', enum: PlayerSex, enumName: 'player_sex', default: PlayerSex.FEMALE })
  sex: PlayerSex;

  @Column({ type: 'varchar', default: 'Argentina' })
  country: string;

  @Column({ type: 'date', nullable: true })
  birthDate: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', nullable: true })
  instagram: string | null;

  @Column({ type: 'enum', enum: ShirtSize, enumName: 'shirt_size', nullable: true })
  shirtSize: ShirtSize | null;

  @Column({ type: 'enum', enum: ShirtModel, enumName: 'shirt_model', nullable: true })
  shirtModel: ShirtModel | null;

  @OneToMany(() => TournamentPlayerAssignment, (assignment) => assignment.player)
  assignments: TournamentPlayerAssignment[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
