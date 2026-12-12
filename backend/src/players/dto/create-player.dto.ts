import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ShirtSize } from '../../registrations/registration.enums';
import { ShirtModel } from '../shirt-model';
import { PlayerSex } from '../player-sex';

export class CreatePlayerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName: string;

  @IsString()
  @MinLength(6)
  @MaxLength(20)
  dni: string;

  @IsOptional()
  @IsEnum(PlayerSex)
  sex?: PlayerSex;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  cuil?: string;

  @IsOptional()
  @IsDateString()
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  instagram?: string;

  @IsOptional()
  @IsEnum(ShirtSize)
  shirtSize?: ShirtSize;

  @IsOptional()
  @IsEnum(ShirtModel)
  shirtModel?: ShirtModel | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  localityId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  tournamentId?: number;
}
