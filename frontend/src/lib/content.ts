import type {
  AccessGrantStatus,
  ContentSection,
  HeardAboutSource,
  RegistrationStatus,
  ShirtModel,
  ShirtSize,
} from '../types';

export const sectionMeta: Record<
  ContentSection,
  {
    label: string;
    intro: string;
  }
> = {
  leyendas: {
    label: 'Leyendas',
    intro: 'Jugadoras, referentes y nombres que hicieron historia en la Pelota a Paleta.',
  },
  canchas: {
    label: 'Mapa de Canchas',
    intro: 'Mapa comunitario de canchas de Pelota a Paleta en Sudamérica.',
  },
  torneos: {
    label: 'Torneos',
    intro: 'Ediciones de Copa Leyendas',
  },
  historias: {
    label: 'Historias',
    intro: 'Crónicas, archivo y relatos del recorrido cultural de la paleta.',
  },
};

export const publicSectionKeys: ContentSection[] = ['torneos', 'historias'];

export const registrationStatusLabels: Record<RegistrationStatus, string> = {
  RECEIVED: 'Recibida',
  UNDER_REVIEW: 'En revision',
  CONFIRMED: 'Confirmada',
  WAITLIST: 'Lista de espera',
  REJECTED: 'Rechazada',
};

export const accessGrantStatusLabels: Record<AccessGrantStatus, string> = {
  ACTIVE: 'Activo',
  USED: 'Usado',
  REVOKED: 'Revocado',
};

export const heardAboutLabels: Record<HeardAboutSource, string> = {
  INSTAGRAM: 'Instagram',
  FRIEND: 'Amigo/a',
  CLUB: 'Por medio del Club',
  OTHER: 'Otro',
};

export const shirtSizeLabels: ShirtSize[] = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL', 'XXXXXL'];
export const shirtModelLabels: ShirtModel[] = ['Guastavino Color 1', 'Guastavino Color 2', 'Dabber Color 3', 'Dabber Color 4'];

export const tournamentHighlights = [
  '26, 27 y 28 de febrero de 2027 · fecha tentativa',
  'Preinscripción para equipos del interior desde enero',
  'Tres jornadas de competencia y encuentro',
  'Más novedades y confirmaciones próximamente',
];

export const tournamentStory = {
  title: 'Copa Leyendas de Paleta',
  subtitle:
    'Un torneo federal que cruza memoria, competencia y comunidad en una sola plataforma.',
  description:
    'Un encuentro federal que cruza memoria, competencia y comunidad. La próxima edición ya empieza a tomar forma.',
  schedule: '26, 27 y 28 de febrero de 2027 · fecha por confirmar',
  place: 'Preinscripción para equipos del interior desde enero de 2027',
  instagramUrl: 'https://www.instagram.com/copa.leyendas.pelotapaleta/',
  youtubeUrl: 'https://www.youtube.com/playlist?list=PLIrYhifQfct3CIuNXUsD_JDbSO6AGcHmk',
};
