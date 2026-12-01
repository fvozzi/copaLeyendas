import { plainToInstance, Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { CommunityPlayerGender } from './community-court-player-group.entity';
import { CommunityCourtColor, CommunityCourtOrganizationType, CommunityCourtType, CommunityFrontisFinish, FrontonBackType, FrontonTambur, FrontonWallOrientation, TrinquetShareMaterial } from './community-court.entity';

export class CommunityCourtPlayerGroupDto {
  @IsEnum(CommunityPlayerGender) gender: CommunityPlayerGender;
  @IsOptional() @IsInt() @Min(0) @Max(120) minAge?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(120) maxAge?: number | null;
  @IsInt() @Min(1) @Max(100_000) playerCount: number;
}

export class CreateCommunityCourtDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MinLength(2) @MaxLength(140) name: string;
  @IsEnum(CommunityCourtOrganizationType) organizationType: CommunityCourtOrganizationType;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MinLength(2) @MaxLength(160) institutionName: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MinLength(2) @MaxLength(80) country: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MinLength(2) @MaxLength(120) province: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MinLength(2) @MaxLength(120) locality: string;
  @IsOptional() @IsString() @MaxLength(220) address?: string;
  @IsEnum(CommunityCourtType) courtType: CommunityCourtType;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.TRINQUET) @IsEnum(TrinquetShareMaterial) trinquetShareMaterial?: TrinquetShareMaterial;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.TRINQUET && dto.trinquetShareMaterial === TrinquetShareMaterial.OTHER) @IsString() @MinLength(2) @MaxLength(100) trinquetShareMaterialOther?: string;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @IsEnum(FrontonWallOrientation) frontonWallOrientation?: FrontonWallOrientation;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @IsEnum(FrontonTambur) frontonTambur?: FrontonTambur;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @Transform(({ value }) => value === true || value === 'true') @IsBoolean() frontonHasCacerola?: boolean;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @IsEnum(FrontonBackType) frontonBackType?: FrontonBackType;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON && dto.frontonBackType === FrontonBackType.REBOUND) @IsString() @MinLength(2) @MaxLength(100) frontonReboundMaterial?: string;
  @IsEnum(CommunityFrontisFinish) frontisFinish: CommunityFrontisFinish;
  @IsEnum(CommunityCourtColor) courtColor: CommunityCourtColor;
  @IsOptional() @IsString() @MaxLength(3000) history?: string;
  @IsOptional() @IsDateString({ strict: true }) inaugurationDate?: string;
  @IsOptional() @IsString() @MaxLength(120) contactName?: string;
  @IsOptional() @IsString() @MaxLength(40) contactPhone?: string;
  @IsOptional() @IsEmail() @MaxLength(160) contactEmail?: string;
  @IsOptional() @IsString() @MaxLength(300) contactUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) contactInstagram?: string;
  @Transform(({ value }) => value === true || value === 'true') @IsBoolean() hasSchool: boolean;
  @Transform(({ value }) => value === true || value === 'true') @IsBoolean() hasCourtKeeper: boolean;
  @Transform(({ value }) => value === true || value === 'true') @IsBoolean() currentlyInUse: boolean;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(200) lengthMeters?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(200) widthMeters?: number | null;
  @Transform(({ value }) => parsePlayerGroups(value)) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true })
  playerGroups: CommunityCourtPlayerGroupDto[];
}

export class UpdateCommunityCourtDto extends CreateCommunityCourtDto {
  @Transform(({ value }) => value === true || value === 'true') @IsBoolean() active: boolean;
}

function parsePlayerGroups(value: unknown) {
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { return value; }
  }
  if (!Array.isArray(parsed)) return parsed;
  return parsed.map((group) => plainToInstance(CommunityCourtPlayerGroupDto, group, { enableImplicitConversion: true }));
}

export class QueryCommunityCourtsDto {
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsString() @MaxLength(80) country?: string;
  @IsOptional() @IsEnum(CommunityCourtType) courtType?: CommunityCourtType;
  @IsOptional() @IsEnum(CommunityPlayerGender) gender?: CommunityPlayerGender;
  @IsOptional() @IsInt() @Min(0) @Max(120) age?: number;
}

export class GeocodeCommunityCourtDto {
  @IsString() @MinLength(2) @MaxLength(300) query: string;
  @IsOptional() @IsString() @Matches(/^[a-z]{2}$/i) countryCode?: string;
}
