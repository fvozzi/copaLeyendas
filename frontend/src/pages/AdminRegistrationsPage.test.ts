import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminRegistrationsPage } from './AdminRegistrationsPage';
import { deleteCompleteTeam, getAccessGrants, getCategories, getCompleteTeamRemovalImpact, getCuilWhatsAppPreview, getLocalities, getRegistrations, getTournament, getTournaments, sendAccessGrantCuilRequestByWhatsApp, sendPendingCuilRequests, updateRegistrationStatus } from '../lib/api';
import type { PairRegistration, RegistrationAccessGrant } from '../types';

vi.mock('../lib/api', () => ({
  createAccessGrant: vi.fn(),
  createLocality: vi.fn(),
  deleteAccessGrant: vi.fn(),
  deleteCompleteTeam: vi.fn(),
  deleteRegistration: vi.fn(),
  getAccessGrants: vi.fn(),
  getCategories: vi.fn(),
  getCompleteTeamRemovalImpact: vi.fn(),
  getCuilWhatsAppPreview: vi.fn(),
  getLocalities: vi.fn(),
  getRegistrations: vi.fn(),
  getTournaments: vi.fn(),
  getTournament: vi.fn(),
  openRegistrationPaymentProof: vi.fn(),
  sendAccessGrantTokenByWhatsApp: vi.fn(),
  sendAccessGrantCuilRequestByWhatsApp: vi.fn(),
  sendPendingCuilRequests: vi.fn(),
  updateAccessGrantStatus: vi.fn(),
  updateRegistrationStatus: vi.fn(),
}));

let root: Root;
let container: HTMLDivElement;

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.resetAllMocks();
});

const category = { id: 1, name: 'Damas A', active: true, sortOrder: 1 };
const grantDefaults = {
  tournamentId: 1,
  tournament: { id: 1, name: 'Copa 2027', feePerPlayer: 15000, startsAt: null, endsAt: null, playingDays: [], city: null, status: 'ACTIVE' },
  categoryId: 1,
  category,
  contactName: null,
  contactEmail: null,
  contactPhone: null,
  notes: null,
  feeWaived: false,
  paymentDeferredUntilConfirmed: false,
  whatsappSentAt: null,
  whatsappDelivery: null,
  registrations: [],
  createdAt: '2026-09-01T12:00:00.000Z',
  updatedAt: '2026-09-01T12:00:00.000Z',
};
const locality = (id: number, name: string, provinceName = 'Buenos Aires') => ({
  id, name, provinceName, active: true, categoryId: 1, category,
  createdAt: '2026-09-01T12:00:00.000Z', updatedAt: '2026-09-01T12:00:00.000Z',
});

const grants = [
  { ...grantDefaults, id: 1, token: 'PENDIENTE', localityId: 1, locality: locality(1, 'Equipo pendiente'), status: 'ACTIVE', consumedAt: null },
  { ...grantDefaults, id: 2, token: 'USADO', localityId: 2, locality: locality(2, 'Equipo usado'), status: 'ACTIVE', consumedAt: '2026-09-10T12:00:00.000Z' },
  { ...grantDefaults, id: 3, token: 'REVOCADO', localityId: 3, locality: locality(3, 'Equipo revocado'), status: 'REVOKED', consumedAt: null },
] as RegistrationAccessGrant[];

const registrations = [{
  id: 10,
  playerOneName: 'Ana Uno',
  playerTwoName: 'Berta Dos',
  localityId: 10,
  locality: locality(10, 'Equipo recibido', 'Córdoba'),
  category,
  status: 'RECEIVED',
  feeWaived: false,
  paymentDeferredUntilConfirmed: false,
  paymentProofStoredName: null,
  payments: [],
}] as unknown as PairRegistration[];

async function render(grantRows = grants) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getAccessGrants).mockResolvedValue(grantRows);
  vi.mocked(getRegistrations).mockResolvedValue(registrations);
  vi.mocked(getLocalities).mockResolvedValue([]);
  vi.mocked(getCategories).mockResolvedValue([]);
  vi.mocked(getTournaments).mockResolvedValue([{ id: 1, name: 'Copa 2027', feePerPlayer: 15000, startsAt: null, endsAt: null, playingDays: [], city: null, status: 'ACTIVE' }]);
  vi.mocked(getTournament).mockResolvedValue({ id: 1, name: 'Copa 2027', feePerPlayer: 15000, startsAt: null, endsAt: null, playingDays: [], city: null, status: 'ACTIVE', categories: [], zones: [] });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(AdminRegistrationsPage)));
}

it('keeps both registration lists as sortable tables on mobile', async () => {
  await render();
  expect(getAccessGrants).toHaveBeenCalledWith(expect.objectContaining({ tournamentId: 1 }));
  expect(getAccessGrants).not.toHaveBeenCalledWith(expect.objectContaining({ tournamentId: undefined }));
  expect(container.querySelector('.registrations-grants-card .preserve-table-mobile')).toBeTruthy();
  expect(container.querySelector('.registrations-received-card .preserve-table-mobile')).toBeTruthy();
  expect(container.querySelectorAll('.registrations-grants-card .admin-grid-sort')).toHaveLength(9);
  expect(container.querySelectorAll('.registrations-received-card .admin-grid-sort')).toHaveLength(5);
});

it('keeps the selected edition when applying the text search', async () => {
  await render();
  const search = container.querySelector<HTMLInputElement>('input[placeholder*="token"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'Ana Uno');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const button = [...container.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent === 'Buscar')!;
  await act(async () => button.click());
  expect(getAccessGrants).toHaveBeenLastCalledWith({ tournamentId: 1, search: 'Ana Uno' });
  expect(getRegistrations).toHaveBeenLastCalledWith({ tournamentId: 1, search: 'Ana Uno' });
});

it('filters active access grants that have not been used', async () => {
  await render();
  const reopened = [...container.querySelectorAll('.registrations-grants-card tbody tr')]
    .find((row) => row.textContent?.includes('Equipo usado'))!;
  expect(reopened.textContent).toContain('Habilitado');
  expect(reopened.textContent).toContain('Habilitado para rectificar');
  const filter = [...container.querySelectorAll<HTMLButtonElement>('.registration-grant-filters button')]
    .find((button) => button.textContent?.includes('Activos aún no usados'))!;
  expect(filter.textContent).toContain('(1)');
  await act(async () => filter.click());
  const grid = container.querySelector('.registrations-grants-card .admin-data-grid')!;
  expect(grid.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(grid.textContent).toContain('Equipo pendiente');
  expect(grid.textContent).not.toContain('Equipo usado');
  expect(grid.textContent).not.toContain('Equipo revocado');
});

it('opens and copies the complete registration link without depending on WhatsApp delivery', async () => {
  await render();
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const expected = `${window.location.origin}/inscripcion?token=PENDIENTE`;
  const openButton = [...container.querySelectorAll<HTMLButtonElement>('button')]
    .find((button) => button.textContent === 'Abrir inscripción' && !button.disabled)!;
  const copyButton = [...container.querySelectorAll<HTMLButtonElement>('button')]
    .find((button) => button.textContent === 'Copiar enlace' && !button.disabled)!;
  await act(async () => openButton.click());
  await act(async () => copyButton.click());
  expect(open).toHaveBeenCalledWith(expected, '_blank', 'noopener,noreferrer');
  expect(writeText).toHaveBeenCalledWith(expected);
  expect(container.textContent).toContain('Enlace de inscripción copiado para Equipo pendiente');
});

it('confirms and sends a bulk CUIL request from the enabled teams heading', async () => {
  await render();
  vi.mocked(getCuilWhatsAppPreview).mockResolvedValue({ pending: 2, withoutPhone: 1, complete: 4 });
  vi.mocked(sendPendingCuilRequests).mockResolvedValue({ pending: 2, withoutPhone: 1, complete: 4, sent: 2, failed: 0, failures: [] });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const button = [...container.querySelectorAll<HTMLButtonElement>('button')]
    .find((candidate) => candidate.textContent === 'Enviar pedido de CUIL')!;
  await act(async () => button.click());
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('2 equipos'));
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('1 equipos con pendientes no tienen telefono'));
  expect(sendPendingCuilRequests).toHaveBeenCalledOnce();
  expect(container.textContent).toContain('WhatsApp acepto 2 pedidos de CUIL');
});

it('uses the Meta API for an individual CUIL request', async () => {
  const grantWithPendingCuil = { ...grants[0], contactPhone: '+5491112345678', cuilStatus: { completed: 0, total: 2 } };
  await render([grantWithPendingCuil]);
  vi.mocked(sendAccessGrantCuilRequestByWhatsApp).mockResolvedValue({
    success: true, messageId: 'wamid.cuil', contactName: 'Contacto', contactPhone: '+5491112345678', teamName: 'Equipo pendiente',
  });
  const button = [...container.querySelectorAll<HTMLButtonElement>('button')]
    .find((candidate) => candidate.textContent === 'Pedir CUIL')!;
  await act(async () => button.click());
  expect(sendAccessGrantCuilRequestByWhatsApp).toHaveBeenCalledWith(grantWithPendingCuil.id);
  expect(container.textContent).toContain('WhatsApp acepto el pedido de CUIL para Equipo pendiente');
});

it('allows Direction to waive an existing registration so Caja stops counting it', async () => {
  await render();
  vi.mocked(updateRegistrationStatus).mockResolvedValue({ ...registrations[0], feeWaived: true });
  const edit = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Editar')!;
  await act(async () => edit.click());
  const dialog = document.querySelector('[role="dialog"]')!;
  const waived = dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  expect(waived.checked).toBe(false);
  expect(dialog.textContent).toContain('dejan de computarse como ingresos en Caja');
  await act(async () => waived.click());
  await act(async () => dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(updateRegistrationStatus).toHaveBeenCalledWith(10, expect.objectContaining({ status: 'RECEIVED', feeWaived: true }));
});

it('warns about every affected record before completely removing a withdrawn team', async () => {
  await render();
  const impact = {
    teamName: 'Equipo pendiente', accessGrants: 1, registrations: 1, players: 2,
    retainedPlayers: 0, payments: 1, cashIncomeAmount: 30000,
    zoneAssignments: 1, affectedMatches: 3, playedMatches: 1,
  };
  vi.mocked(getCompleteTeamRemovalImpact).mockResolvedValue(impact);
  vi.mocked(deleteCompleteTeam).mockResolvedValue({ success: true, ...impact });
  const remove = [...container.querySelectorAll<HTMLButtonElement>('button')]
    .find((button) => button.textContent === 'Dar de baja')!;
  await act(async () => remove.click());
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.textContent).toContain('3');
  expect(dialog.textContent).toContain('Resultados que se invalidarán');
  expect(dialog.textContent).toContain('$ 30.000');
  const submit = [...dialog.querySelectorAll<HTMLButtonElement>('button')]
    .find((button) => button.textContent === 'Eliminar todo definitivamente')!;
  expect(submit.disabled).toBe(true);
  const confirmation = dialog.querySelector<HTMLInputElement>('input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(confirmation, impact.teamName);
    confirmation.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(submit.disabled).toBe(false);
  await act(async () => submit.click());
  expect(deleteCompleteTeam).toHaveBeenCalledWith(1);
});
