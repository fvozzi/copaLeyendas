import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { SiteLayout } from './SiteLayout';

let root: Root;
let container: HTMLDivElement;

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
});

it('shows FAQ and social channels while keeping registration and Museo out of public navigation', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/'], future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(Routes, null,
    createElement(Route, { element: createElement(SiteLayout) }, createElement(Route, { path: '/', element: createElement('div', null, 'Inicio') })),
  ))));

  const navigation = container.querySelector('#site-navigation')!;
  expect(navigation.querySelector('a[href="/preguntas-frecuentes"]')).not.toBeNull();
  expect(navigation.querySelector('a[href="/inscripcion"]')).toBeNull();
  expect(navigation.querySelector('a[href="/museo-pelotari"]')).toBeNull();
  expect(navigation.querySelector('a[aria-label*="Instagram"]')).not.toBeNull();
  expect(navigation.querySelector('a[aria-label*="YouTube"]')).not.toBeNull();
});
