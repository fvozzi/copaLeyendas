export interface FrequentlyAskedQuestion {
  question: string;
  answer: string[];
  link?: { label: string; to: string };
}

export const frequentlyAskedQuestions: FrequentlyAskedQuestion[] = [
  {
    question: '¿Cuándo se realiza la próxima Copa Leyendas?',
    answer: [
      'La próxima edición está prevista para los días 26, 27 y 28 de febrero de 2027.',
      'La fecha todavía no está confirmada y puede modificarse. Publicaremos cualquier novedad en esta web y en Instagram.',
    ],
  },
  {
    question: '¿Cuándo comienza la preinscripción?',
    answer: [
      'La preinscripción para los equipos del interior está prevista para enero de 2027.',
      'Más cerca de la fecha informaremos el día de apertura, los requisitos y el mecanismo para anotarse. El formulario público permanecerá oculto hasta ese momento.',
    ],
  },
  {
    question: '¿Quiénes pueden participar?',
    answer: [
      'Las condiciones de participación se publican con la convocatoria de cada edición.',
      'La edición de febrero de 2027 tendrá su reglamento y requisitos definitivos antes de abrir la preinscripción.',
    ],
  },
  {
    question: '¿Cuánto cuesta la inscripción?',
    answer: [
      'El valor de la próxima edición todavía no fue confirmado. Se comunicará junto con la apertura de la preinscripción.',
    ],
  },
  {
    question: '¿Qué categorías se disputan?',
    answer: [
      'Las categorías de febrero de 2027 se anunciarán próximamente. La disponibilidad puede variar en cada edición según la convocatoria y la cantidad de equipos.',
    ],
  },
  {
    question: '¿Cuántos días dura el torneo?',
    answer: [
      'La próxima edición está pensada para desarrollarse durante tres jornadas: viernes 26, sábado 27 y domingo 28 de febrero de 2027.',
      'Este cronograma es tentativo hasta la confirmación oficial.',
    ],
  },
  {
    question: '¿Qué debo llevar al torneo?',
    answer: [
      'Cada participante debe llevar documento, paleta, protección ocular, calzado y ropa deportiva apropiada.',
      'Antes de cada edición se informará si hay elementos adicionales, acreditaciones o indumentaria oficial que deban presentarse.',
    ],
  },
  {
    question: '¿En qué sede me toca jugar?',
    answer: [
      'La sede, la cancha y los horarios se informan cuando se publica el programa de la edición.',
      'La asignación puede distribuirse entre distintas sedes y jornadas, por lo que recomendamos revisar el programa definitivo antes de viajar.',
    ],
    link: { label: 'Ver torneos y programas', to: '/secciones/torneos' },
  },
  {
    question: '¿Con quién juego de compañero o compañera?',
    answer: [
      'La preinscripción se realiza por equipo. La integración y cualquier posibilidad de suplencia se detallarán en el reglamento de la edición.',
      'El listado definitivo quedará confirmado después de la revisión de las inscripciones.',
    ],
  },
  {
    question: '¿Qué premios hay?',
    answer: [
      'Los reconocimientos y premios de la edición de febrero de 2027 todavía no fueron anunciados. Se informarán con el reglamento y la convocatoria oficial.',
    ],
  },
  {
    question: '¿Hay un evento de cierre?',
    answer: [
      'La organización informará más adelante la modalidad de premiación y si habrá una actividad especial de cierre.',
    ],
  },
  {
    question: '¿Dónde se publican las novedades?',
    answer: [
      'Todas las confirmaciones se publicarán en esta web y en la cuenta oficial de Instagram de Copa Leyendas.',
    ],
  },
];
