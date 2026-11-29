import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { resetPassword } from '../lib/api';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(null);
    if (password !== confirmation) { setError('Las contraseñas no coinciden.'); return; }
    setLoading(true);
    try { setMessage((await resetPassword(token, password)).message); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la contraseña.'); }
    finally { setLoading(false); }
  };

  if (!token) return <section className="login-band"><div className="login-card"><p className="eyebrow">Enlace incompleto</p><h1>Solicitá un nuevo enlace</h1><p className="form-error">El enlace no contiene un token de recuperación.</p><Link className="primary-button" to="/app/olvide-password">Recuperar contraseña</Link></div></section>;
  if (message) return <section className="login-band"><div className="login-card"><p className="eyebrow">Contraseña actualizada</p><h1>Ya podés volver a ingresar</h1><p className="form-success">{message}</p><Link className="primary-button" to="/app/login">Ir al ingreso</Link></div></section>;

  return <section className="login-band"><form className="login-card" onSubmit={submit}>
    <p className="eyebrow">Nueva contraseña</p><h1>Creá una nueva clave</h1>
    <label>Nueva contraseña<input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
    <label>Repetir contraseña<input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Guardando...' : 'Guardar contraseña'}</button>
    <Link className="inline-link login-help-link" to="/app/login">Volver al ingreso</Link>
  </form></section>;
}
