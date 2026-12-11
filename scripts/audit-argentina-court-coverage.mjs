import fs from 'node:fs';
import path from 'node:path';

const [catalogPath, fppbaPath, fcppPath, overpassOrOutputDir, explicitOutputDir] = process.argv.slice(2);
const overpassPath = explicitOutputDir ? overpassOrOutputDir : null;
const outputDir = explicitOutputDir ?? overpassOrOutputDir;

if (!catalogPath || !fppbaPath || !fcppPath || !outputDir) {
  console.error('Uso: node scripts/audit-argentina-court-coverage.mjs CATALOGO_JSON FPPBA_JSON FCPP_HTML [OVERPASS_JSON] DIRECTORIO_SALIDA');
  process.exit(1);
}

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'));
const stripHtml = (value) => value
  .replace(/<!--.*?-->/g, '')
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#x27;/g, "'")
  .trim();
const normalize = (value) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/\b(club|atletico|social|deportivo|asociacion|centro|sociedad|biblioteca|mutual)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();
const normalizeLocation = (value) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();
const csvCell = (value) => {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const writeCsv = (filePath, headers, rows) => {
  const content = [headers, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
  fs.writeFileSync(filePath, `\uFEFF${content}\r\n`, 'utf8');
};
const distanceMeters = (leftLat, leftLon, rightLat, rightLon) => {
  const radians = (degrees) => degrees * Math.PI / 180;
  const earthRadius = 6371000;
  const deltaLat = radians(rightLat - leftLat);
  const deltaLon = radians(rightLon - leftLon);
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(radians(leftLat)) * Math.cos(radians(rightLat)) * Math.sin(deltaLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(a));
};

const provinceAliases = new Map([
  ['bs as', 'Buenos Aires'],
  ['buenos aires', 'Buenos Aires'],
  ['provincia de buenos aires', 'Buenos Aires'],
  ['cordoba', 'Córdoba'],
  ['caba', 'CABA'],
  ['capital federal', 'CABA'],
  ['ciudad autonoma de bs as', 'CABA'],
  ['ciudad autonoma de buenos aires', 'CABA'],
  ['capital', 'CABA'],
  ['entre rios', 'Entre Ríos'],
  ['rio negro', 'Río Negro'],
  ['neuquen', 'Neuquén'],
  ['tucuman', 'Tucumán'],
  ['chubut', 'Chubut'],
  ['santa fe', 'Santa Fe'],
  ['la pampa', 'La Pampa'],
  ['san luis', 'San Luis'],
]);
const canonicalProvince = (value) => {
  const raw = String(value ?? '').trim();
  const normalized = normalizeLocation(raw);
  if (normalized.includes('buenos aires')) return 'Buenos Aires';
  if (normalized.startsWith('rio negro')) return 'Río Negro';
  return provinceAliases.get(normalized) ?? (raw || 'Sin informar');
};

const catalog = readJson(catalogPath);
const argentinaCourts = (catalog.items ?? []).filter((court) => court.country === 'Argentina');
const fppbaClubs = readJson(fppbaPath).data ?? [];
const fcppHtml = fs.readFileSync(fcppPath, 'utf8');

const fcppClubs = [];
const fcppRegex = /fcpp-club-name[^>]*>([\s\S]*?)<\/div><div class="[^"]*fcpp-club-city[^>]*>([\s\S]*?)<\/div>/g;
let match;
while ((match = fcppRegex.exec(fcppHtml))) {
  fcppClubs.push({ name: stripHtml(match[1]), locality: stripHtml(match[2]) });
}
const fcppSectionStart = fcppHtml.indexOf('id="clubes"');
const fcppSectionEnd = fcppHtml.indexOf('id="calendario"', fcppSectionStart);
const fcppSection = fcppHtml.slice(fcppSectionStart, fcppSectionEnd > fcppSectionStart ? fcppSectionEnd : undefined);
const fcppNameRegex = /fcpp-club-name[^>]*>([\s\S]*?)<\/div>/g;
const fcppNames = [];
while ((match = fcppNameRegex.exec(fcppSection))) {
  const name = stripHtml(match[1]);
  if (name && !fcppNames.some((candidate) => normalizeLocation(candidate) === normalizeLocation(name))) fcppNames.push(name);
}
const fcppLocalityByName = new Map(
  fcppClubs
    .filter((club) => fcppNames.some((name) => normalizeLocation(name) === normalizeLocation(club.name)))
    .map((club) => [normalizeLocation(club.name), club.locality]),
);
fcppClubs.splice(0, fcppClubs.length, ...fcppNames.map((name) => ({
  name,
  locality: fcppLocalityByName.get(normalizeLocation(name)) ?? '',
})));

const meaningfulTokens = (value) => new Set(normalize(value).split(' ').filter((token) => token.length >= 4));
const tokenOverlap = (left, right) => {
  const leftTokens = meaningfulTokens(left);
  const rightTokens = meaningfulTokens(right);
  if (!leftTokens.size || !rightTokens.size) return 0;
  let shared = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) shared += 1;
  return shared / Math.max(leftTokens.size, rightTokens.size);
};

function findCandidates(club) {
  const sourceNames = [club.name, club.alias].filter(Boolean);
  const locality = normalizeLocation(club.locality);
  return argentinaCourts
    .map((court) => {
      const courtNames = [court.name, court.institutionName].filter(Boolean);
      const exactName = sourceNames.some((sourceName) => courtNames.some((courtName) => normalize(sourceName) === normalize(courtName)));
      const overlap = Math.max(...sourceNames.flatMap((sourceName) => courtNames.map((courtName) => tokenOverlap(sourceName, courtName))));
      const sameLocality = Boolean(locality) && normalizeLocation(court.locality) === locality;
      const score = exactName ? 100 : (sameLocality ? 35 : 0) + Math.round(overlap * 60);
      return { court, exactName, sameLocality, overlap, score };
    })
    .filter((candidate) => candidate.exactName || candidate.score >= 65 || (candidate.sameLocality && candidate.overlap > 0))
    .sort((left, right) => right.score - left.score);
}

const sourceRows = [
  ...fppbaClubs.map((club) => ({
    source: 'Federación de Pelota de la Provincia de Buenos Aires',
    sourceUrl: 'https://www.pelotabuenosaires.com.ar/clubes/',
    sourceId: club.id,
    name: club.name,
    alias: club.alias,
    locality: club.locality,
    province: club.province,
  })),
  ...fcppClubs.map((club, index) => ({
    source: 'Federación Cordobesa de Pelota Paleta',
    sourceUrl: 'https://www.fcpp.com.ar/',
    sourceId: index + 1,
    name: club.name,
    alias: '',
    locality: club.locality,
    province: 'Córdoba',
  })),
];

const auditRows = sourceRows.map((club) => {
  const candidates = findCandidates(club);
  const best = candidates[0];
  const status = !best
    ? 'NO_DETECTADO_EN_CATALOGO'
    : best.exactName
      ? 'PRESENTE_NOMBRE_EXACTO'
      : 'POSIBLE_COINCIDENCIA_REVISAR';
  return {
    ...club,
    status,
    candidateCount: candidates.length,
    currentIds: candidates.map(({ court }) => court.id).join('|'),
    currentNames: candidates.map(({ court }) => court.institutionName || court.name).join(' | '),
    currentLocalities: candidates.map(({ court }) => court.locality).join(' | '),
    bestScore: best?.score ?? '',
  };
});

fs.mkdirSync(outputDir, { recursive: true });

writeCsv(
  path.join(outputDir, 'cobertura_actual_argentina.csv'),
  ['id', 'institucion', 'cancha', 'provincia_original', 'provincia_normalizada', 'localidad', 'direccion', 'tipo_cancha', 'latitud', 'longitud', 'fuente', 'fuente_url', 'tiene_fotos'],
  argentinaCourts.map((court) => [
    court.id,
    court.institutionName,
    court.name,
    court.province,
    canonicalProvince(court.province),
    court.locality,
    court.address,
    court.courtType,
    court.latitude,
    court.longitude,
    court.sourceName,
    court.sourceUrl,
    court.hasPhotos ? 'SI' : 'NO',
  ]),
);

writeCsv(
  path.join(outputDir, 'cruce_padrones_federativos.csv'),
  ['fuente', 'fuente_url', 'id_fuente', 'institucion_fuente', 'alias_fuente', 'provincia_fuente', 'localidad_fuente', 'estado_cruce', 'cantidad_coincidencias', 'ids_directorio', 'instituciones_directorio', 'localidades_directorio', 'puntaje_mejor_coincidencia'],
  auditRows.map((row) => [
    row.source,
    row.sourceUrl,
    row.sourceId,
    row.name,
    row.alias,
    row.province,
    row.locality,
    row.status,
    row.candidateCount,
    row.currentIds,
    row.currentNames,
    row.currentLocalities,
    row.bestScore,
  ]),
);

const provinceCounts = new Map();
for (const court of argentinaCourts) {
  const province = canonicalProvince(court.province);
  provinceCounts.set(province, (provinceCounts.get(province) ?? 0) + 1);
}

writeCsv(
  path.join(outputDir, 'cobertura_por_provincia.csv'),
  ['provincia_normalizada', 'cantidad_fichas'],
  [...provinceCounts.entries()].sort((left, right) => right[1] - left[1]),
);

const officialRepresentatives = new Map([
  ['Buenos Aires', 'Federación de Pelota de la Provincia de Buenos Aires'],
  ['CABA', 'Federación Metropolitana de Pelota'],
  ['Catamarca', 'Club Pelota Catamarca'],
  ['Chaco', 'Federación Chaqueña de Pelota'],
  ['Chubut', 'Provincia reconocida no afiliada por CAP'],
  ['Córdoba', 'Federación Cordobesa de Pelota'],
  ['Corrientes', 'Provincia reconocida no afiliada por CAP'],
  ['Entre Ríos', 'Federación Entrerriana de Pelota'],
  ['Formosa', 'Asociación Española Socorros Mutuos Formosa'],
  ['Jujuy', 'Sociedad Española Cultural y Recreativa de San Pedro de Jujuy'],
  ['La Pampa', 'Federación Pampeana de Pelota'],
  ['Mendoza', 'Federación Mendocina de Pelota'],
  ['Misiones', 'Unión Cultural y Deportiva Eldorado'],
  ['Neuquén', 'Asociación Neuquina de Pelota a Paleta'],
  ['Río Negro', 'Federación de Pelota de la Provincia de Río Negro'],
  ['Salta', 'Federación Salteña de Pelota'],
  ['San Juan', 'Federación Sanjuanina de Pelota'],
  ['San Luis', 'Federación de Pelota de la Provincia de San Luis'],
  ['Santa Cruz', 'Provincia reconocida no afiliada por CAP'],
  ['Santa Fe', 'Federación de Pelota de la Provincia de Santa Fe'],
  ['Tucumán', 'Club Frontón Tucumán'],
]);
const argentinaProvinces = [
  'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy',
  'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz',
  'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
];
writeCsv(
  path.join(outputDir, 'prioridades_barrido_argentina.csv'),
  ['prioridad', 'provincia', 'fichas_actuales', 'referente_cap', 'consulta_base_google', 'objetivo'],
  argentinaProvinces
    .map((province) => {
      const count = provinceCounts.get(province) ?? 0;
      const priority = count === 0 ? 'P0_SIN_COBERTURA' : count <= 5 ? 'P1_MUY_BAJA' : count <= 20 ? 'P2_BAJA' : 'P3_AMPLIAR_LOCALIDADES';
      return [
        priority,
        province,
        count,
        officialRepresentatives.get(province) ?? '',
        `("pelota paleta" OR trinquete OR frontón OR "cancha de paleta") ${province} Argentina`,
        count === 0 ? 'Encontrar y validar las primeras canchas' : 'Barrido por localidad y detección de múltiples canchas por institución',
      ];
    })
    .sort((left, right) => left[0].localeCompare(right[0]) || left[2] - right[2]),
);

const canonicalProvinces = new Set(argentinaProvinces);
writeCsv(
  path.join(outputDir, 'ubicaciones_a_corregir.csv'),
  ['id', 'institucion', 'cancha', 'pais', 'provincia_original', 'provincia_sugerida', 'localidad', 'motivo'],
  argentinaCourts
    .filter((court) => {
      const canonical = canonicalProvince(court.province);
      return !canonicalProvinces.has(canonical) || canonical !== String(court.province ?? '').trim();
    })
    .map((court) => {
      const canonical = canonicalProvince(court.province);
      const outsideArgentina = canonical === 'Soriano';
      return [
        court.id,
        court.institutionName,
        court.name,
        court.country,
        court.province,
        outsideArgentina ? 'Revisar país: probablemente Uruguay' : canonical,
        court.locality,
        outsideArgentina ? 'Provincia extranjera bajo país Argentina' : 'Nombre de provincia no canónico',
      ];
    }),
);

let osmSummary = null;
if (overpassPath && fs.existsSync(overpassPath)) {
  const osmElements = readJson(overpassPath).elements ?? [];
  const osmRows = osmElements.map((element) => {
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    const tags = element.tags ?? {};
    const nearest = argentinaCourts
      .filter((court) => Number.isFinite(court.latitude) && Number.isFinite(court.longitude))
      .map((court) => ({ court, distance: distanceMeters(latitude, longitude, court.latitude, court.longitude) }))
      .sort((left, right) => left.distance - right.distance)[0];
    const probableTennis = ['tennis', 'tennis_wall_training'].includes(tags.sport);
    const status = probableTennis
      ? 'DESCARTAR_PROBABLE_TENIS'
      : nearest?.distance <= 40
        ? 'PROBABLEMENTE_PRESENTE'
        : nearest?.distance <= 150
          ? 'REVISAR_POSIBLE_PRESENTE'
          : 'CANDIDATO_NO_DETECTADO';
    return {
      status,
      osmType: element.type,
      osmId: element.id,
      name: tags.name ?? '',
      sport: tags.sport ?? '',
      locality: tags['addr:city'] ?? tags['addr:place'] ?? '',
      province: tags['addr:province'] ?? tags['addr:state'] ?? '',
      address: [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' '),
      latitude,
      longitude,
      osmUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
      nearestId: nearest?.court.id ?? '',
      nearestInstitution: nearest?.court.institutionName ?? '',
      nearestCourt: nearest?.court.name ?? '',
      nearestDistance: nearest ? Math.round(nearest.distance) : '',
    };
  });
  writeCsv(
    path.join(outputDir, 'candidatos_openstreetmap.csv'),
    ['estado', 'tipo_osm', 'id_osm', 'nombre', 'etiqueta_deporte', 'provincia_osm', 'localidad_osm', 'direccion_osm', 'latitud', 'longitud', 'fuente_url', 'id_directorio_mas_cercano', 'institucion_mas_cercana', 'cancha_mas_cercana', 'distancia_m'],
    osmRows.map((row) => [
      row.status,
      row.osmType,
      row.osmId,
      row.name,
      row.sport,
      row.province,
      row.locality,
      row.address,
      row.latitude,
      row.longitude,
      row.osmUrl,
      row.nearestId,
      row.nearestInstitution,
      row.nearestCourt,
      row.nearestDistance,
    ]),
  );
  osmSummary = Object.fromEntries(
    [...new Set(osmRows.map((row) => row.status))]
      .map((status) => [status, osmRows.filter((row) => row.status === status).length]),
  );
}

const sourceSummary = new Map();
for (const row of auditRows) {
  if (!sourceSummary.has(row.source)) sourceSummary.set(row.source, { total: 0, exact: 0, review: 0, missing: 0 });
  const summary = sourceSummary.get(row.source);
  summary.total += 1;
  if (row.status === 'PRESENTE_NOMBRE_EXACTO') summary.exact += 1;
  else if (row.status === 'POSIBLE_COINCIDENCIA_REVISAR') summary.review += 1;
  else summary.missing += 1;
}

const missingProvinces = argentinaProvinces.filter((province) => !provinceCounts.has(province));
const p0CandidatesPath = path.join(outputDir, 'candidatos_web_prioridad_p0.csv');
const p0CandidateCount = fs.existsSync(p0CandidatesPath)
  ? Math.max(0, fs.readFileSync(p0CandidatesPath, 'utf8').split(/\r?\n/).filter(Boolean).length - 1)
  : 0;

const markdown = [
  '# Auditoría de cobertura argentina',
  '',
  `Fecha del corte: 2026-12-10`,
  `Fichas argentinas en el catálogo público: **${argentinaCourts.length}**.`,
  `Instituciones federativas contrastadas: **${auditRows.length}**.`,
  '',
  '## Cruce por fuente',
  '',
  '| Fuente | Padrón | Exactas | Revisar | No detectadas |',
  '|---|---:|---:|---:|---:|',
  ...[...sourceSummary.entries()].map(([source, summary]) => `| ${source} | ${summary.total} | ${summary.exact} | ${summary.review} | ${summary.missing} |`),
  '',
  ...(osmSummary ? [
    '## Descubrimiento geográfico',
    '',
    `OpenStreetMap aportó **${Object.values(osmSummary).reduce((total, count) => total + count, 0)}** elementos para revisar: **${osmSummary.CANDIDATO_NO_DETECTADO ?? 0}** alejados de fichas actuales, **${osmSummary.PROBABLEMENTE_PRESENTE ?? 0}** probablemente presentes y **${osmSummary.DESCARTAR_PROBABLE_TENIS ?? 0}** probables paredes de tenis.`,
    p0CandidateCount ? `El primer barrido web de provincias sin cobertura dejó **${p0CandidateCount}** candidatos o pistas documentadas.` : '',
    '',
  ] : []),
  '## Hallazgos',
  '',
  '- Los padrones bonaerense y cordobés sirven como control de cobertura, pero no representan todas las canchas físicas: una institución puede tener más de una.',
  '- Las coincidencias aproximadas no deben importarse ni eliminarse automáticamente; requieren validar dirección, coordenadas y tipo de cancha.',
  `- Provincias sin ninguna ficha luego de normalizar nombres: ${missingProvinces.length ? missingProvinces.join(', ') : 'ninguna'}.`,
  '- Hay valores provinciales no canónicos y posibles errores país/provincia; deben corregirse antes de usar los conteos como indicador de cobertura.',
  '',
  '## Próximo barrido recomendado',
  '',
  '1. Buscar por localidad, no sólo por provincia: `pelota paleta`, `trinquete`, `frontón`, `cancha de paleta` y variantes sin tilde.',
  '2. Registrar cada hallazgo como candidato con URL, dirección, coordenadas, evidencia y fecha de consulta.',
  '3. Comparar contra el catálogo por distancia + institución + dirección; no deduplicar únicamente por nombre.',
  '4. Confirmar si el resultado es una cancha física distinta dentro de un mismo club antes de importar.',
  '5. Recién entonces generar el CSV de importación con país, provincia, localidad, tipo y coordenadas.',
  '',
].join('\n');
fs.writeFileSync(path.join(outputDir, 'RESUMEN.md'), markdown, 'utf8');

console.log(JSON.stringify({
  argentinaCourts: argentinaCourts.length,
  fppbaClubs: fppbaClubs.length,
  fcppClubs: fcppClubs.length,
  auditedInstitutions: auditRows.length,
  sourceSummary: Object.fromEntries(sourceSummary),
  missingProvinces,
  openStreetMap: osmSummary,
}, null, 2));
