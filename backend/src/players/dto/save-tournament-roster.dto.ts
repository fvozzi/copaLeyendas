import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, Min } from 'class-validator';

export class SaveTournamentRosterDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tournamentId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  localityId: number;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(3)
  @ArrayUnique()
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  playerIds: number[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  previousCategoryId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  previousLocalityId?: number;
}
