import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Res, StreamableFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { CreateCommunityCourtDto, GeocodeCommunityCourtDto, QueryCommunityCourtsDto } from './court-directory.dto';
import { CourtDirectoryService } from './court-directory.service';

@Controller('public/court-directory')
export class CourtDirectoryController {
  constructor(private readonly directory: CourtDirectoryService) {}

  @Get()
  list(@Query() query: QueryCommunityCourtsDto) {
    return this.directory.list(query);
  }

  @Get('catalog')
  catalog(@Query('country') country: string | undefined, @Res({ passthrough: true }) response: Response) {
    response.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
    return this.directory.catalog(country);
  }

  @Get('details')
  details(@Query('ids') ids = '', @Res({ passthrough: true }) response: Response) {
    response.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return this.directory.details(ids);
  }

  @Get('geocode')
  geocode(@Query() query: GeocodeCommunityCourtDto) {
    return this.directory.geocode(query.query, query.countryCode);
  }

  @Post()
  @UseInterceptors(FileFieldsInterceptor([{ name: 'photos', maxCount: 6 }, { name: 'crest', maxCount: 1 }], { storage: memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 7 } }))
  create(@Body() dto: CreateCommunityCourtDto, @UploadedFiles() files: { photos?: Express.Multer.File[]; crest?: Express.Multer.File[] } = {}) {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    const photos = (files.photos ?? []).filter((photo) => allowedTypes.includes(photo.mimetype));
    const crestCandidate = files.crest?.[0];
    const crest = crestCandidate && ['image/jpeg', 'image/png', 'image/webp'].includes(crestCandidate.mimetype) ? crestCandidate : undefined;
    return this.directory.create(dto, photos, crest);
  }

  @Get(':courtId/crest')
  async crest(@Param('courtId', ParseIntPipe) courtId: number, @Res({ passthrough: true }) response: Response) {
    const crest = await this.directory.crest(courtId);
    response.setHeader('Content-Type', crest.mimeType);
    response.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(crest.originalName)}`);
    response.setHeader('Cache-Control', 'public, max-age=86400');
    return new StreamableFile(crest.buffer);
  }

  @Get(':courtId/photos/:photoId')
  async photo(@Param('courtId', ParseIntPipe) courtId: number, @Param('photoId', ParseIntPipe) photoId: number, @Res({ passthrough: true }) response: Response) {
    const photo = await this.directory.photo(courtId, photoId);
    response.setHeader('Content-Type', photo.mimeType);
    response.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(photo.originalName)}`);
    response.setHeader('Cache-Control', 'public, max-age=86400');
    return new StreamableFile(photo.buffer);
  }
}
