import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DirectorGuard } from '../auth/director.guard';
import { CategoriesService } from './categories.service';
class CategoryDto { @IsString() @MinLength(2) @MaxLength(120) name: string; @IsOptional() @IsBoolean() active?: boolean; @IsOptional() @IsInt() sortOrder?: number; @ValidateIf((_, value) => value !== undefined) @IsInt() @Min(1) @Max(240) matchDurationMinutes?: number; }
class UpdateCategoryDto { @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string; @IsOptional() @IsBoolean() active?: boolean; @IsOptional() @IsInt() sortOrder?: number; @ValidateIf((_, value) => value !== undefined) @IsInt() @Min(1) @Max(240) matchDurationMinutes?: number; }
@Controller('categories') @UseGuards(JwtAuthGuard, DirectorGuard)
export class CategoriesController { constructor(private readonly service: CategoriesService) {} @Get() list() { return this.service.list(); } @Post() create(@Body() dto: CategoryDto) { return this.service.create(dto); } @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCategoryDto) { return this.service.update(id, dto); } @Delete(':id') remove(@Param('id', ParseIntPipe) id: number) { return this.service.remove(id); } }
