import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { getPublicAgenda, getPublicPosts } from '../lib/api';
import { HomePage } from './HomePage';

vi.mock('../lib/api', () => ({ getPublicPosts: vi.fn(), getPublicAgenda: vi.fn() }));

let root: Root;
let container: HTMLDivElement;

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.resetAllMocks();
});

it('announces the Ángel Armas edition with a registration link below the banner', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getPublicPosts).mockResolvedValue([]);
  vi.mocked(getPublicAgenda).mockResolvedValue([]);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);

  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(HomePage))));

  const link = [...container.querySelectorAll('a')].find((item) => item.textContent?.trim() === 'Ver ediciones');
  expect(link?.getAttribute('href')).toBe('/secciones/torneos');
  expect(container.textContent).toContain('26, 27 y 28 de febrero de 2027');
  expect(container.textContent).toContain('fecha por confirmar');
  expect(container.textContent).toContain('Pelota a Paleta federal');
  expect(container.textContent).toContain('Ediciones de Copa Leyendas y torneos amigos');
  expect(container.textContent).not.toContain('Cimadamore');
  expect(container.querySelector('.hero-edition img')?.getAttribute('alt')).toContain('Ángel Armas');
  expect(container.querySelector('.hero-edition img + a[href="/inscripcion"]')?.textContent).toBe('Inscripción');
  expect(container.querySelector('a[href="/preguntas-frecuentes"]')).not.toBeNull();
  expect([...container.querySelectorAll('.hero-actions a')].find((item) => item.textContent?.trim() === 'Mapa de Canchas')?.getAttribute('href')).toBe('/canchas');
  expect([...container.querySelectorAll('.hero-actions a')].find((item) => item.textContent?.trim() === 'Calendario')?.getAttribute('href')).toBe('/agenda');
  expect(container.querySelector('a[href="/secciones/leyendas"]')).toBeNull();
  expect(container.querySelector('a[href="/secciones/canchas"]')).toBeNull();
  expect(container.querySelector('.section-grid a[href="/canchas"]')?.textContent).toContain('Abrir mapa');
  expect(container.querySelectorAll('.section-grid .section-card')).toHaveLength(3);
  expect(container.querySelector('.home-agenda-band a[href="/agenda"]')?.textContent).toContain('Ver calendario completo');
});
