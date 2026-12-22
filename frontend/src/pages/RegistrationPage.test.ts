import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPublicRegistration, getPublicRegistrationAccess, getPublicRegistrationPlayer } from '../lib/api';
import type { PublicAccessGrant } from '../types';
import { RegistrationPage } from './RegistrationPage';

vi.mock('../lib/api', () => ({
  getPublicRegistrationAccess: vi.fn(),
  getPublicRegistrationPlayer: vi.fn(),
  createPublicRegistration: vi.fn(),
}));

const grant = {
  enabled: true, token: 'COPA-TEST', localityId: 4, locality: { id: 4, name: 'Junin', provinceName: 'Buenos Aires' },
  category: { name: 'Damas A' }, feeWaived: true,
} as PublicAccessGrant;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getPublicRegistrationAccess).mockResolvedValue(grant);
  vi.mocked(getPublicRegistrationPlayer).mockImplementation(async (_token, dni) => ({ found: false, dni }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function renderPage(path = '/inscripcion?token=COPA-TEST') {
  await act(async () => root.render(createElement(MemoryRouter, {
    initialEntries: [path], future: { v7_startTransition: true, v7_relativeSplatPath: true },
  }, createElement(RegistrationPage))));
}

describe('registration form', () => {
  it('shows the registration contacts separated for Damas and Masculino', async () => {
    await renderPage();
    const contacts = container.querySelector('.registration-contacts')!;
    expect(contacts.textContent).toContain('Damas');
    expect(contacts.textContent).toContain('Sonia: (011) 69338065');
    expect(contacts.textContent).toContain('Mel: (011) 37768403');
    expect(contacts.textContent).toContain('Masculino');
    expect(contacts.textContent).toContain('Renato: +54 9 11 2258-3837');
    expect(contacts.textContent).toContain('Facundo: +54 9 11 3027-6632');
    expect(contacts.querySelector('a[href="https://wa.me/5491122583837"]')).not.toBeNull();
    expect(contacts.querySelector('a[href="https://wa.me/5491130276632"]')).not.toBeNull();
  });

  it.each([false, true])('requires a new proof for a substitute unless fee waived (%s), keeping previous files', async (feeWaived) => {
    vi.mocked(getPublicRegistrationAccess).mockResolvedValue({ ...grant, feeWaived, registration: {
      fields: { representingText: 'Junín', heardAboutSource: 'CLUB', contactEmail: 'team@example.com',
        playerOneName: 'Jugadora Uno', playerOneDni: '11111111', playerOneCountry: 'Argentina', playerOneCuil: '27111111117', playerOneBirthDate: '1980-01-01', playerOnePhone: '1111111111', playerOneShirtSize: 'L', playerOneHasCommercialAgreement: true, playerOneCommercialAgreementDetails: 'Dabber',
        playerTwoName: 'Jugadora Dos', playerTwoDni: '22222222', playerTwoCountry: 'Argentina', playerTwoCuil: '27222222228', playerTwoBirthDate: '1981-01-01', playerTwoPhone: '2222222222',
      }, photos: { playerOne: 'uno.jpg', playerTwo: 'dos.jpg', playerThree: null }, paymentProofName: 'pago.pdf',
    } });
    vi.mocked(createPublicRegistration).mockResolvedValue({ id: 42, status: 'CONFIRMED', message: 'Inscripción actualizada con éxito.' });
    await renderPage();
    expect(container.textContent).toContain('Rectificar inscripción');
    expect(container.textContent).toContain('Foto cargada: uno.jpg');
    if (!feeWaived) expect(container.textContent).toContain('Comprobante cargado: pago.pdf');
    const sections = container.querySelectorAll('.player-card');
    const playerSections = sections.length ? sections : Array.from(container.querySelectorAll('.form-section')).filter((section) => section.querySelector('.player-photo-field'));
    const firstInputs = playerSections[0].querySelectorAll('input');
    expect(firstInputs[1].value).toBe('Jugadora Uno');
    expect(playerSections[0].querySelectorAll('select')[1]?.value).toBe('L');
    expect(playerSections[0].querySelectorAll<HTMLInputElement>('.player-agreement-options input')[1].checked).toBe(true);
    const inputs = playerSections[2].querySelectorAll('input');
    for (const [index, value] of ['33333333', 'Suplente Nueva', 'Argentina', '27333333339', '1982-01-01', '3333333333'].entries()) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(inputs[index], value);
        inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    await act(async () => container.querySelector('.registration-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    let proof: File | undefined;
    if (!feeWaived) {
      expect(createPublicRegistration).not.toHaveBeenCalled();
      expect(container.textContent).toContain('Adjuntá un nuevo comprobante por el/la suplente agregado/a');
      expect(container.textContent).toContain('Pago adicional por la suplente');
      proof = new File(['payment'], 'suplente.pdf', { type: 'application/pdf' });
      const input = container.querySelector<HTMLInputElement>('input[accept="image/*,.pdf"]')!;
      await act(async () => { Object.defineProperty(input, 'files', { value: [proof] }); input.dispatchEvent(new Event('change', { bubbles: true })); });
      await act(async () => container.querySelector('.registration-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    }
    expect(createPublicRegistration).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'COPA-TEST', playerOneName: 'Jugadora Uno', playerOneSex: 'FEMALE', playerOneShirtSize: 'L', playerThreeName: 'Suplente Nueva', playerThreeDni: '33333333', paymentProof: proof, playerOnePhoto: undefined }));
    expect(container.textContent).toContain('Inscripción actualizada con éxito.');
  });

  it('hides token validation after opening a valid link and allows changing it', async () => {
    await renderPage();
    expect(getPublicRegistrationAccess).toHaveBeenCalledWith('COPA-TEST');
    expect(container.querySelector('.token-card')).toBeNull();
    expect(container.querySelector('.grant-card')?.textContent).toContain('Junin');
    await act(async () => (container.querySelector('.grant-card button') as HTMLButtonElement).click());
    expect(container.querySelector('.token-card')?.textContent).toContain('Validar token');
    expect(container.querySelector('.registration-form')).toBeNull();
  });

  it('recognizes a DNI, preloads the player and locks only DNI and an existing CUIL', async () => {
    vi.mocked(getPublicRegistrationPlayer).mockResolvedValue({ found: true, player: {
      id: 21, fullName: 'Ana Existente', dni: '12345678', country: 'Argentina',
      sex: 'MALE',
      cuil: '27123456780', birthDate: '1980-04-03', phone: '1112345678',
      instagram: '@ana', shirtSize: 'L',
    } });
    await renderPage();
    const player = Array.from(container.querySelectorAll('.form-section')).find((section) => section.querySelector('h3')?.textContent?.includes('Delantero/a'))!;
    const inputs = player.querySelectorAll<HTMLInputElement>('input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(inputs[0], '12345678');
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      inputs[0].dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(getPublicRegistrationPlayer).toHaveBeenCalledWith('COPA-TEST', '12345678');
    expect(inputs[0].readOnly).toBe(true);
    expect(inputs[1].value).toBe('Ana Existente');
    expect(inputs[2].value).toBe('Argentina');
    expect(inputs[2].readOnly).toBe(false);
    expect(inputs[3].value).toBe('27123456780');
    expect(inputs[3].readOnly).toBe(true);
    expect(inputs[5].value).toBe('1112345678');
    expect(player.querySelector('select')?.value).toBe('MALE');
    expect(player.textContent).toContain('Jugador/a reconocido/a');
    expect(player.querySelector('label')?.textContent).toContain('DNI');
  });

  it('uses inclusive position labels and offers sex for every player', async () => {
    await renderPage();
    const headings = Array.from(container.querySelectorAll('.form-section h3')).map((heading) => heading.textContent);
    expect(headings).toContain('Delantero/a');
    expect(headings).toContain('Zaguero/a');
    const playerSections = Array.from(container.querySelectorAll('.form-section')).filter((section) => section.querySelector('.player-photo-field'));
    expect(playerSections).toHaveLength(3);
    for (const section of playerSections) {
      const sex = section.querySelector<HTMLSelectElement>('select');
      expect(Array.from(sex!.options).map((option) => option.textContent)).toEqual(['Femenino', 'Masculino', 'Otro / no binario']);
    }
  });

  it('keeps manual validation available when the link is rejected', async () => {
    vi.mocked(getPublicRegistrationAccess).mockRejectedValueOnce(new Error('Token revocado'));
    await renderPage();
    expect(container.querySelector('.token-card button')?.textContent).toBe('Validar token');
    expect(container.querySelector('.form-error')?.textContent).toBe('Token revocado');
    expect(container.querySelector('.registration-form')).toBeNull();
  });

  it('shows rectification validation beside the save button without sending an invisible request', async () => {
    vi.mocked(getPublicRegistrationAccess).mockResolvedValue({ ...grant, registration: {
      fields: { representingText: 'Junín', heardAboutSource: 'CLUB', tournamentAvailabilityConfirmed: true,
        playerOneName: 'Jugadora Uno', playerOneDni: '11111111', playerOneCountry: 'Argentina', playerOneCuil: '27111111117', playerOneBirthDate: '1980-01-01', playerOnePhone: '1111111111', playerOneShirtSize: 'L',
        playerTwoName: 'Jugadora Dos', playerTwoDni: '22222222', playerTwoCountry: 'Argentina', playerTwoCuil: '27222222228', playerTwoBirthDate: '1981-01-01', playerTwoPhone: '', playerTwoShirtSize: 'M',
      }, photos: { playerOne: null, playerTwo: null, playerThree: null }, paymentProofName: null,
    } });
    await renderPage();
    await act(async () => container.querySelector('.registration-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(createPublicRegistration).not.toHaveBeenCalled();
    const error = container.querySelector('.registration-submit-error');
    expect(error?.textContent).toContain('No se pudo guardar');
    expect(error?.textContent).toContain('El celular debe tener al menos 6 caracteres');
  });

  it('does not require a brand when a legacy substitute has an agreement flag without a selected brand', async () => {
    vi.mocked(getPublicRegistrationAccess).mockResolvedValue({ ...grant, registration: {
      fields: { representingText: 'Junín', heardAboutSource: 'CLUB', tournamentAvailabilityConfirmed: true,
        playerOneName: 'Jugadora Uno', playerOneDni: '11111111', playerOneCountry: 'Argentina', playerOneCuil: '27111111117', playerOneBirthDate: '1980-01-01', playerOnePhone: '1111111111', playerOneShirtSize: 'L',
        playerTwoName: 'Jugadora Dos', playerTwoDni: '22222222', playerTwoCountry: 'Argentina', playerTwoCuil: '27222222228', playerTwoBirthDate: '1981-01-01', playerTwoPhone: '2222222222', playerTwoShirtSize: 'M',
        playerThreeName: 'Jugadora Tres', playerThreeDni: '33333333', playerThreeCountry: 'Argentina', playerThreeCuil: '27333333339', playerThreeBirthDate: '1982-01-01', playerThreePhone: '3333333333', playerThreeShirtSize: 'M',
        playerThreeHasCommercialAgreement: true, playerThreeCommercialAgreementDetails: '',
      }, photos: { playerOne: null, playerTwo: null, playerThree: null }, paymentProofName: 'pago.pdf',
    } });
    vi.mocked(createPublicRegistration).mockResolvedValue({ id: 42, status: 'CONFIRMED', message: 'Inscripción actualizada con éxito.' });
    await renderPage();
    const thirdBrandInputs = container.querySelectorAll<HTMLInputElement>('.player-agreement-options')[2].querySelectorAll('input');
    expect(Array.from(thirdBrandInputs).every((input) => !input.checked)).toBe(true);
    await act(async () => container.querySelector('.registration-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(createPublicRegistration).toHaveBeenCalledWith(expect.objectContaining({
      playerThreeName: 'Jugadora Tres', playerThreeHasCommercialAgreement: false,
    }));
    expect(container.querySelector('.registration-submit-error')).toBeNull();
  });

  it('offers three brands per player, permits one or none and keeps players independent', async () => {
    await renderPage();
    const groups = container.querySelectorAll('.player-agreement-options');
    expect(groups).toHaveLength(3);
    for (const group of groups) expect(group.querySelectorAll('input')).toHaveLength(3);
    const first = Array.from(groups[0].querySelectorAll('input'));
    const second = groups[1].querySelector('input')!;
    expect(first.every((input) => !input.checked)).toBe(true);
    await act(async () => first[0].click());
    await act(async () => second.click());
    await act(async () => first[1].click());
    expect(first.map((input) => input.checked)).toEqual([false, true, false]);
    expect(second.checked).toBe(true);
    await act(async () => first[1].click());
    expect(first.every((input) => !input.checked)).toBe(true);
    expect(second.checked).toBe(true);
  });

  it.each([
    ['desktop', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', false],
    ['Android', 'Mozilla/5.0 (Linux; Android 14) Mobile', true],
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', true],
  ])('offers the correct photo pickers on %s', async (_device, userAgent, camera) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    await renderPage();
    const photo = container.querySelector('.player-photo-field')!;
    const inputs = photo.querySelectorAll<HTMLInputElement>('input[type=file]');
    expect(inputs).toHaveLength(camera ? 2 : 1);
    expect(inputs[0].hasAttribute('capture')).toBe(false);
    const picker = vi.spyOn(inputs[0], 'click').mockImplementation(() => {});
    await act(async () => photo.querySelector('button')!.click());
    expect(picker).toHaveBeenCalledOnce();
    if (camera) {
      expect(inputs[1].getAttribute('capture')).toBe('environment');
      const capture = vi.spyOn(inputs[1], 'click').mockImplementation(() => {});
      await act(async () => photo.querySelectorAll('button')[1].click());
      expect(capture).toHaveBeenCalledOnce();
    }
  });
});
