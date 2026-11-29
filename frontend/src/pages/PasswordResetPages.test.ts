import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { requestPasswordReset, resetPassword } from '../lib/api';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { ResetPasswordPage } from './ResetPasswordPage';

vi.mock('../lib/api', () => ({ requestPasswordReset: vi.fn(), resetPassword: vi.fn() }));

let root: Root;
let container: HTMLDivElement;
afterEach(async () => { if (root) await act(async () => root.unmount()); container?.remove(); vi.resetAllMocks(); });

it('requests a reset link without revealing whether the email exists', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(requestPasswordReset).mockResolvedValue({ message: 'Si el email corresponde a un usuario, recibirás un enlace.' });
  render(createElement(ForgotPasswordPage), '/app/olvide-password');
  setInput('input[type="email"]', 'direccion@example.com');
  await submit();
  expect(requestPasswordReset).toHaveBeenCalledWith('direccion@example.com');
  expect(container.textContent).toContain('Si el email corresponde');
});

it('validates confirmation and resets the password with the URL token', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(resetPassword).mockResolvedValue({ message: 'Tu contraseña fue actualizada.' });
  render(createElement(ResetPasswordPage), `/app/restablecer-password?token=${'a'.repeat(64)}`);
  const inputs = container.querySelectorAll('input[type="password"]');
  setControl(inputs[0] as HTMLInputElement, 'nueva-segura-123');
  setControl(inputs[1] as HTMLInputElement, 'distinta-123');
  await submit();
  expect(container.textContent).toContain('Las contraseñas no coinciden');
  expect(resetPassword).not.toHaveBeenCalled();
  setControl(inputs[1] as HTMLInputElement, 'nueva-segura-123');
  await submit();
  expect(resetPassword).toHaveBeenCalledWith('a'.repeat(64), 'nueva-segura-123');
  expect(container.textContent).toContain('Ya podés volver a ingresar');
});

function render(element: React.ReactElement, route: string) {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  act(() => root.render(createElement(MemoryRouter, { initialEntries: [route], future: { v7_startTransition: true, v7_relativeSplatPath: true } }, element)));
}

function setInput(selector: string, value: string) { setControl(container.querySelector(selector) as HTMLInputElement, value); }
function setControl(control: HTMLInputElement, value: string) {
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(control, value); control.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function submit() {
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
}
