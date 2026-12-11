import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CommunityCourt, CommunityCourtOrganizationType, CommunityCourtType } from './community-court.entity';

const IMPORT_SAVE_CHUNK_SIZE = 250;

export type CommunityCourtImportAction = 'READY' | 'LOCATION_REQUIRED' | 'EXISTING' | 'REVIEW' | 'INVALID';

export interface CommunityCourtImportCandidate {
  recordId: string;
  institutionName: string;
  courtName: string;
  organizationType: CommunityCourtOrganizationType;
  country: string;
  province: string;
  locality: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  locationConfirmed: boolean;
  currentlyInUse: boolean;
  requestedReview: boolean;
  courtType: CommunityCourtType | null;
  lengthMeters: number | null;
  widthMeters: number | null;
  contactPhone: string | null;
  contactUrl: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  errors: string[];
}

export interface CommunityCourtImportPreviewRow {
  recordId: string;
  institutionName: string;
  courtName: string;
  country: string;
  province: string;
  locality: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  locationConfirmed: boolean;
  requestedReview: boolean;
  sourceName: string | null;
  action: CommunityCourtImportAction;
  confidence: 'HIGH' | 'MEDIUM' | 'NONE';
  reasons: string[];
  existing: null | {
    id: number;
    name: string;
    institutionName: string;
    province: string;
    locality: string;
    active: boolean;
    photoCount: number;
  };
}

@Injectable()
export class CourtDirectoryImportService {
  constructor(@InjectRepository(CommunityCourt) private readonly courts: Repository<CommunityCourt>) {}

  async preview(file?: Express.Multer.File, coordinateOverridesValue?: string) {
    const candidates = parseCommunityCourtImportFile(file);
    applyCoordinateOverrides(candidates, parseCoordinateOverrides(coordinateOverridesValue));
    const existingCourts = await this.courts.find();
    const rows = previewCandidates(candidates, existingCourts);
    return {
      fileName: file!.originalname,
      counts: {
        total: rows.length,
        ready: rows.filter((row) => row.action === 'READY').length,
        locationRequired: rows.filter((row) => row.action === 'LOCATION_REQUIRED').length,
        existing: rows.filter((row) => row.action === 'EXISTING').length,
        review: rows.filter((row) => row.action === 'REVIEW').length,
        invalid: rows.filter((row) => row.action === 'INVALID').length,
      },
      rows,
    };
  }

  async confirm(file: Express.Multer.File | undefined, selectedRecordIdsValue: string | undefined, coordinateOverridesValue?: string, reviewRecordIdsValue?: string) {
    const selectedRecordIds = parseSelectedRecordIds(selectedRecordIdsValue);
    const reviewRecordIds = parseSelectedRecordIds(reviewRecordIdsValue);
    const requestedRecordIds = [...new Set([...selectedRecordIds, ...reviewRecordIds])];
    if (!requestedRecordIds.length) throw new BadRequestException('Seleccioná al menos un registro para importar.');
    const candidates = parseCommunityCourtImportFile(file);
    applyCoordinateOverrides(candidates, parseCoordinateOverrides(coordinateOverridesValue));
    const selected = new Set(selectedRecordIds);
    const review = new Set(reviewRecordIds);
    const unknown = requestedRecordIds.filter((id) => !candidates.some((candidate) => candidate.recordId === id));
    if (unknown.length) throw new BadRequestException(`El archivo ya no contiene ${unknown.slice(0, 5).join(', ')}.`);

    const existingCourts = await this.courts.find();
    const previewRows = previewCandidates(candidates, existingCourts);
    const reviewImportableIds = new Set(previewRows.filter((row) => (
      review.has(row.recordId)
      && (row.action === 'READY' || row.action === 'REVIEW')
      && row.latitude !== null
      && row.longitude !== null
    )).map((row) => row.recordId));
    const normalImportableIds = new Set(previewRows.filter((row) => row.action === 'READY' && selected.has(row.recordId) && !reviewImportableIds.has(row.recordId)).map((row) => row.recordId));
    const importableIds = new Set([...normalImportableIds, ...reviewImportableIds]);
    const entities = candidates.filter((candidate) => importableIds.has(candidate.recordId)).map((candidate) => this.courts.create({
      name: (candidate.courtName || candidate.institutionName).slice(0, 140),
      organizationType: candidate.organizationType,
      institutionName: candidate.institutionName.slice(0, 160),
      country: candidate.country.slice(0, 80),
      province: candidate.province.slice(0, 120),
      locality: candidate.locality.slice(0, 120),
      address: candidate.address,
      latitude: candidate.latitude!,
      longitude: candidate.longitude!,
      locationConfirmed: candidate.locationConfirmed,
      sourceName: candidate.sourceName,
      sourceUrl: candidate.sourceUrl,
      courtType: candidate.courtType,
      trinquetShareMaterial: null,
      trinquetShareMaterialOther: null,
      frontonWallOrientation: null,
      frontonTambur: null,
      frontonHasCacerola: null,
      frontonBackType: null,
      frontonReboundMaterial: null,
      frontisFinish: null,
      courtColor: null,
      history: null,
      inaugurationDate: null,
      contactName: null,
      contactPhone: candidate.contactPhone,
      contactEmail: null,
      contactUrl: candidate.contactUrl,
      contactInstagram: null,
      crestStoredName: null,
      crestOriginalName: null,
      crestMimeType: null,
      hasSchool: false,
      hasCourtKeeper: false,
      currentlyInUse: candidate.currentlyInUse,
      needsReview: reviewImportableIds.has(candidate.recordId),
      lengthMeters: candidate.lengthMeters,
      widthMeters: candidate.widthMeters,
      active: reviewImportableIds.has(candidate.recordId) || candidate.locationConfirmed,
      playerGroups: [],
      photos: [],
    }));
    const saved = entities.length ? await this.courts.save(entities, { chunk: IMPORT_SAVE_CHUNK_SIZE }) : [];
    const published = saved.filter((court) => court.active).length;
    const hidden = saved.length - published;
    const needsReview = saved.filter((court) => court.needsReview).length;
    return {
      created: saved.length,
      published,
      hidden,
      needsReview,
      skipped: requestedRecordIds.length - saved.length,
      createdIds: saved.map((court) => court.id),
      message: saved.length
        ? `${saved.length} ficha${saved.length === 1 ? '' : 's'} creada${saved.length === 1 ? '' : 's'}: ${published} publicada${published === 1 ? '' : 's'}, ${hidden} oculta${hidden === 1 ? '' : 's'} y ${needsReview} marcada${needsReview === 1 ? '' : 's'} para revisar.`
        : 'No se creó ninguna ficha porque las coincidencias cambiaron o requieren revisión.',
    };
  }
}

export function parseCommunityCourtImportCsv(text: string): CommunityCourtImportCandidate[] {
  const matrix = parseCsvMatrix(text.replace(/^\uFEFF/, ''));
  if (matrix.length < 2) throw new BadRequestException('El CSV no contiene registros para importar.');
  const headers = matrix[0].map((header) => header.trim().toLocaleLowerCase('es'));
  const required = ['registro_id', 'nombre_institucion', 'pais', 'provincia', 'localidad'];
  const missing = required.filter((header) => !headers.includes(header));
  if (missing.length) throw new BadRequestException(`Faltan columnas obligatorias: ${missing.join(', ')}.`);
  const value = (row: string[], name: string) => row[headers.indexOf(name)]?.trim() ?? '';
  const seen = new Set<string>();
  const candidates = matrix.slice(1).filter((row) => row.some((cell) => cell.trim())).map((row) => {
    const recordId = value(row, 'registro_id').slice(0, 80);
    const institutionName = value(row, 'nombre_institucion').slice(0, 160);
    const courtName = value(row, 'nombre_cancha').slice(0, 140);
    const country = value(row, 'pais').slice(0, 80);
    const province = value(row, 'provincia').slice(0, 120);
    const locality = value(row, 'localidad').slice(0, 120);
    const latitude = optionalNumber(value(row, 'latitud'), -90, 90);
    const longitude = optionalNumber(value(row, 'longitud'), -180, 180);
    const errors: string[] = [];
    if (!recordId) errors.push('Falta registro_id.');
    else if (seen.has(recordId)) errors.push('registro_id duplicado dentro del archivo.');
    if (recordId) seen.add(recordId);
    if (institutionName.length < 2) errors.push('Falta nombre_institucion.');
    if (country.length < 2) errors.push('Falta país.');
    if (province.length < 2) errors.push('Falta provincia.');
    if (!locality) errors.push('Falta localidad.');
    if (Boolean(value(row, 'latitud')) !== Boolean(value(row, 'longitud'))) errors.push('Latitud y longitud deben informarse juntas.');
    if (value(row, 'latitud') && latitude === null) errors.push('Latitud inválida.');
    if (value(row, 'longitud') && longitude === null) errors.push('Longitud inválida.');
    return {
      recordId,
      institutionName,
      courtName,
      organizationType: parseOrganizationType(value(row, 'tipo_institucion')),
      country,
      province,
      locality,
      address: optionalText(value(row, 'direccion'), 220),
      latitude,
      longitude,
      locationConfirmed: latitude !== null && longitude !== null ? parseOptionalBoolean(value(row, 'ubicacion_confirmada'), true) : false,
      currentlyInUse: parseOptionalBoolean(value(row, 'actualmente_en_uso') || value(row, 'en_actividad'), false),
      requestedReview: parseOptionalBoolean(value(row, 'requiere_revision'), false),
      courtType: parseCourtType(value(row, 'tipo_cancha')),
      lengthMeters: optionalNumber(value(row, 'largo_m'), 1, 200),
      widthMeters: optionalNumber(value(row, 'ancho_m'), 1, 200),
      contactPhone: optionalText(value(row, 'telefono'), 40),
      contactUrl: optionalUrl(value(row, 'sitio_web')),
      sourceName: optionalText(value(row, 'fuente_principal'), 160),
      sourceUrl: optionalUrl(value(row, 'fuente_url')),
      errors,
    };
  });
  if (candidates.length > 2_000) throw new BadRequestException('El CSV supera el máximo de 2.000 registros por importación.');
  return candidates;
}

export function previewCandidate(candidate: CommunityCourtImportCandidate, existingCourts: CommunityCourt[]): CommunityCourtImportPreviewRow;
export function previewCandidate(candidate: CommunityCourtImportCandidate, existingCourts: CommunityCourt[]) {
  if (candidate.errors.length) return previewRow(candidate, 'INVALID', 'NONE', candidate.errors, null);
  const comparisons = existingCourts.map((court) => compareCandidate(candidate, court)).sort((left, right) => right.score - left.score || right.nameSimilarity - left.nameSimilarity);
  const best = comparisons[0];
  if (!best || best.score < 65) {
    if (candidate.latitude === null || candidate.longitude === null) {
      return previewRow(candidate, 'LOCATION_REQUIRED', 'NONE', [candidate.address ? 'Falta ubicar la dirección antes de importar.' : 'Falta ubicar la localidad antes de importar.'], null);
    }
    return previewRow(candidate, 'READY', 'NONE', ['Sin coincidencia suficientemente fuerte.'], null);
  }
  const confirmed = (best.exactName && best.sameLocality && best.sameProvince)
    || (best.exactAddress && best.sameProvince && best.nameSimilarity >= 0.8)
    || (best.distanceMeters !== null && best.distanceMeters <= 150 && best.sameLocality && best.nameSimilarity >= 0.45)
    || best.score >= 105;
  return previewRow(candidate, confirmed ? 'EXISTING' : 'REVIEW', confirmed ? 'HIGH' : 'MEDIUM', best.reasons, best.court);
}

export function previewCandidates(candidates: CommunityCourtImportCandidate[], existingCourts: CommunityCourt[]) {
  const index = buildComparisonIndex(existingCourts);
  return candidates.map((candidate) => previewCandidate(candidate, comparisonPool(candidate, index)));
}

type ComparisonIndex = {
  country: Map<string, CommunityCourt[]>;
  province: Map<string, CommunityCourt[]>;
  locality: Map<string, CommunityCourt[]>;
  name: Map<string, CommunityCourt[]>;
  address: Map<string, CommunityCourt[]>;
  grid: Map<string, CommunityCourt[]>;
};

const COMPARISON_GRID_DEGREES = 0.05;

function buildComparisonIndex(courts: CommunityCourt[]): ComparisonIndex {
  const index: ComparisonIndex = {
    country: new Map(), province: new Map(), locality: new Map(), name: new Map(), address: new Map(), grid: new Map(),
  };
  for (const court of courts) {
    const country = normalizeText(court.country);
    addIndex(index.country, country, court);
    const province = normalizeProvince(court.province);
    if (province && province !== 'sin informar') addIndex(index.province, `${country}|${province}`, court);
    const locality = normalizeLocation(court.locality);
    if (locality) addIndex(index.locality, `${country}|${locality}`, court);
    for (const name of [court.name, court.institutionName]) {
      const normalized = normalizeName(name);
      if (normalized) addIndex(index.name, `${country}|${normalized}`, court);
    }
    const address = normalizeAddress(court.address);
    if (address) addIndex(index.address, `${country}|${address}`, court);
    const cell = coordinateCell(court.latitude, court.longitude);
    if (cell) addIndex(index.grid, `${country}|${cell.latitude}|${cell.longitude}`, court);
  }
  return index;
}

function comparisonPool(candidate: CommunityCourtImportCandidate, index: ComparisonIndex) {
  const country = normalizeText(candidate.country);
  const matches = new Map<number, CommunityCourt>();
  const add = (courts?: CommunityCourt[]) => courts?.forEach((court) => matches.set(court.id, court));
  const province = normalizeProvince(candidate.province);
  if (province && province !== 'sin informar') add(index.province.get(`${country}|${province}`));
  const locality = normalizeLocation(candidate.locality);
  if (locality) add(index.locality.get(`${country}|${locality}`));
  for (const name of [candidate.institutionName, candidate.courtName]) {
    const normalized = normalizeName(name);
    if (normalized) add(index.name.get(`${country}|${normalized}`));
  }
  const address = normalizeAddress(candidate.address);
  if (address) add(index.address.get(`${country}|${address}`));
  const cell = coordinateCell(candidate.latitude, candidate.longitude);
  if (cell) {
    for (let latitudeOffset = -1; latitudeOffset <= 1; latitudeOffset += 1) {
      for (let longitudeOffset = -1; longitudeOffset <= 1; longitudeOffset += 1) {
        add(index.grid.get(`${country}|${cell.latitude + latitudeOffset}|${cell.longitude + longitudeOffset}`));
      }
    }
  }
  const sameCountry = index.country.get(country) ?? [];
  if (!matches.size && sameCountry.length <= 250) add(sameCountry);
  return [...matches.values()];
}

function addIndex(index: Map<string, CommunityCourt[]>, key: string, court: CommunityCourt) {
  const values = index.get(key);
  if (values) values.push(court);
  else index.set(key, [court]);
}

function coordinateCell(latitude: number | string | null, longitude: number | string | null) {
  const parsedLatitude = Number(latitude);
  const parsedLongitude = Number(longitude);
  if (!Number.isFinite(parsedLatitude) || !Number.isFinite(parsedLongitude)) return null;
  return {
    latitude: Math.floor(parsedLatitude / COMPARISON_GRID_DEGREES),
    longitude: Math.floor(parsedLongitude / COMPARISON_GRID_DEGREES),
  };
}

function parseCommunityCourtImportFile(file?: Express.Multer.File) {
  if (!file) throw new BadRequestException('Seleccioná un archivo CSV.');
  if (!/\.csv$/i.test(file.originalname)) throw new BadRequestException('El archivo debe tener extensión .csv.');
  return parseCommunityCourtImportCsv(file.buffer.toString('utf8'));
}

function parseSelectedRecordIds(value?: string) {
  try {
    const parsed: unknown = JSON.parse(value ?? '[]');
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string') || parsed.length > 2_000) throw new Error();
    return [...new Set(parsed.map((item) => item.trim()).filter(Boolean))];
  } catch {
    throw new BadRequestException('La selección de registros no es válida.');
  }
}

function parseCoordinateOverrides(value?: string) {
  if (!value) return new Map<string, { latitude: number; longitude: number; locationConfirmed: boolean }>();
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length > 2_000) throw new Error();
    const result = new Map<string, { latitude: number; longitude: number; locationConfirmed: boolean }>();
    for (const [recordId, coordinates] of Object.entries(parsed)) {
      if (!coordinates || typeof coordinates !== 'object' || Array.isArray(coordinates)) throw new Error();
      const latitude = Number((coordinates as Record<string, unknown>).latitude);
      const longitude = Number((coordinates as Record<string, unknown>).longitude);
      const locationConfirmed = (coordinates as Record<string, unknown>).locationConfirmed === true;
      if (!recordId.trim() || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new Error();
      result.set(recordId.trim(), { latitude, longitude, locationConfirmed });
    }
    return result;
  } catch {
    throw new BadRequestException('Las coordenadas propuestas no son válidas.');
  }
}

function applyCoordinateOverrides(candidates: CommunityCourtImportCandidate[], overrides: Map<string, { latitude: number; longitude: number; locationConfirmed: boolean }>) {
  for (const candidate of candidates) {
    const coordinates = overrides.get(candidate.recordId);
    if (!coordinates) continue;
    candidate.latitude = coordinates.latitude;
    candidate.longitude = coordinates.longitude;
    candidate.locationConfirmed = coordinates.locationConfirmed;
    candidate.errors = candidate.errors.filter((error) => !/Latitud|Longitud/i.test(error));
  }
}

function parseCsvMatrix(text: string) {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = countOutsideQuotes(firstLine, ';') > countOutsideQuotes(firstLine, ',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { cell += '"'; index += 1; }
      else quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      row.push(cell); cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += character;
  }
  if (quoted) throw new BadRequestException('El CSV contiene una celda entrecomillada sin cerrar.');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function countOutsideQuotes(value: string, character: string) {
  let quoted = false;
  let count = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '"') quoted = !quoted;
    else if (value[index] === character && !quoted) count += 1;
  }
  return count;
}

function compareCandidate(candidate: CommunityCourtImportCandidate, court: CommunityCourt) {
  const candidateNames = [candidate.institutionName, candidate.courtName].filter(Boolean);
  const courtNames = [court.institutionName, court.name].filter(Boolean);
  let nameSimilarity = 0;
  let exactName = false;
  for (const candidateName of candidateNames) for (const courtName of courtNames) {
    const left = normalizeName(candidateName);
    const right = normalizeName(courtName);
    if (left && left === right && left.length >= 4) exactName = true;
    nameSimilarity = Math.max(nameSimilarity, tokenSimilarity(left, right));
    if (Math.min(left.length, right.length) >= 6 && (left.includes(right) || right.includes(left))) nameSimilarity = Math.max(nameSimilarity, 0.88);
  }
  if (normalizeText(candidate.country) !== normalizeText(court.country)) return { court, score: 0, nameSimilarity, exactName, sameProvince: false, sameLocality: false, exactAddress: false, distanceMeters: null, reasons: [] };
  const sameProvince = normalizeProvince(candidate.province) === normalizeProvince(court.province);
  const sameLocality = normalizeLocation(candidate.locality) === normalizeLocation(court.locality);
  const candidateAddress = normalizeAddress(candidate.address);
  const courtAddress = normalizeAddress(court.address);
  const exactAddress = Boolean(candidateAddress && courtAddress && candidateAddress === courtAddress);
  const similarAddress = Boolean(candidateAddress && courtAddress && Math.min(candidateAddress.length, courtAddress.length) >= 6 && (candidateAddress.includes(courtAddress) || courtAddress.includes(candidateAddress)));
  const distanceMeters = coordinateDistance(candidate, court);
  let score = 0;
  const reasons: string[] = [];
  if (sameProvince) { score += 10; reasons.push('Misma provincia.'); }
  if (sameLocality) { score += 25; reasons.push('Misma localidad.'); }
  if (exactName) { score += 55; reasons.push('Nombre exacto normalizado.'); }
  else if (nameSimilarity >= 0.8) { score += 45; reasons.push('Nombre muy similar.'); }
  else if (nameSimilarity >= 0.6) { score += 35; reasons.push('Nombre similar.'); }
  else if (nameSimilarity >= 0.45) { score += 25; reasons.push('Nombre parcialmente similar.'); }
  if (exactAddress) { score += 45; reasons.push('Dirección exacta normalizada.'); }
  else if (similarAddress) { score += 25; reasons.push('Dirección similar.'); }
  if (distanceMeters !== null && distanceMeters <= 150) { score += 60; reasons.push('Coordenadas a 150 m o menos.'); }
  else if (distanceMeters !== null && distanceMeters <= 500) { score += 35; reasons.push('Coordenadas a 500 m o menos.'); }
  return { court, score, nameSimilarity, exactName, sameProvince, sameLocality, exactAddress, distanceMeters, reasons };
}

function previewRow(candidate: CommunityCourtImportCandidate, action: CommunityCourtImportAction, confidence: CommunityCourtImportPreviewRow['confidence'], reasons: string[], existing: CommunityCourt | null): CommunityCourtImportPreviewRow {
  return {
    recordId: candidate.recordId,
    institutionName: candidate.institutionName,
    courtName: candidate.courtName,
    country: candidate.country,
    province: candidate.province,
    locality: candidate.locality,
    address: candidate.address,
    latitude: candidate.latitude,
    longitude: candidate.longitude,
    locationConfirmed: candidate.locationConfirmed,
    requestedReview: candidate.requestedReview,
    sourceName: candidate.sourceName,
    action,
    confidence,
    reasons,
    existing: existing ? { id: existing.id, name: existing.name, institutionName: existing.institutionName, province: existing.province, locality: existing.locality, active: existing.active, photoCount: existing.photos?.length ?? 0 } : null,
  };
}

function normalizeText(value?: string | null) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function normalizeName(value?: string | null) {
  return normalizeText(value).replace(/\b(club|centro|asociacion|asoc|atletico|social|deportivo|de|del|la|el|y)\b/g, ' ').trim().replace(/\s+/g, ' ');
}

function normalizeProvince(value?: string | null) {
  const normalized = normalizeText(value);
  if (['bs as', 'buenos aires', 'provincia de buenos aires'].includes(normalized)) return 'buenos aires';
  if (['caba', 'capital federal', 'ciudad autonoma de buenos aires'].includes(normalized)) return 'caba';
  return normalized;
}

function normalizeLocation(value?: string | null) {
  const normalized = normalizeText(value);
  if (['caba', 'capital federal', 'ciudad autonoma de buenos aires'].includes(normalized)) return 'caba';
  return normalized;
}

function normalizeAddress(value?: string | null) {
  return normalizeText(value).replace(/\b(avenida|av|calle|numero|nro)\b/g, ' ').trim().replace(/\s+/g, ' ');
}

function tokenSimilarity(left: string, right: string) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  const leftTokens = new Set(left.split(' ').filter((token) => token.length > 2));
  const rightTokens = new Set(right.split(' ').filter((token) => token.length > 2));
  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size;
  return union ? intersection / union : 0;
}

function coordinateDistance(candidate: CommunityCourtImportCandidate, court: CommunityCourt) {
  const coordinates = [candidate.latitude, candidate.longitude, court.latitude, court.longitude];
  if (!coordinates.every((coordinate) => coordinate !== null && Number.isFinite(Number(coordinate)))) return null;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitude1 = radians(Number(candidate.latitude));
  const latitude2 = radians(Number(court.latitude));
  const latitudeDelta = latitude2 - latitude1;
  const longitudeDelta = radians(Number(court.longitude) - Number(candidate.longitude));
  const haversine = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function parseOrganizationType(value: string) {
  return Object.values(CommunityCourtOrganizationType).includes(value as CommunityCourtOrganizationType) ? value as CommunityCourtOrganizationType : CommunityCourtOrganizationType.OTHER;
}

function parseCourtType(value: string) {
  return Object.values(CommunityCourtType).includes(value as CommunityCourtType) ? value as CommunityCourtType : null;
}

function optionalNumber(value: string, minimum: number, maximum: number) {
  if (!value) return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum ? parsed : null;
}

function optionalText(value: string, maxLength: number) {
  const result = value.trim().slice(0, maxLength);
  return result || null;
}

function optionalUrl(value: string) {
  const entered = value.trim().slice(0, 300);
  if (!entered) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(entered) ? entered : `https://${entered}`);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch { return null; }
}

function parseOptionalBoolean(value: string, fallback: boolean) {
  const normalized = normalizeText(value);
  if (!normalized) return fallback;
  if (['true', '1', 'si', 'yes', 'activo', 'activa', 'en uso'].includes(normalized)) return true;
  if (['false', '0', 'no', 'inactivo', 'inactiva', 'fuera de uso'].includes(normalized)) return false;
  return fallback;
}
