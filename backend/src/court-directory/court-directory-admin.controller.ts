import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseIntPipe, Patch, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '../auth/user.entity';
import { UpdateCommunityCourtDto } from './court-directory.dto';
import { CourtDirectoryService } from './court-directory.service';

@Controller('court-directory')
@UseGuards(JwtAuthGuard)
export class CourtDirectoryAdminController {
  constructor(private readonly directory: CourtDirectoryService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    this.assertDirector(user);
    return this.directory.adminList();
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseIntPipe) id: number) {
    this.assertDirector(user);
    return this.directory.adminGet(id);
  }

  @Patch(':id')
  @UseInterceptors(FilesInterceptor('photos', 6, { storage: memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 6 } }))
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCommunityCourtDto, @UploadedFiles() photos: Express.Multer.File[] = []) {
    this.assertDirector(user);
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    if (photos.some((photo) => !allowedTypes.includes(photo.mimetype))) throw new BadRequestException('Las fotos deben ser JPG, PNG, WebP, HEIC o HEIF.');
    return this.directory.adminUpdate(id, dto, photos);
  }

  private assertDirector(user: AuthenticatedUser) {
    if (user.role !== UserRole.DIRECTOR) throw new ForbiddenException('Solo Dirección puede editar el directorio de canchas.');
  }
}
