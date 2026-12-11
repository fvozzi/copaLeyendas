import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { CommunityCourtPlayerGroup } from './community-court-player-group.entity';
import { CommunityCourtPhoto } from './community-court-photo.entity';

export enum CommunityCourtType { TRINQUET = 'TRINQUET', FRONTON = 'FRONTON' }
export enum CommunityCourtOrganizationType { CLUB = 'CLUB', ASSOCIATION = 'ASSOCIATION', PRIVATE_ESTABLISHMENT = 'PRIVATE_ESTABLISHMENT', EDUCATIONAL_INSTITUTION = 'EDUCATIONAL_INSTITUTION', MUNICIPAL_PUBLIC = 'MUNICIPAL_PUBLIC', UNION_MUTUAL = 'UNION_MUTUAL', NEIGHBORHOOD_CENTER = 'NEIGHBORHOOD_CENTER', OTHER = 'OTHER' }
export enum TrinquetShareMaterial { WOOD = 'WOOD', MASONRY = 'MASONRY', OTHER = 'OTHER' }
export enum FrontonWallOrientation { LEFT_LONG = 'LEFT_LONG', RIGHT_LONG = 'RIGHT_LONG', LEFT_ONLY = 'LEFT_ONLY', RIGHT_ONLY = 'RIGHT_ONLY' }
export enum FrontonTambur { LEFT = 'LEFT', RIGHT = 'RIGHT', BOTH = 'BOTH', NONE = 'NONE' }
export enum FrontonBackType { REBOUND = 'REBOUND', FREE_LIFT = 'FREE_LIFT', NO_REBOUND = 'NO_REBOUND' }
export enum CommunityFrontisFinish { TRADITIONAL = 'TRADITIONAL', HARD_STONE = 'HARD_STONE' }
export enum CommunityCourtColor {
  WHITE = 'WHITE',
  BLUE = 'BLUE',
  LIGHT_BLUE = 'LIGHT_BLUE',
  GREEN = 'GREEN',
  YELLOW = 'YELLOW',
  GRAY = 'GRAY',
  OTHER = 'OTHER',
}

@Entity('community_courts')
export class CommunityCourt {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'varchar', length: 140 }) name: string;
  @Column({ type: 'varchar', length: 32, nullable: true }) organizationType: CommunityCourtOrganizationType | null;
  @Column({ type: 'varchar', length: 160 }) institutionName: string;
  @Column({ type: 'varchar', length: 100, nullable: true }) crestStoredName: string | null;
  @Column({ type: 'varchar', length: 220, nullable: true }) crestOriginalName: string | null;
  @Column({ type: 'varchar', length: 50, nullable: true }) crestMimeType: string | null;
  @Column({ type: 'varchar', length: 80 }) country: string;
  @Column({ type: 'varchar', length: 120 }) province: string;
  @Column({ type: 'varchar', length: 120 }) locality: string;
  @Column({ type: 'varchar', length: 220, nullable: true }) address: string | null;
  @Column({ type: 'varchar', length: 12, nullable: true }) courtType: CommunityCourtType | null;
  @Column({ type: 'varchar', length: 12, nullable: true }) trinquetShareMaterial: TrinquetShareMaterial | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) trinquetShareMaterialOther: string | null;
  @Column({ type: 'varchar', length: 12, nullable: true }) frontonWallOrientation: FrontonWallOrientation | null;
  @Column({ type: 'varchar', length: 16, nullable: true }) frontonTambur: FrontonTambur | null;
  @Column({ type: 'boolean', nullable: true }) frontonHasCacerola: boolean | null;
  @Column({ type: 'varchar', length: 12, nullable: true }) frontonBackType: FrontonBackType | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) frontonReboundMaterial: string | null;
  @Column({ type: 'varchar', length: 24, nullable: true }) frontisFinish: CommunityFrontisFinish | null;
  @Column({ type: 'varchar', length: 10, nullable: true }) courtColor: CommunityCourtColor | null;
  @Column({ type: 'text', nullable: true }) history: string | null;
  @Column({ type: 'date', nullable: true }) inaugurationDate: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) contactName: string | null;
  @Column({ type: 'varchar', length: 40, nullable: true }) contactPhone: string | null;
  @Column({ type: 'varchar', length: 160, nullable: true }) contactEmail: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) contactUrl: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) contactInstagram: string | null;
  @Column({ type: 'boolean', default: false }) hasSchool: boolean;
  @Column({ type: 'boolean', default: false }) hasCourtKeeper: boolean;
  @Column({ type: 'boolean', default: true }) currentlyInUse: boolean;
  @Column({ type: 'boolean', default: false }) needsReview: boolean;
  @Column({ type: 'double precision' }) latitude: number;
  @Column({ type: 'double precision' }) longitude: number;
  @Column({ type: 'boolean', default: true }) locationConfirmed: boolean;
  @Column({ type: 'varchar', length: 160, nullable: true }) sourceName: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) sourceUrl: string | null;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) sourceAliases: string[];
  @Column({ type: 'real', nullable: true }) lengthMeters: number | null;
  @Column({ type: 'real', nullable: true }) widthMeters: number | null;
  @Column({ type: 'boolean', default: true }) active: boolean;
  @OneToMany(() => CommunityCourtPlayerGroup, (group) => group.court, { cascade: true }) playerGroups: CommunityCourtPlayerGroup[];
  @OneToMany(() => CommunityCourtPhoto, (photo) => photo.court, { cascade: true }) photos: CommunityCourtPhoto[];
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
