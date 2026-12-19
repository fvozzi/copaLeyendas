import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';
import { AgendaEntryType } from './agenda-entry.entity';

const optionalNumber = ({ value }: { value: unknown }) => value === '' || value === undefined || value === null ? undefined : Number(value);
const booleanValue = ({ value }: { value: unknown }) => value === true || value === 'true' || value === 'on';

export class CreateCalendarDto {
  @Transform(optionalNumber) @IsInt() @Min(2020) @Max(2100) year: number;
  @IsString() @MinLength(3) @MaxLength(140) title: string;
  @IsOptional() @Transform(booleanValue) @IsBoolean() published?: boolean;
}

export class CreateAgendaEntryDto {
  @Transform(optionalNumber) @IsInt() calendarId: number;
  @IsEnum(AgendaEntryType) type: AgendaEntryType;
  @IsString() @MinLength(3) @MaxLength(180) title: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
  @IsString() @MinLength(2) @MaxLength(180) placeName: string;
  @IsOptional() @IsString() @MaxLength(240) address?: string;
  @IsString() @MinLength(2) @MaxLength(120) locality: string;
  @IsString() @MinLength(2) @MaxLength(120) province: string;
  @IsString() @MinLength(2) @MaxLength(120) country: string;
  @IsOptional() @Transform(optionalNumber) @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @Transform(optionalNumber) @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @ValidateIf((dto) => dto.type === AgendaEntryType.COPA_LEYENDAS && dto.tournamentId !== undefined) @Transform(optionalNumber) @IsInt() tournamentId?: number;
  @IsOptional() @Transform(booleanValue) @IsBoolean() published?: boolean;
  @ValidateIf((dto) => dto.type === AgendaEntryType.FRIENDLY) @IsOptional() @IsString() @MaxLength(5000) friendlySummary?: string;
  @ValidateIf((dto) => dto.type === AgendaEntryType.FRIENDLY) @IsOptional() @IsString() @MaxLength(180) friendlySlug?: string;
}

export class UpdateAgendaEntryDto extends PartialType(CreateAgendaEntryDto) {}
