import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const artifactToolPath = 'C:/Users/Facundo Vozzi/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';
const { SpreadsheetFile, Workbook } = await import(pathToFileURL(artifactToolPath));
const root = process.cwd();
const globalDir = path.resolve(root, 'outputs/frontons_net_resto_del_mundo_2026_12_09');
const typeDir = path.resolve(root, 'outputs/actualizacion_tipos_cordoba_fmp_2026_12_09');

await buildGlobalPackage();
await buildTypeUpdatePackage();

async function buildGlobalPackage() {
  const state = JSON.parse(await fs.readFile(path.join(globalDir, 'catalogo_parcial.json'), 'utf8'));
  if (state.errors?.length) throw new Error(`La extracción global contiene ${state.errors.length} errores.`);
  const rows = state.rows.map((row) => repairCountry(row));
  if (rows.length !== 4_736) throw new Error(`Se esperaban 4.736 registros globales y hay ${rows.length}.`);
  const missingCountry = rows.filter((row) => row.country === 'Sin informar');
  if (missingCountry.length) throw new Error(`Quedaron ${missingCountry.length} países sin normalizar: ${missingCountry.map((row) => row.sourceUrl).join(', ')}`);
  const invalidLocation = rows.filter((row) => !row.locality || !row.province || !Number.isFinite(row.latitude) || !Number.isFinite(row.longitude));
  if (invalidLocation.length) throw new Error(`Hay ${invalidLocation.length} registros sin ubicación importable.`);
  const invalidType = rows.filter((row) => !['FRONTON', 'TRINQUET'].includes(row.courtType));
  if (invalidType.length) throw new Error(`Hay ${invalidType.length} registros sin tipo FRONTON/TRINQUET.`);
  if (new Set(rows.map((row) => row.recordId)).size !== rows.length) throw new Error('Hay registro_id duplicados en el catálogo global.');
  const headers = ['registro_id', 'nombre_institucion', 'nombre_cancha', 'tipo_institucion', 'pais', 'provincia', 'localidad', 'direccion', 'latitud', 'longitud', 'tipo_cancha', 'largo_m', 'ancho_m', 'telefono', 'sitio_web', 'fuente_principal', 'fuente_url', 'cantidad_fotos', 'fotos_archivos', 'tipo_original', 'observaciones'];
  const matrix = rows.map((row) => [
    row.recordId, row.institutionName, row.courtName, row.organizationType, row.country, row.province, row.locality,
    row.address, row.latitude, row.longitude, row.courtType, '', '', '', '', row.sourceName, row.sourceUrl,
    row.photoFile ? 1 : 0, row.photoFile ?? '', row.originalType, row.observations,
  ]);
  const csv = stringifyCsv([headers, ...matrix]);
  const csvPath = path.join(globalDir, 'frontons_net_resto_del_mundo.csv');
  await fs.writeFile(csvPath, csv, 'utf8');
  const batchesDir = path.join(globalDir, 'lotes_importacion');
  await fs.mkdir(batchesDir, { recursive: true });
  const batches = [];
  for (let start = 0; start < matrix.length; start += 2_000) {
    const number = batches.length + 1;
    const fileName = `frontons_net_resto_del_mundo_lote_${String(number).padStart(2, '0')}.csv`;
    const batchRows = matrix.slice(start, start + 2_000);
    await fs.writeFile(path.join(batchesDir, fileName), stringifyCsv([headers, ...batchRows]), 'utf8');
    batches.push({ fileName, count: batchRows.length });
  }

  const photoHeaders = ['registro_id', 'nombre_cancha', 'archivo', 'tamano_bytes', 'foto_url_origen', 'ficha_fuente'];
  const photoRows = rows.filter((row) => row.photoFile).map((row) => [row.recordId, row.courtName, row.photoFile, row.photoBytes, row.photoUrl, row.sourceUrl]);
  const manifestPath = path.join(globalDir, 'manifest_fotos.csv');
  await fs.writeFile(manifestPath, stringifyCsv([photoHeaders, ...photoRows]), 'utf8');

  await createWorkbook(csv, path.join(globalDir, 'frontons_net_resto_del_mundo.xlsx'), 'Canchas', [18, 32, 32, 18, 18, 22, 24, 36, 14, 14, 14, 12, 12, 18, 24, 20, 46, 14, 28, 24, 48]);
  await createWorkbook(stringifyCsv([photoHeaders, ...photoRows]), path.join(globalDir, 'manifest_fotos.xlsx'), 'Fotos', [20, 34, 28, 16, 55, 55]);

  const countryCounts = Object.entries(groupCount(rows, (row) => row.country)).sort((a, b) => b[1] - a[1]);
  const typeCounts = groupCount(rows, (row) => row.courtType);
  const readme = [
    'Paquete Frontons.net — resto del mundo', '',
    `Registros: ${rows.length}`, `Con una imagen descargada: ${photoRows.length}`, `Sin imagen publicada por la fuente: ${rows.length - photoRows.length}`,
    `Frontones: ${typeCounts.FRONTON ?? 0}`, `Trinquetes: ${typeCounts.TRINQUET ?? 0}`,
    `Países normalizados: ${countryCounts.length}`, 'Fuente: https://www.frontons.net/mapa/', 'Fecha de consulta: 2026-12-09', '',
    'Importación:',
    '1. Importar, en orden, los tres CSV de la carpeta lotes_importacion (el panel admite hasta 2.000 registros por archivo).',
    '2. Revisar las coincidencias y confirmar únicamente los registros marcados como listos.',
    '3. Copiar manifest_fotos.csv y la carpeta fotos al servidor.',
    '4. Ejecutar primero el importador de fotos sin --apply y, si no hay errores, repetir con --apply.', '',
    'Criterios:',
    '- TRINQUET se asignó a las fichas rotuladas como trinquete.',
    '- FRONTON agrupa frontón de plaza libre y frontón de pared izquierda.',
    '- Las coordenadas provienen del mapa de Frontons.net.',
    '- “Sin informar” se usa cuando la fuente no distingue provincia o región.',
    '- Se descargó como máximo una imagen por cancha y se conserva la URL de atribución.', '',
    'Lotes de importación:', ...batches.map((batch) => `- ${batch.fileName}: ${batch.count}`), '',
    'Distribución por país:', ...countryCounts.map(([country, count]) => `- ${country}: ${count}`), '',
  ].join('\r\n');
  await fs.writeFile(path.join(globalDir, 'LEEME.txt'), readme, 'utf8');
}

async function buildTypeUpdatePackage() {
  await fs.mkdir(typeDir, { recursive: true });
  const cordoba = parseCsv(await fs.readFile(path.resolve(root, 'outputs/canchas_cordoba/canchas_nuevas_import.csv'), 'utf8'));
  const argentina = parseCsv(await fs.readFile(path.resolve(root, 'outputs/argentina_clubes_2026_12_07/base_consolidada_argentina.csv'), 'utf8'));
  const outputHeaders = ['registro_id', 'nombre_institucion', 'nombre_cancha', 'pais', 'provincia', 'localidad', 'direccion', 'latitud', 'longitud', 'tipo_institucion', 'tipo_cancha', 'fuente_principal', 'fuente_url'];
  const cordobaRows = tableObjects(cordoba).map((row) => outputHeaders.map((header) => header === 'tipo_cancha' ? 'TRINQUET' : (row[header] ?? '')));
  const fmpRows = tableObjects(argentina)
    .filter((row) => Object.values(row).some((value) => normalize(value).includes('federacion-metropolitana-de-pelota')))
    .map((row) => outputHeaders.map((header) => {
      if (header === 'registro_id') return `TIPO-FMP-${row.registro_id}`;
      if (header === 'tipo_cancha') return 'TRINQUET';
      return row[header] ?? '';
    }));
  const combined = [outputHeaders, ...cordobaRows, ...fmpRows];
  if (cordobaRows.length !== 41) throw new Error(`Se esperaban 41 canchas de Córdoba y hay ${cordobaRows.length}.`);
  if (fmpRows.length !== 60) throw new Error(`Se esperaban 60 registros consolidados de FMP y hay ${fmpRows.length}.`);
  const csv = stringifyCsv(combined);
  await fs.writeFile(path.join(typeDir, 'tipos_trinquete_cordoba_fmp.csv'), csv, 'utf8');
  await createWorkbook(csv, path.join(typeDir, 'tipos_trinquete_cordoba_fmp.xlsx'), 'Tipos', [20, 34, 28, 16, 20, 22, 34, 14, 14, 18, 14, 30, 46]);
  await fs.writeFile(path.join(typeDir, 'LEEME.txt'), [
    'Actualización masiva de tipos — Córdoba y FMP', '',
    `Córdoba: ${cordobaRows.length}`, `FMP: ${fmpRows.length}`, `Total: ${cordobaRows.length + fmpRows.length}`, 'Tipo objetivo: TRINQUET', '',
    'Uso seguro en el servidor:',
    '1. Copiar tipos_trinquete_cordoba_fmp.csv al servidor.',
    '2. Simular: npm run community-court-types:update:prod -- --file /ruta/tipos_trinquete_cordoba_fmp.csv',
    '3. Revisar updates, alreadyCorrect y unmatched.',
    '4. Aplicar: npm run community-court-types:update:prod -- --file /ruta/tipos_trinquete_cordoba_fmp.csv --apply', '',
    'El comando solo actualiza coincidencias de alta confianza. No crea canchas ni cambia ubicación, visibilidad o fotos.', '',
  ].join('\r\n'), 'utf8');
}

async function createWorkbook(csv, outputPath, sheetName, widths) {
  const workbook = await Workbook.fromCSV(csv, { sheetName });
  const sheet = workbook.worksheets.getItem(sheetName);
  const used = sheet.getUsedRange(true);
  const header = used.getRow(0);
  header.format.fill = '#0B3D36';
  header.format.font = { bold: true, color: '#FFFFFF' };
  header.format.wrapText = true;
  header.format.rowHeight = 34;
  used.format.verticalAlignment = 'top';
  used.format.wrapText = false;
  sheet.freezePanes.freezeRows(1);
  for (let index = 0; index < widths.length; index += 1) sheet.getRangeByIndexes(0, index, used.rowCount, 1).format.columnWidth = widths[index];
  const inspection = await workbook.inspect({ kind: 'region', sheetId: sheetName, range: `A1:${columnName(widths.length)}5`, maxChars: 4_000 });
  if (!inspection?.ndjson) throw new Error(`No se pudo validar ${outputPath}.`);
  const output = await SpreadsheetFile.exportXlsx(workbook);
  await output.save(outputPath);
}

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { cell += '"'; index += 1; } else quoted = !quoted;
    } else if (character === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell); if (row.some((value) => value.length)) rows.push(row); row = []; cell = '';
    } else cell += character;
  }
  if (cell || row.length) { row.push(cell); if (row.some((value) => value.length)) rows.push(row); }
  return rows;
}

function tableObjects(matrix) {
  const [headers, ...rows] = matrix;
  return rows.map((row) => Object.fromEntries(headers.map((header, index) => [header.trim(), row[index]?.trim() ?? ''])));
}

function stringifyCsv(matrix) {
  return `\uFEFF${matrix.map((row) => row.map((value) => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }).join(',')).join('\r\n')}\r\n`;
}

function groupCount(rows, key) {
  return rows.reduce((counts, row) => { const value = key(row); counts[value] = (counts[value] ?? 0) + 1; return counts; }, {});
}

function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function repairCountry(row) {
  if (row.country !== 'Sin informar') return row;
  const source = normalize(`${row.sourceUrl} ${row.originalLabel}`);
  if (source.includes('saint-pierre') || source.includes('san-pedro-y-miquelon')) return { ...row, country: 'San Pedro y Miquelón' };
  if (source.includes('togo')) return { ...row, country: 'Togo' };
  if (source.includes('mayotte')) return { ...row, country: 'Mayotte' };
  if (source.includes('macao')) return { ...row, country: 'Macao' };
  if (source.includes('argelia') || source.includes('algerie')) return { ...row, country: 'Argelia' };
  return row;
}

function columnName(count) {
  let value = count; let result = '';
  while (value > 0) { value -= 1; result = String.fromCharCode(65 + (value % 26)) + result; value = Math.floor(value / 26); }
  return result;
}
