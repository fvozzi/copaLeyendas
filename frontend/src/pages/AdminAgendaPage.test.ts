import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AdminAgendaPage } from './AdminAgendaPage';

vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { role: 'DIRECTOR' } }) }));
vi.mock('../lib/api', () => ({
  getAdminAgenda: async () => [{ id: 7, title: 'Calendario 2027', entries: [
    { id: 1, title: 'Patagónico', type: 'FRIENDLY', startsAt: '2027-02-05', endsAt: '2027-02-07' },
  ] }],
  getTournaments: async () => [],
}));

it('opens a blank date before the existing events and focuses its title', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(createElement(AdminAgendaPage)));
    const add = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Agregar fecha')!;
    await act(async () => add.click());
    const editor = host.querySelector('[aria-label="Nueva fecha"]')!;
    expect(editor.querySelector('input')).toBe(document.activeElement);
    expect(host.textContent!.indexOf('Nueva fecha')).toBeLessThan(host.textContent!.indexOf('Patagónico'));
    await act(async () => editor.querySelector('button')!.click());
    expect(host.querySelector('[aria-label="Nueva fecha"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
