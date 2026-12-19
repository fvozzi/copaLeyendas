import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Res, StreamableFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DirectorGuard } from '../auth/director.guard';
import { AgendaService } from './agenda.service';
import { CreateAgendaEntryDto, CreateCalendarDto, UpdateAgendaEntryDto } from './agenda.dto';

const agendaUploads = FileFieldsInterceptor([{ name: 'flyer', maxCount: 1 }, { name: 'photos', maxCount: 20 }], { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 21 } });

@Controller('agenda')
@UseGuards(JwtAuthGuard, DirectorGuard)
export class AgendaController {
  constructor(private readonly agenda: AgendaService) {}
  @Get() list() { return this.agenda.adminCalendars(); }
  @Post('calendars') createCalendar(@Body() dto: CreateCalendarDto) { return this.agenda.createCalendar(dto); }
  @Post('entries') @UseInterceptors(agendaUploads) createEntry(@Body() dto: CreateAgendaEntryDto, @UploadedFiles() files: { flyer?: Express.Multer.File[]; photos?: Express.Multer.File[] } = {}) { return this.agenda.createEntry(dto, { flyer: files.flyer?.[0], photos: files.photos }); }
  @Patch('entries/:id') @UseInterceptors(agendaUploads) updateEntry(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateAgendaEntryDto, @UploadedFiles() files: { flyer?: Express.Multer.File[]; photos?: Express.Multer.File[] } = {}) { return this.agenda.updateEntry(id, dto, { flyer: files.flyer?.[0], photos: files.photos }); }
  @Delete('entries/:id') removeEntry(@Param('id', ParseIntPipe) id: number) { return this.agenda.removeEntry(id); }
}

@Controller('public/agenda')
export class PublicAgendaController {
  constructor(private readonly agenda: AgendaService) {}
  @Get() calendar(@Query('year') year?: string) { return this.agenda.publicCalendar(year ? Number(year) : undefined); }
  @Get('friendly/:slug') friendly(@Param('slug') slug: string) { return this.agenda.publicFriendly(slug); }
  @Get('entries/:id/flyer') async flyer(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) response: Response) { const file = await this.agenda.flyer(id); response.setHeader('Content-Type', 'image/jpeg'); response.setHeader('Cache-Control', 'public, max-age=86400'); return new StreamableFile(file.buffer); }
  @Get('friendly/:slug/photos/:photoId') async photo(@Param('slug') slug: string, @Param('photoId', ParseIntPipe) photoId: number, @Res({ passthrough: true }) response: Response) { const file = await this.agenda.friendlyPhoto(slug, photoId); response.setHeader('Content-Type', 'image/jpeg'); response.setHeader('Cache-Control', 'public, max-age=86400'); return new StreamableFile(file.buffer); }
}
