import { Body, Controller, Delete, Get, Headers, Param, ParseIntPipe, Post, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { TournamentQueryService } from './tournament-query.service';
import { PlayerPortalLookupDto, PlayerPushSubscriptionDto } from './player-portal.dto';
import { PlayerPortalService } from './player-portal.service';

@Controller('public/tournaments')
export class PublicTournamentsController {
  constructor(private readonly tournaments: TournamentQueryService, private readonly playerPortal: PlayerPortalService) {}

  @Get('current')
  current() {
    return this.tournaments.currentPublic();
  }

  @Get('current/map')
  map() {
    return this.tournaments.currentPublicMap();
  }

  @Post('current/player')
  player(@Body() dto: PlayerPortalLookupDto) {
    return this.playerPortal.lookup(dto.documentNumber);
  }

  @Get('player/push-config')
  pushConfig() {
    return this.playerPortal.pushConfig();
  }

  @Post('player/push-subscriptions')
  subscribe(@Body() dto: PlayerPushSubscriptionDto, @Headers('user-agent') userAgent?: string) {
    return this.playerPortal.subscribe(dto, userAgent);
  }

  @Delete('player/push-subscriptions')
  unsubscribe(@Body() dto: { endpoint: string }) {
    return this.playerPortal.unsubscribe(dto.endpoint);
  }

  @Get('matches/:id/photo')
  async matchPhoto(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) response: Response) {
    const file = await this.tournaments.publicMatchPhoto(id);
    response.setHeader('Content-Type', file.contentType);
    response.setHeader('Cache-Control', 'public, max-age=15');
    return new StreamableFile(file.content);
  }

  @Get('matches/:id/clean-photo')
  async cleanMatchPhoto(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) response: Response) {
    const file = await this.tournaments.publicCleanMatchPhoto(id);
    response.setHeader('Content-Type', file.contentType);
    response.setHeader('Cache-Control', 'public, max-age=3600');
    return new StreamableFile(file.content);
  }
}
