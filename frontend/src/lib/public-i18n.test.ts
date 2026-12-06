import { expect, it } from 'vitest';
import { publicBasqueMessages } from './public-eu';
import { publicFrenchMessages } from './public-fr';
import { publicLocales, translatePublicText } from './public-i18n';

it('translates public labels and dynamic directory counts to French', () => {
  expect(translatePublicText('Preguntas frecuentes', 'fr', publicFrenchMessages)).toBe('Questions fréquentes');
  expect(translatePublicText('República de Guinea', 'fr', publicFrenchMessages)).toBe('République de Guinée');
  expect(translatePublicText('1 canchas encontradas', 'fr', publicFrenchMessages)).toBe('1 terrain trouvé');
  expect(translatePublicText('12 canchas encontradas', 'fr', publicFrenchMessages)).toBe('12 terrains trouvés');
  expect(translatePublicText('Preguntas frecuentes', 'es')).toBe('Preguntas frecuentes');
});

it('offers Euskara and translates public labels and dynamic text to Basque', () => {
  expect(publicLocales).toContainEqual({ code: 'eu', shortLabel: 'EU', label: 'Euskara' });
  expect(Object.keys(publicBasqueMessages).sort()).toEqual(Object.keys(publicFrenchMessages).sort());
  expect(translatePublicText('Preguntas frecuentes', 'eu', publicBasqueMessages)).toBe('Ohiko galderak');
  expect(translatePublicText('Euskadi', 'eu', publicBasqueMessages)).toBe('Euskadi');
  expect(translatePublicText('12 canchas encontradas', 'eu', publicBasqueMessages)).toBe('12 kantxa aurkitu dira');
  expect(translatePublicText('Desde 60 años', 'eu', publicBasqueMessages)).toBe('60 urtetik aurrera');
});
