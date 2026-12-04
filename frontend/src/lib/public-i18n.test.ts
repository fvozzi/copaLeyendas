import { expect, it } from 'vitest';
import { publicFrenchMessages } from './public-fr';
import { translatePublicText } from './public-i18n';

it('translates public labels and dynamic directory counts to French', () => {
  expect(translatePublicText('Preguntas frecuentes', 'fr', publicFrenchMessages)).toBe('Questions fréquentes');
  expect(translatePublicText('República de Guinea', 'fr', publicFrenchMessages)).toBe('République de Guinée');
  expect(translatePublicText('1 canchas encontradas', 'fr', publicFrenchMessages)).toBe('1 terrain trouvé');
  expect(translatePublicText('12 canchas encontradas', 'fr', publicFrenchMessages)).toBe('12 terrains trouvés');
  expect(translatePublicText('Preguntas frecuentes', 'es')).toBe('Preguntas frecuentes');
});
