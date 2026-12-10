import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import sharp from 'sharp';

const DEFAULT_DIR = join('storage', 'community-courts');

export function resolveCommunityCourtPhotoDir() {
  const configured = process.env.COMMUNITY_COURT_PHOTO_STORAGE_DIR?.trim();
  if (!configured) return resolve(process.cwd(), DEFAULT_DIR);
  return isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
}

export async function storeCommunityCourtPhoto(buffer: Buffer) {
  const storedName = `${randomUUID()}.jpg`;
  const normalized = await sharp(buffer)
    .rotate()
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
  const directory = resolveCommunityCourtPhotoDir();
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, storedName), normalized, { flag: 'wx' });
  return storedName;
}

export async function storeCommunityCourtCrest(buffer: Buffer) {
  const storedName = `${randomUUID()}.webp`;
  const normalized = await sharp(buffer)
    .rotate()
    .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 90, alphaQuality: 100, smartSubsample: true })
    .toBuffer();
  const directory = resolveCommunityCourtPhotoDir();
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, storedName), normalized, { flag: 'wx' });
  return storedName;
}

export function readCommunityCourtPhoto(storedName: string) {
  return readFile(join(resolveCommunityCourtPhotoDir(), storedName));
}

export async function readFrontonsNetCommunityCourtPhoto(storedName: string) {
  const directory = resolveCommunityCourtPhotoDir();
  const watermarkedPath = join(directory, `${storedName}.frontons-net.jpg`);
  try { return await readFile(watermarkedPath); }
  catch { /* La versión derivada se genera una sola vez. */ }
  const watermarked = await watermarkFrontonsNetPhoto(await readFile(join(directory, storedName)));
  await writeFile(watermarkedPath, watermarked, { flag: 'wx' }).catch(() => undefined);
  return watermarked;
}

export async function watermarkFrontonsNetPhoto(buffer: Buffer) {
  const metadata = await sharp(buffer).metadata();
  const imageWidth = metadata.width ?? 1200;
  const imageHeight = metadata.height ?? 800;
  const markWidth = Math.min(imageWidth, Math.max(80, Math.min(460, Math.round(imageWidth * 0.32))));
  const markHeight = Math.min(imageHeight, Math.max(24, Math.round(markWidth * 0.22)));
  const fontSize = Math.max(10, Math.round(markHeight * 0.4));
  const watermark = await sharp({
    create: { width: markWidth, height: markHeight, channels: 4, background: { r: 8, g: 25, b: 23, alpha: 0.8 } },
  }).composite([{
    input: { text: { text: '<span foreground="white"><b>Frontons.net</b></span>', font: `Arial ${fontSize}`, rgba: true } },
    gravity: 'center',
  }]).png().toBuffer();
  return sharp(buffer)
    .composite([{ input: watermark, gravity: 'southeast' }])
    .jpeg({ quality: 86 })
    .toBuffer();
}

export async function removeCommunityCourtPhoto(storedName: string) {
  const directory = resolveCommunityCourtPhotoDir();
  await Promise.all([
    unlink(join(directory, storedName)).catch(() => undefined),
    unlink(join(directory, `${storedName}.frontons-net.jpg`)).catch(() => undefined),
  ]);
}
