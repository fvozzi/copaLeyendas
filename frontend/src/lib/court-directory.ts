import type { CommunityCourt, CommunityCourtColor, CommunityCourtOrganizationType, CommunityCourtPlayerGroup, CommunityCourtType, CommunityFrontisFinish, CommunityPlayerGender, FrontonBackType, FrontonTambur, FrontonWallOrientation, TrinquetShareMaterial } from '../types';

export const pelotaCountries = [
  { code: 'ar', name: 'Argentina' },
  { code: 'bd', name: 'Bangladesh' },
  { code: 'be', name: 'Bélgica' },
  { code: 'bo', name: 'Bolivia' },
  { code: 'br', name: 'Brasil' },
  { code: 'ca', name: 'Canadá' },
  { code: 'cl', name: 'Chile' },
  { code: 'cn', name: 'China' },
  { code: 'cr', name: 'Costa Rica' },
  { code: 'cu', name: 'Cuba' },
  { code: 'ec', name: 'Ecuador' },
  { code: 'sv', name: 'El Salvador' },
  { code: 'es', name: 'España' },
  { code: 'eus', name: 'Euskadi' },
  { code: 'us', name: 'Estados Unidos' },
  { code: 'ph', name: 'Filipinas' },
  { code: 'fr', name: 'Francia' },
  { code: 'gt', name: 'Guatemala' },
  { code: 'gn', name: 'República de Guinea' },
  { code: 'ht', name: 'Haití' },
  { code: 'in', name: 'India' },
  { code: 'ir', name: 'Irán' },
  { code: 'it', name: 'Italia' },
  { code: 'mx', name: 'México' },
  { code: 'ni', name: 'Nicaragua' },
  { code: 'pa', name: 'Panamá' },
  { code: 'py', name: 'Paraguay' },
  { code: 'pe', name: 'Perú' },
  { code: 'pl', name: 'Polonia' },
  { code: 'pt', name: 'Portugal' },
  { code: 'pr', name: 'Puerto Rico' },
  { code: 'do', name: 'República Dominicana' },
  { code: 'tg', name: 'Togo' },
  { code: 'uy', name: 'Uruguay' },
  { code: 've', name: 'Venezuela' },
  { code: 'zm', name: 'Zambia' },
] as const;

export function pelotaCountryGeocodingCode(countryName: string) {
  const country = pelotaCountries.find((item) => item.name === countryName);
  if (!country) return undefined;
  return country.code === 'eus' ? 'es' : country.code;
}

export const communityGenderLabels: Record<CommunityPlayerGender, string> = {
  FEMALE: 'Mujeres', MALE: 'Varones', MIXED: 'Mixto', OTHER: 'Otro / sin especificar',
};

export const communityCourtTypeLabels: Record<CommunityCourtType, string> = { TRINQUET: 'Trinquete', FRONTON: 'Frontón' };

export const frontonsNetHomepage = 'https://www.frontons.net';

export function isFrontonsNetCourt(court: Pick<CommunityCourt, 'sourceName' | 'sourceUrl'>) {
  if (normalizeSource(court.sourceName).replace(/\s/g, '').includes('frontons.net')) return true;
  if (!court.sourceUrl) return false;
  try {
    const hostname = new URL(court.sourceUrl).hostname.toLocaleLowerCase('en').replace(/^www\./, '');
    return hostname === 'frontons.net' || hostname.endsWith('.frontons.net');
  } catch {
    return normalizeSource(court.sourceUrl).includes('frontons.net');
  }
}

export function frontonsNetRecordUrl(sourceUrl?: string | null) {
  if (!sourceUrl || !isFrontonsNetCourt({ sourceName: null, sourceUrl })) return null;
  try {
    const url = new URL(sourceUrl);
    return url.pathname === '/' && !url.search && !url.hash ? null : url.href;
  } catch {
    return null;
  }
}
export const communityCourtOrganizationLabels: Record<CommunityCourtOrganizationType, string> = {
  CLUB: 'Club', ASSOCIATION: 'Asociación', PRIVATE_ESTABLISHMENT: 'Establecimiento privado', EDUCATIONAL_INSTITUTION: 'Institución educativa',
  MUNICIPAL_PUBLIC: 'Municipio / espacio público', UNION_MUTUAL: 'Sindicato / mutual', NEIGHBORHOOD_CENTER: 'Sociedad de fomento / centro vecinal', OTHER: 'Otro',
};
export const communityCourtInstitutionNameLabels: Record<CommunityCourtOrganizationType, string> = {
  CLUB: 'Nombre del club', ASSOCIATION: 'Nombre de la asociación', PRIVATE_ESTABLISHMENT: 'Nombre del establecimiento privado', EDUCATIONAL_INSTITUTION: 'Nombre de la institución educativa',
  MUNICIPAL_PUBLIC: 'Nombre del municipio o espacio público', UNION_MUTUAL: 'Nombre del sindicato o mutual', NEIGHBORHOOD_CENTER: 'Nombre de la sociedad de fomento o centro vecinal', OTHER: 'Nombre de la institución',
};
export const frontisFinishLabels: Record<CommunityFrontisFinish, string> = {
  TRADITIONAL: 'Tradicional',
  HARD_STONE: 'Duro / piedra o mármol',
};
export const courtColorLabels: Record<CommunityCourtColor, string> = {
  WHITE: 'Blanca',
  BLUE: 'Azul',
  LIGHT_BLUE: 'Celeste',
  GREEN: 'Verde',
  YELLOW: 'Amarillo',
  GRAY: 'Gris',
  OTHER: 'Otro',
};
export const shareMaterialLabels: Record<TrinquetShareMaterial, string> = { WOOD: 'Madera', MASONRY: 'Material / mampostería', OTHER: 'Otro' };
export const frontonWallLabels: Record<FrontonWallOrientation, string> = {
  LEFT_LONG: 'Pared izquierda larga y derecha corta',
  RIGHT_LONG: 'Pared derecha larga e izquierda corta',
  LEFT_ONLY: 'Pared izquierda larga (sin derecha)',
  RIGHT_ONLY: 'Pared derecha larga (sin izquierda)',
};
export const frontonTamburLabels: Record<FrontonTambur, string> = { LEFT: 'Tambur izquierda', RIGHT: 'Tambur derecha', BOTH: 'Tambur izquierda y derecha', NONE: 'Sin tambur' };
export const frontonBackLabels: Record<FrontonBackType, string> = { REBOUND: 'Con rebote', FREE_LIFT: 'Levante libre', NO_REBOUND: 'Sin rebote' };

export function courtFeatureLabels(court: CommunityCourt) {
  const commonFeatures = [
    ...(court.needsReview ? ['Ficha pendiente de revisión'] : []),
    `Frontis: ${court.frontisFinish ? frontisFinishLabels[court.frontisFinish] : 'Sin informar'}`,
    `Color: ${court.courtColor ? courtColorLabels[court.courtColor] : 'Sin informar'}`,
    court.inaugurationDate ? `Inaugurada: ${formatCourtDate(court.inaugurationDate)}` : 'Fecha de inauguración sin informar',
    court.currentlyInUse ? 'Actualmente en uso' : 'Actualmente fuera de uso',
    court.hasSchool ? 'Con escuelita' : 'Sin escuelita',
  ];
  if (court.courtType === 'TRINQUET') return [
    ...commonFeatures,
    `Share: ${court.trinquetShareMaterial === 'OTHER' ? court.trinquetShareMaterialOther || 'Otro material' : court.trinquetShareMaterial ? shareMaterialLabels[court.trinquetShareMaterial] : 'Sin informar'}`,
  ];
  if (court.courtType === 'FRONTON') return [
    ...commonFeatures,
    court.frontonWallOrientation ? frontonWallLabels[court.frontonWallOrientation] : 'Orientación de paredes sin informar',
    court.frontonTambur ? frontonTamburLabels[court.frontonTambur] : 'Tambur sin informar',
    court.frontonHasCacerola ? 'Con cacerola' : 'Sin cacerola',
    court.frontonBackType === 'REBOUND' ? `Rebote: ${court.frontonReboundMaterial || 'material sin informar'}` : court.frontonBackType ? frontonBackLabels[court.frontonBackType] : 'Fondo sin informar',
  ];
  return [...commonFeatures, 'Tipo de cancha sin informar'];
}

function normalizeSource(value?: string | null) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}

function formatCourtDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('es-AR').format(new Date(year, month - 1, day));
}

export function ageRangeLabel(group: Pick<CommunityCourtPlayerGroup, 'minAge' | 'maxAge'>) {
  if (group.minAge === null && group.maxAge === null) return 'Todas las edades';
  if (group.minAge === null) return `Hasta ${group.maxAge} años`;
  if (group.maxAge === null) return `Desde ${group.minAge} años`;
  if (group.minAge === group.maxAge) return `${group.minAge} años`;
  return `${group.minAge} a ${group.maxAge} años`;
}
