import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getPublicFriendlyTournament, resolveApiAssetUrl } from '../lib/api';
import type { FriendlyTournamentDetail } from '../types';

export function FriendlyTournamentPage() {
  const { slug = '' } = useParams(); const [tournament, setTournament] = useState<FriendlyTournamentDetail | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => { getPublicFriendlyTournament(slug).then(setTournament).catch((reason: Error) => setError(reason.message)); }, [slug]);
  if (error) return <section className="content-band"><div className="inline-state">{error}</div></section>;
  if (!tournament) return <section className="content-band"><div className="inline-state">Cargando torneo...</div></section>;
  const { entry } = tournament;
  return <section className="content-band friendly-tournament-page"><Link to="/agenda" className="inline-link">← Volver al calendario</Link><header className="friendly-tournament-hero"><div><p className="eyebrow">Torneo amigo</p><h1>{entry.title}</h1><p>{tournament.summary || entry.description}</p><strong>{formatRange(entry.startsAt, entry.endsAt)} · {entry.placeName}</strong><span>{[entry.address, entry.locality, entry.province, entry.country].filter(Boolean).join(', ')}</span></div>{entry.flyerUrl && <img src={resolveApiAssetUrl(entry.flyerUrl) ?? undefined} alt={`Flyer de ${entry.title}`} />}</header>
    <div className="section-heading"><p className="eyebrow">Bitácora fotográfica</p><h2>Así se vivió</h2></div>
    {tournament.photos.length ? <div className="friendly-photo-grid">{tournament.photos.map((photo, index) => <figure key={photo.id}><img src={resolveApiAssetUrl(photo.url) ?? undefined} alt={photo.caption || `${entry.title}, foto ${index + 1}`} loading="lazy" /><figcaption>{photo.caption || `Foto ${index + 1}`}</figcaption></figure>)}</div> : <div className="inline-state">La bitácora estará disponible después del torneo.</div>}
  </section>;
}
function formatRange(start: string, end: string) { const format = (value: string) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)); return start === end ? format(start) : `${format(start)} al ${format(end)}`; }
