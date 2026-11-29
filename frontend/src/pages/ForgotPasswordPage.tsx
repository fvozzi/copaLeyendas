import { useState } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '../lib/api';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(null); setLoading(true);
    try { setMessage((await requestPasswordReset(email)).message); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo solicitar el enlace.'); }
    finally { setLoading(false); }
  };

  return <section className="login-band"><form className="login-card" onSubmit={submit}>
    <p className="eyebrow">Recuperar acceso</p><h1>Restablecé tu contraseña</h1>
    <p>Ingresá el email de tu usuario y te enviaremos un enlace válido durante 30 minutos.</p>
    <label>Email<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
    {message && <p className="form-success" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="primary-button" disabled={loading || Boolean(message)}>{loading ? 'Enviando...' : 'Enviar enlace'}</button>
    <Link className="inline-link login-help-link" to="/app/login">Volver al ingreso</Link>
  </form></section>;
}
