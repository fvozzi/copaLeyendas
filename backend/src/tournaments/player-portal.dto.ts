import { IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class PlayerPortalLookupDto {
  @IsString()
  @MinLength(4)
  @MaxLength(80)
  documentNumber: string;
}

class PlayerPushKeysDto {
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  p256dh: string;

  @IsString()
  @MinLength(8)
  @MaxLength(500)
  auth: string;
}

export class PlayerPushSubscriptionDto extends PlayerPortalLookupDto {
  @IsString()
  @MinLength(12)
  @MaxLength(3000)
  endpoint: string;

  @ValidateNested()
  @Type(() => PlayerPushKeysDto)
  keys: PlayerPushKeysDto;
}
