import { Body, Controller, Delete, ForbiddenException, Get, Param, ParseIntPipe, Patch, Post, Query, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '../auth/user.entity';
import { MergeCommunityCourtDuplicateDto, MergeHighConfidenceCommunityCourtDuplicatesDto, UpdateCommunityCourtDto } from './court-directory.dto';
import { CourtDirectoryImportService } from './court-directory-import.service';
import { CourtDirectoryService } from './court-directory.service';

@Controller('court-directory')
@UseGuards(JwtAuthGuard)
export class CourtDirectoryAdminController {
  constructor(private readonly directory: CourtDirectoryService, private readonly importer: CourtDirectoryImportService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('search') search?: string,
    @Query('country') country?: string,
    @Query('location') location?: string,
    @Query('review') review?: string,
  ) {
    this.assertDirector(user);
    return this.directory.adminList({ page, pageSize, search, country, location, review });
  }

  @Post('import/preview')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } }))
  previewImport(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file?: Express.Multer.File, @Body('coordinateOverrides') coordinateOverrides?: string) {
    this.assertDirector(user);
    return this.importer.preview(file, coordinateOverrides);
  }

  @Post('import/confirm')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } }))
  confirmImport(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
    @Body('selectedRecordIds') selectedRecordIds?: string,
    @Body('coordinateOverrides') coordinateOverrides?: string,
    @Body('reviewRecordIds') reviewRecordIds?: string,
  ) {
    this.assertDirector(user);
    return this.importer.confirm(file, selectedRecordIds, coordinateOverrides, reviewRecordIds);
  }

  @Get('duplicates')
  duplicates(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('country') country?: string,
  ) {
    this.assertDirector(user);
    return this.directory.adminDuplicateCandidates({ page, pageSize, country });
  }

  @Post('duplicates/merge')
  mergeDuplicate(@CurrentUser() user: AuthenticatedUser, @Body() dto: MergeCommunityCourtDuplicateDto) {
    this.assertDirector(user);
    return this.directory.adminMergeDuplicate(dto.keepId, dto.removeId);
  }

  @Post('duplicates/merge-high-confidence')
  mergeHighConfidenceDuplicates(@CurrentUser() user: AuthenticatedUser, @Body() dto: MergeHighConfidenceCommunityCourtDuplicatesDto) {
    this.assertDirector(user);
    return this.directory.adminMergeHighConfidenceDuplicates(dto.country);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseIntPipe) id: number) {
    this.assertDirector(user);
    return this.directory.adminGet(id);
  }

  @Patch(':id/confirm-and-publish')
  confirmAndPublish(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseIntPipe) id: number) {
    this.assertDirector(user);
    return this.directory.adminConfirmAndPublish(id);
  }

  @Patch(':id/mark-reviewed')
  markReviewed(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseIntPipe) id: number) {
    this.assertDirector(user);
    return this.directory.adminMarkReviewed(id);
  }

  @Patch(':id')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'photos', maxCount: 6 }, { name: 'crest', maxCount: 1 }], { storage: memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 7 } }))
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCommunityCourtDto, @UploadedFiles() files: { photos?: Express.Multer.File[]; crest?: Express.Multer.File[] } = {}) {
    this.assertDirector(user);
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    const photos = (files.photos ?? []).filter((photo) => allowedTypes.includes(photo.mimetype));
    const crestCandidate = files.crest?.[0];
    const crest = crestCandidate && ['image/jpeg', 'image/png', 'image/webp'].includes(crestCandidate.mimetype) ? crestCandidate : undefined;
    return this.directory.adminUpdate(id, dto, photos, crest);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseIntPipe) id: number) {
    this.assertDirector(user);
    return this.directory.adminDelete(id);
  }

  private assertDirector(user: AuthenticatedUser) {
    if (user.role !== UserRole.DIRECTOR) throw new ForbiddenException('Solo Dirección puede editar el directorio de canchas.');
  }
}
