import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { FaqPage } from './FaqPage';

it('marks the 2027 dates and pre-registration as preliminary information', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(FaqPage))));
  expect(container.textContent).toContain('26, 27 y 28 de febrero de 2027');
  expect(container.textContent).toContain('fecha tentativa');
  expect(container.textContent).toContain('equipos del interior');
  expect(container.textContent).toContain('¿En qué sede me toca jugar?');
  expect(container.querySelector('form')).toBeNull();
  await act(async () => root.unmount()); container.remove();
});
