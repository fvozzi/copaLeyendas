import 'dotenv/config';
import 'reflect-metadata';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname, resolve, sep } from 'node:path';
import { CommunityCourtPhoto } from '../court-directory/community-court-photo.entity';
import { removeCommunityCourtPhoto, storeCommunityCourtPhoto } from '../court-directory/community-court-photo-storage';
import { CommunityCourt } from '../court-directory/community-court.entity';
import dataSource from './data-source';

const MAX_PHOTOS_PER_COURT = 6;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

type ManifestRow = {
  registro_id: string;
  nombre_cancha: string;
  archivo: string;
  tamano_bytes: string;
  foto_url_origen: string;
  ficha_fuente: string;
};

type PlannedPhoto = {
  court: CommunityCourt;
  row: ManifestRow;
  filePath: string;
  sortOrder: number;
};

type CliOptions = {
  manifestPath: string;
  photosDir: string;
  apply: boolean;
  continueOnError: boolean;
};

export function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (quoted) {
      if (character === '"' && content[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error('El manifiesto CSV tiene una comilla sin cerrar.');
  row.push(field.replace(/\r$/, ''));
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

export function parseManifest(content: string): ManifestRow[] {
  const [rawHeaders, ...records] = parseCsv(content.replace(/^\uFEFF/, ''));
  if (!rawHeaders) throw new Error('El manifiesto esta vacio.');
  const headers = rawHeaders.map((header) => header.trim());
  const required = ['registro_id', 'nombre_cancha', 'archivo', 'tamano_bytes', 'foto_url_origen', 'ficha_fuente'];
  const missingHeaders = required.filter((header) => !headers.includes(header));
  if (missingHeaders.length) throw new Error(`Faltan columnas en el manifiesto: ${missingHeaders.join(', ')}.`);

  return records.map((record, index) => {
    const values = Object.fromEntries(headers.map((header, column) => [header, record[column]?.trim() ?? ''])) as ManifestRow;
    for (const header of required) {
      if (!values[header as keyof ManifestRow]) throw new Error(`Fila ${index + 2}: falta ${header}.`);
    }
    return values;
  });
}

export function parsePhotoImportArguments(argv: string[]): CliOptions {
  let manifestPath = '';
  let photosDir = '';
  let apply = false;
  let continueOnError = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--manifest') manifestPath = argv[++index] ?? '';
    else if (argument === '--photos-dir') photosDir = argv[++index] ?? '';
    else if (argument === '--apply') apply = true;
    else if (argument === '--continue-on-error') continueOnError = true;
    else throw new Error(`Argumento desconocido: ${argument}`);
  }
  if (!manifestPath || !photosDir) {
    throw new Error('Uso: node dist/database/import-community-court-photos.js --manifest RUTA --photos-dir RUTA [--apply] [--continue-on-error]');
  }
  return { manifestPath: resolve(manifestPath), photosDir: resolve(photosDir), apply, continueOnError };
}

function normalizeSourceUrl(value: string) {
  return value.trim().replace(/\/$/, '');
}

async function buildPlan(rows: ManifestRow[], courts: CommunityCourt[], photosDir: string) {
  const courtsBySource = new Map<string, CommunityCourt[]>();
  for (const court of courts) {
    const courtSourceKeys = new Set<string>();
    for (const sourceUrl of [court.sourceUrl, ...(court.sourceAliases ?? [])]) {
      if (!sourceUrl) continue;
      const key = normalizeSourceUrl(sourceUrl);
      if (courtSourceKeys.has(key)) continue;
      courtSourceKeys.add(key);
      courtsBySource.set(key, [...(courtsBySource.get(key) ?? []), court]);
    }
  }

  const planned: PlannedPhoto[] = [];
  const duplicates: ManifestRow[] = [];
  const unmatched: ManifestRow[] = [];
  const errors: string[] = [];
  const manifestKeys = new Set<string>();
  const plannedPerCourt = new Map<number, number>();
  const resolvedPhotosDir = resolve(photosDir);

  for (const [index, row] of rows.entries()) {
    if (basename(row.archivo) !== row.archivo || !['.jpg', '.jpeg'].includes(extname(row.archivo).toLowerCase())) {
      errors.push(`Fila ${index + 2}: nombre de archivo inseguro o no JPG: ${row.archivo}`);
      continue;
    }
    const filePath = resolve(resolvedPhotosDir, row.archivo);
    if (!filePath.startsWith(`${resolvedPhotosDir}${sep}`)) {
      errors.push(`Fila ${index + 2}: el archivo sale de la carpeta de fotos: ${row.archivo}`);
      continue;
    }
    const manifestKey = `${normalizeSourceUrl(row.ficha_fuente)}|${row.archivo}`;
    if (manifestKeys.has(manifestKey)) {
      errors.push(`Fila ${index + 2}: entrada repetida en el manifiesto: ${row.archivo}`);
      continue;
    }
    manifestKeys.add(manifestKey);

    const matches = courtsBySource.get(normalizeSourceUrl(row.ficha_fuente)) ?? [];
    if (matches.length === 0) {
      unmatched.push(row);
      continue;
    }
    if (matches.length > 1) {
      errors.push(`Fila ${index + 2}: mas de una cancha usa la fuente ${row.ficha_fuente}`);
      continue;
    }
    const court = matches[0];
    if ((court.photos ?? []).some((photo) => photo.originalName === row.archivo)) {
      duplicates.push(row);
      continue;
    }

    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) throw new Error('no es un archivo');
      if (fileStat.size > MAX_PHOTO_BYTES) throw new Error(`supera ${MAX_PHOTO_BYTES} bytes`);
      const declaredSize = Number(row.tamano_bytes);
      if (Number.isFinite(declaredSize) && declaredSize !== fileStat.size) {
        errors.push(`Fila ${index + 2}: ${row.archivo} pesa ${fileStat.size}, pero el manifiesto indica ${declaredSize}.`);
        continue;
      }
    } catch (error) {
      errors.push(`Fila ${index + 2}: no se puede leer ${filePath} (${error instanceof Error ? error.message : String(error)}).`);
      continue;
    }

    const alreadyPlanned = plannedPerCourt.get(court.id) ?? 0;
    const existingPhotos = court.photos ?? [];
    if (existingPhotos.length + alreadyPlanned >= MAX_PHOTOS_PER_COURT) {
      errors.push(`La cancha ${court.id} (${court.name}) superaria el limite de ${MAX_PHOTOS_PER_COURT} fotos.`);
      continue;
    }
    const nextSortOrder = Math.max(-1, ...existingPhotos.map((photo) => photo.sortOrder)) + 1;
    const sortOrder = nextSortOrder + alreadyPlanned;
    plannedPerCourt.set(court.id, alreadyPlanned + 1);
    planned.push({ court, row, filePath, sortOrder });
  }

  return { planned, duplicates, unmatched, errors };
}

async function run() {
  const options = parsePhotoImportArguments(process.argv.slice(2));
  const manifest = parseManifest(await readFile(options.manifestPath, 'utf8'));
  await dataSource.initialize();
  try {
    const courts = await dataSource.getRepository(CommunityCourt).find({ relations: { photos: true } });
    const plan = await buildPlan(manifest, courts, options.photosDir);
    const summary = {
      mode: options.apply ? 'apply' : 'dry-run',
      manifestRows: manifest.length,
      photosToImport: plan.planned.length,
      alreadyImported: plan.duplicates.length,
      unmatchedRows: plan.unmatched.length,
      validationErrors: plan.errors.length,
      matchedCourts: new Set(plan.planned.map((item) => item.court.id)).size,
    };
    console.log(JSON.stringify(summary, null, 2));
    if (plan.unmatched.length) {
      const unmatchedSources = [...new Set(plan.unmatched.map((row) => row.ficha_fuente))];
      console.log(`Fuentes sin cancha importada (${unmatchedSources.length}):`);
      for (const source of unmatchedSources) console.log(`- ${source}`);
    }
    if (plan.errors.length) {
      console.error('Errores de validacion:');
      for (const error of plan.errors) console.error(`- ${error}`);
      if (!options.continueOnError) throw new Error('No se importo ninguna foto porque el manifiesto tiene errores. Repeti con --continue-on-error para omitir solo esas filas.');
      console.error(`Se omitiran ${plan.errors.length} filas con errores y continuara la reconciliacion.`);
    }
    if (!options.apply) {
      console.log('Simulacion terminada. Repeti el comando con --apply para guardar las fotos.');
      return;
    }

    const photoRepository = dataSource.getRepository(CommunityCourtPhoto);
    let imported = 0;
    let failed = 0;
    for (const item of plan.planned) {
      let storedName: string | null = null;
      try {
        storedName = await storeCommunityCourtPhoto(await readFile(item.filePath));
        await photoRepository.save(photoRepository.create({
          courtId: item.court.id,
          storedName,
          originalName: item.row.archivo.slice(0, 220),
          mimeType: 'image/jpeg',
          sortOrder: item.sortOrder,
        }));
        imported += 1;
      } catch (error) {
        if (storedName) await removeCommunityCourtPhoto(storedName);
        if (!options.continueOnError) throw error;
        failed += 1;
        console.error(`No se pudo importar ${item.row.archivo} para la cancha ${item.court.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    console.log(`Reconciliacion terminada: ${imported} fotos guardadas, ${plan.duplicates.length} ya existentes, ${plan.unmatched.length} sin cancha y ${plan.errors.length + failed} omitidas por error.`);
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  run().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
