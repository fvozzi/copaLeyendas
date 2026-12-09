import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const OUTPUT = path.resolve(ROOT, process.argv[2] ?? 'outputs/frontons_net_resto_del_mundo_2026_12_09');
const STATE_FILE = path.join(OUTPUT, 'catalogo_parcial.json');
const PHOTOS_DIR = path.join(OUTPUT, 'fotos');
const MAP_URL = 'https://www.frontons.net/mapa/';
const CONCURRENCY = Math.max(1, Math.min(40, Number(process.env.FRONTONS_CONCURRENCY ?? 32)));
const USER_AGENT = 'CopaLeyendasCourtDirectory/1.0 (+https://copaleyendas.com; public catalog import)';

const countryAliases = new Map([
  ['estados-unidos', 'Estados Unidos'], ['etats-unis', 'Estados Unidos'], ['united-states', 'Estados Unidos'], ['usa', 'Estados Unidos'],
  ['nueva-caledonia', 'Nueva Caledonia'], ['nouvelle-caledonie', 'Nueva Caledonia'], ['new-caledonia', 'Nueva Caledonia'],
  ['republica-dominicana', 'República Dominicana'], ['republique-dominicaine', 'República Dominicana'],
  ['san-pedro-y-miquelon', 'San Pedro y Miquelón'], ['saint-pierre-et-miquelon', 'San Pedro y Miquelón'],
  ['puerto-rico', 'Puerto Rico'], ['costa-rica', 'Costa Rica'], ['reino-unido', 'Reino Unido'], ['royaume-uni', 'Reino Unido'],
  ['emiratos-arabes-unidos', 'Emiratos Árabes Unidos'], ['emirats-arabes-unis', 'Emiratos Árabes Unidos'],
  ['francia', 'Francia'], ['france', 'Francia'], ['espana', 'España'], ['espagne', 'España'], ['spain', 'España'],
  ['argentina', 'Argentina'], ['argentine', 'Argentina'], ['mexico', 'México'], ['mexique', 'México'],
  ['canada', 'Canadá'], ['uruguay', 'Uruguay'], ['chile', 'Chile'], ['chili', 'Chile'], ['peru', 'Perú'], ['perou', 'Perú'],
  ['colombia', 'Colombia'], ['colombie', 'Colombia'], ['venezuela', 'Venezuela'], ['brasil', 'Brasil'], ['bresil', 'Brasil'],
  ['bolivia', 'Bolivia'], ['bolivie', 'Bolivia'], ['ecuador', 'Ecuador'], ['equateur', 'Ecuador'], ['paraguay', 'Paraguay'],
  ['cuba', 'Cuba'], ['guatemala', 'Guatemala'], ['honduras', 'Honduras'], ['nicaragua', 'Nicaragua'], ['panama', 'Panamá'],
  ['el-salvador', 'El Salvador'], ['belice', 'Belice'], ['belize', 'Belice'], ['haiti', 'Haití'],
  ['italia', 'Italia'], ['italie', 'Italia'], ['italy', 'Italia'], ['alemania', 'Alemania'], ['allemagne', 'Alemania'], ['germany', 'Alemania'],
  ['portugal', 'Portugal'], ['belgica', 'Bélgica'], ['belgique', 'Bélgica'], ['belgium', 'Bélgica'],
  ['suiza', 'Suiza'], ['suisse', 'Suiza'], ['switzerland', 'Suiza'], ['paises-bajos', 'Países Bajos'], ['pays-bas', 'Países Bajos'],
  ['irlanda', 'Irlanda'], ['irlande', 'Irlanda'], ['ireland', 'Irlanda'], ['australia', 'Australia'], ['nueva-zelanda', 'Nueva Zelanda'],
  ['japon', 'Japón'], ['japan', 'Japón'], ['china', 'China'], ['filipinas', 'Filipinas'], ['philippines', 'Filipinas'],
  ['marruecos', 'Marruecos'], ['maroc', 'Marruecos'], ['senegal', 'Senegal'], ['sudafrica', 'Sudáfrica'], ['afrique-du-sud', 'Sudáfrica'],
  ['togo', 'Togo'], ['mayotte', 'Mayotte'], ['macao', 'Macao'], ['argelia', 'Argelia'], ['algerie', 'Argelia'],
  ['reunion', 'Reunión'], ['guadalupe', 'Guadalupe'], ['guadeloupe', 'Guadalupe'], ['martinica', 'Martinica'], ['martinique', 'Martinica'],
  ['polinesia-francesa', 'Polinesia Francesa'], ['polynesie-francaise', 'Polinesia Francesa'], ['andorra', 'Andorra'],
]);

await fs.mkdir(PHOTOS_DIR, { recursive: true });

const argentinaCsv = path.resolve(ROOT, 'outputs/frontons_net_argentina_2026_12_08/frontons_net_argentina.csv');
const argentinaIds = new Set((await fs.readFile(argentinaCsv, 'utf8')).match(/FRONTONS-NET-(\d+)/g)?.map((value) => value.split('-').at(-1)) ?? []);
const state = await loadState();
const completed = new Map(state.rows.map((row) => [String(row.id), row]));

const mapHtml = await fetchText(MAP_URL);
const match = mapHtml.match(/maps_plot_frontons\((\{[\s\S]*?\})\);\s*\}\);/);
if (!match) throw new Error('No se encontró el catálogo del mapa en Frontons.net.');
const entries = Object.entries(JSON.parse(match[1]))
  .map(([id, value]) => ({ id, ...value }))
  .filter((entry) => !argentinaIds.has(String(entry.id)));

console.log(`Mapa: ${Object.keys(JSON.parse(match[1])).length} registros; Argentina excluida: ${argentinaIds.size}; a preparar: ${entries.length}.`);
console.log(`Reanudados: ${completed.size}; concurrencia: ${CONCURRENCY}.`);

let nextIndex = 0;
let processedThisRun = 0;
const errors = [...(state.errors ?? [])];

async function worker() {
  while (true) {
    const index = nextIndex++;
    if (index >= entries.length) return;
    const entry = entries[index];
    if (completed.has(String(entry.id))) continue;
    try {
      const row = await scrapeEntry(entry);
      completed.set(String(entry.id), row);
    } catch (error) {
      errors.push({ id: entry.id, url: absoluteUrl(entry.u), error: String(error?.message ?? error) });
    }
    processedThisRun += 1;
    if (processedThisRun % 50 === 0) {
      await saveState();
      console.log(`Procesados ${completed.size}/${entries.length}; errores acumulados: ${errors.length}.`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
await saveState();
console.log(`Finalizado: ${completed.size}/${entries.length}; errores: ${errors.length}.`);

async function scrapeEntry(entry) {
  const sourceUrl = absoluteUrl(entry.u);
  const guessedPhotoUrl = firstPhotoUrl(sourceUrl);
  const guessedPhotoBytes = await fetchBytes(guessedPhotoUrl).catch(() => null);
  const heading = cleanHtml(entry.n);
  const courtType = Number(entry.t) === 3 ? 'TRINQUET' : 'FRONTON';
  const originalType = Number(entry.t) === 1 ? 'Frontón de plaza libre' : Number(entry.t) === 2 ? 'Frontón de pared izquierda' : 'Trinquete';
  const country = inferCountry(entry.u, heading);
  const { locality, province } = parseLocation(heading, null, country);
  const photoUrl = guessedPhotoBytes ? guessedPhotoUrl : null;
  const address = stripCountry(heading, country) || null;
  let photoFile = null;
  let photoBytes = null;
  if (photoUrl) {
    photoFile = `frontons-net-${entry.id}-01.jpg`;
    const target = path.join(PHOTOS_DIR, photoFile);
    try {
      const bytes = guessedPhotoBytes;
      if (bytes.byteLength <= 8 * 1024 * 1024) {
        await fs.writeFile(target, bytes);
        photoBytes = bytes.byteLength;
      } else {
        photoFile = null;
      }
    } catch {
      photoFile = null;
    }
  }
  const displayName = `${courtType === 'TRINQUET' ? 'Trinquete' : 'Frontón'} de ${locality}${province !== 'Sin informar' && normalize(province) !== normalize(locality) ? ` (${province})` : ''}`;
  return {
    id: Number(entry.id), recordId: `FRONTONS-NET-${entry.id}`, institutionName: displayName, courtName: displayName,
    organizationType: 'OTHER', country, province, locality, address, latitude: Number(entry.L), longitude: Number(entry.l),
    courtType, originalType, sourceName: 'Frontons.net', sourceUrl, photoFile, photoBytes, photoUrl,
    originalLabel: cleanHtml(entry.n), observations: 'Nombre descriptivo inferido porque la fuente no informa la institución.',
  };
}

function firstPhotoUrl(sourceUrl) {
  const parsed = new URL(sourceUrl);
  const file = parsed.pathname.replace(/^\//, '').replace(/\.html$/i, '').replaceAll('/', '-');
  return `https://static.frontons.net/data/photos/large/${file}_0.jpg`;
}

function parseLocation(heading, address, country) {
  const withoutCountry = stripCountry(heading, country).replace(/^\s*\d{4,6}\s+/, '').trim().replace(/\s*,\s*$/, '');
  const headingParts = withoutCountry.split(',').map(cleanLocationPart).filter(Boolean);
  let locality = headingParts[0] ?? '';
  locality = locality.replace(/^.*\b\d{4,6}\s+/, '').trim();
  let province = headingParts.length > 1 ? headingParts.at(-1) : '';
  const addressParts = stripCountry(address ?? '', country).split(',').map(cleanLocationPart).filter(Boolean);
  if (!province && addressParts.length >= 2) province = addressParts.at(-1);
  if (!locality && addressParts.length >= 2) locality = addressParts.at(-2).replace(/^.*?\b\d{4,6}\s+/, '');
  locality = locality.replace(/^\d{4,6}\s+/, '').trim();
  if (locality.length < 2) locality = 'Ubicación según coordenadas';
  if (!province || normalize(province) === normalize(country)) province = 'Sin informar';
  return { locality: locality.slice(0, 120), province: province.slice(0, 120) };
}

function cleanLocationPart(value) {
  return decodeHtml(String(value ?? '')).replace(/\b(?:Province|Provincia|Département|Departamento|Estado)\s+(?:de|del|d['’])?\s*/gi, '').replace(/\s+/g, ' ').trim();
}

function inferCountry(url, text) {
  const slug = normalize(url.replace(/\.html.*$/i, '').replace(/-\d+$/, ''));
  const aliases = [...countryAliases.entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [alias, country] of aliases) if (slug.endsWith(alias) || slug.includes(`-${alias}-`)) return country;
  const normalizedText = normalize(text);
  for (const [alias, country] of aliases) if (normalizedText.endsWith(alias) || normalizedText.includes(` ${alias} `)) return country;
  return 'Sin informar';
}

function stripCountry(value, country) {
  let result = decodeHtml(String(value ?? ''));
  const aliases = [...countryAliases.entries()].filter(([, normalized]) => normalized === country).map(([alias]) => alias.replaceAll('-', '[\\s-]+'));
  for (const alias of aliases) result = result.replace(new RegExp(`(?:,|\\s)\\s*${alias}\\s*$`, 'i'), '');
  return result.trim();
}

function cleanHtml(value) {
  return decodeHtml(String(value ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function decodeHtml(value) {
  return String(value ?? '')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&bull;/gi, '·').replace(/&rsaquo;/gi, '›')
    .replace(/&#(\d+);/g, (_, number) => String.fromCodePoint(Number(number)))
    .replace(/&#x([0-9a-f]+);/gi, (_, number) => String.fromCodePoint(Number.parseInt(number, 16)));
}

function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function absoluteUrl(value) { return new URL(value, 'https://www.frontons.net').toString(); }

async function fetchText(url) {
  const response = await fetchWithRetry(url);
  return response.text();
}

async function fetchBytes(url) {
  const response = await fetchWithRetry(url);
  return Buffer.from(await response.arrayBuffer());
}

async function fetchWithRetry(url) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: '*/*' }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) {
        const error = new Error(`${response.status} ${response.statusText}`);
        if (response.status >= 400 && response.status < 500 && response.status !== 429) throw Object.assign(error, { permanent: true });
        throw error;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (error?.permanent) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (2 ** (attempt - 1))));
    }
  }
  throw lastError;
}

async function loadState() {
  try { return JSON.parse(await fs.readFile(STATE_FILE, 'utf8')); }
  catch { return { rows: [], errors: [] }; }
}

async function saveState() {
  const rows = [...completed.values()].sort((a, b) => a.id - b.id);
  await fs.writeFile(STATE_FILE, `${JSON.stringify({ generatedAt: new Date().toISOString(), source: MAP_URL, rows, errors }, null, 2)}\n`, 'utf8');
}
