import { IsString, MaxLength, MinLength } from 'class-validator';

export class LookupPublicPlayerDto {
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  dni: string;
}
