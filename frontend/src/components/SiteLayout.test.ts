import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { SiteLayout } from './SiteLayout';

let root: Root;
let container: HTMLDivElement;

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  localStorage.removeItem('copa-leyendas-public-language');
});

it('shows FAQ and social channels while keeping registration and Museo out of public navigation', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/'], future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(Routes, null,
    createElement(Route, { element: createElement(SiteLayout) }, createElement(Route, { path: '/', element: createElement('div', null, 'Inicio', createElement('select', { id: 'country-test' }, createElement('option', { value: 'República de Guinea' }, 'República de Guinea'))) })),
  ))));

  const navigation = container.querySelector('#site-navigation')!;
  expect(navigation.querySelector('a[href="/preguntas-frecuentes"]')).not.toBeNull();
  expect(navigation.querySelector('a[href="/inscripcion"]')).toBeNull();
  expect(navigation.querySelector('a[href="/museo-pelotari"]')).toBeNull();
  expect(navigation.querySelector('a[href="/canchas"]')?.textContent).toBe('Mapa de Canchas');
  expect(navigation.querySelector('a[href="/agenda"]')?.textContent).toBe('Calendario');
  expect(navigation.querySelector('a[href="/canchas"]')?.nextElementSibling?.getAttribute('href')).toBe('/agenda');
  expect(navigation.querySelector('a[href="/mi-copa"]')?.textContent).toBe('Mi Copa');
  expect(navigation.querySelector('a[aria-label*="Instagram"]')).not.toBeNull();
  expect(navigation.querySelector('a[aria-label*="YouTube"]')).not.toBeNull();
  expect(navigation.querySelector('.site-language-switcher select')).not.toBeNull();
  expect(container.querySelector('.site-header > .site-language-switcher')).toBeNull();

  const menuToggle = container.querySelector('.mobile-menu-toggle') as HTMLButtonElement;
  await act(async () => menuToggle.click());
  expect(navigation.classList.contains('is-open')).toBe(true);
  const language = container.querySelector('.site-language-switcher select') as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(language, 'fr');
    language.dispatchEvent(new Event('change', { bubbles: true }));
    await import('../lib/public-fr');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await vi.waitFor(() => expect(navigation.textContent).toContain('Questions fréquentes'));
  const countryOption = container.querySelector<HTMLOptionElement>('#country-test option')!;
  expect(countryOption.textContent).toBe('République de Guinée');
  expect(countryOption.value).toBe('República de Guinea');
  expect(document.documentElement.lang).toBe('fr');
  expect(navigation.querySelector('a[href="/canchas"]')?.textContent).toBe('Carte des terrains');
  expect(localStorage.getItem('copa-leyendas-public-language')).toBe('fr');
  expect(navigation.classList.contains('is-open')).toBe(false);

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(language, 'eu');
    language.dispatchEvent(new Event('change', { bubbles: true }));
    await import('../lib/public-eu');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await vi.waitFor(() => expect(navigation.textContent).toContain('Ohiko galderak'));
  expect(countryOption.textContent).toBe('Gineako Errepublika');
  expect(document.documentElement.lang).toBe('eu');
  expect(navigation.querySelector('a[href="/canchas"]')?.textContent).toBe('Kantxen mapa');
  expect(localStorage.getItem('copa-leyendas-public-language')).toBe('eu');
});
