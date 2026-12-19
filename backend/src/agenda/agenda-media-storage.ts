import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import sharp from 'sharp';

function mediaDir() {
  const configured = process.env.AGENDA_MEDIA_STORAGE_DIR?.trim();
  if (!configured) return resolve(process.cwd(), join('storage', 'agenda'));
  return isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
}

export async function storeAgendaImage(buffer: Buffer) {
  const storedName = `${randomUUID()}.jpg`;
  const normalized = await sharp(buffer).rotate().resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  await mkdir(mediaDir(), { recursive: true });
  await writeFile(join(mediaDir(), storedName), normalized, { flag: 'wx' });
  return storedName;
}

export function readAgendaImage(storedName: string) { return readFile(join(mediaDir(), storedName)); }
export function removeAgendaImage(storedName: string) { return unlink(join(mediaDir(), storedName)).catch(() => undefined); }
