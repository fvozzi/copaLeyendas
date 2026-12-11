import { plainToInstance, Transform, TransformFnParams, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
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
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MinLength(1) @MaxLength(120) locality: string;
  @Transform(({ value }) => optionalText(value, 220)) @IsOptional() @IsString() @MaxLength(220) address?: string;
  @IsEnum(CommunityCourtType) courtType: CommunityCourtType;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.TRINQUET) @IsEnum(TrinquetShareMaterial) trinquetShareMaterial?: TrinquetShareMaterial;
  @Transform(({ value }) => optionalText(value, 100)) @IsOptional() @IsString() @MaxLength(100) trinquetShareMaterialOther?: string;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @IsEnum(FrontonWallOrientation) frontonWallOrientation?: FrontonWallOrientation;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @IsEnum(FrontonTambur) frontonTambur?: FrontonTambur;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @Transform(formBoolean) @IsBoolean() frontonHasCacerola?: boolean;
  @ValidateIf((dto: CreateCommunityCourtDto) => dto.courtType === CommunityCourtType.FRONTON) @IsEnum(FrontonBackType) frontonBackType?: FrontonBackType;
  @Transform(({ value }) => optionalText(value, 100)) @IsOptional() @IsString() @MaxLength(100) frontonReboundMaterial?: string;
  @IsEnum(CommunityFrontisFinish) frontisFinish: CommunityFrontisFinish;
  @IsEnum(CommunityCourtColor) courtColor: CommunityCourtColor;
  @Transform(({ value }) => optionalText(value, 20_000)) @IsOptional() @IsString() @MaxLength(20_000) history?: string;
  @Transform(({ value }) => optionalDate(value)) @IsOptional() @IsDateString({ strict: true }) inaugurationDate?: string;
  @Transform(({ value }) => optionalText(value, 120)) @IsOptional() @IsString() @MaxLength(120) contactName?: string;
  @Transform(({ value }) => optionalText(value, 40)) @IsOptional() @IsString() @MaxLength(40) contactPhone?: string;
  @Transform(({ value }) => optionalEmail(value)) @IsOptional() @IsEmail() @MaxLength(160) contactEmail?: string;
  @Transform(({ value }) => optionalText(value, 300)) @IsOptional() @IsString() @MaxLength(300) contactUrl?: string;
  @Transform(({ value }) => optionalText(value, 300)) @IsOptional() @IsString() @MaxLength(300) contactInstagram?: string;
  @Transform(formBoolean) @IsBoolean() hasSchool: boolean;
  @Transform(formBoolean) @IsBoolean() hasCourtKeeper: boolean;
  @Transform(formBoolean) @IsBoolean() currentlyInUse: boolean;
  @IsOptional() @Transform(formBoolean) @IsBoolean() needsReview?: boolean;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude: number;
  @IsOptional() @Transform(formBoolean) @IsBoolean() locationConfirmed?: boolean;
  @Transform(({ value }) => optionalMeasurement(value)) @IsOptional() @IsNumber() @Min(1) @Max(200) lengthMeters?: number | null;
  @Transform(({ value }) => optionalMeasurement(value)) @IsOptional() @IsNumber() @Min(1) @Max(200) widthMeters?: number | null;
  @Transform(({ value }) => parsePlayerGroups(value)) @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true })
  playerGroups: CommunityCourtPlayerGroupDto[];
}

export class UpdateCommunityCourtDto extends CreateCommunityCourtDto {
  @Transform(formBoolean) @IsBoolean() active: boolean;
}

export class MergeCommunityCourtDuplicateDto {
  @IsInt() @Min(1) keepId: number;
  @IsInt() @Min(1) removeId: number;
}

export class MergeHighConfidenceCommunityCourtDuplicatesDto {
  @IsOptional() @IsString() @MaxLength(80) country?: string;
}

function formBoolean({ value, obj, key }: TransformFnParams) {
  const rawValue = obj && typeof obj === 'object' && key in obj
    ? (obj as Record<string, unknown>)[key]
    : value;
  if (typeof rawValue === 'boolean') return rawValue;
  if (typeof rawValue !== 'string') return rawValue;
  const normalized = rawValue.trim().toLowerCase();
  if (['true', '1', 'on'].includes(normalized)) return true;
  if (['false', '0', 'off'].includes(normalized)) return false;
  return rawValue;
}

function parsePlayerGroups(value: unknown) {
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { return value; }
  }
  if (!Array.isArray(parsed)) return parsed;
  return parsed.map((group) => plainToInstance(CommunityCourtPlayerGroupDto, group, { enableImplicitConversion: true }));
}

function optionalText(value: unknown, maxLength: number) {
  if (typeof value !== 'string') return undefined;
  const result = value.trim().slice(0, maxLength);
  return result || undefined;
}

function optionalEmail(value: unknown) {
  const result = optionalText(value, 160);
  return result && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result) ? result : undefined;
}

function optionalDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) return undefined;
  return value;
}

function optionalMeasurement(value: unknown) {
  if (value === '' || value === null || value === undefined) return undefined;
  const result = Number(value);
  return Number.isFinite(result) && result >= 1 && result <= 200 ? result : undefined;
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
