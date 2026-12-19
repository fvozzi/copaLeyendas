import { Link } from 'react-router-dom';
import { resolveApiAssetUrl } from '../lib/api';
import type { AgendaEntry, AnnualAgenda } from '../types';

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function AnnualCalendar({ calendar, compact = false }: { calendar: AnnualAgenda; compact?: boolean }) {
  const byMonth = new Map<number, AgendaEntry[]>();
  for (const entry of calendar.entries) {
    const month = Number(entry.startsAt.slice(5, 7)) - 1;
    byMonth.set(month, [...(byMonth.get(month) ?? []), entry]);
  }
  const visibleMonths = compact ? [...byMonth.keys()].sort((a, b) => a - b).slice(0, 4) : months.map((_, index) => index);
  return <div className={`annual-calendar${compact ? ' is-compact' : ''}`}>
    {visibleMonths.map((month) => <section className={`calendar-month${byMonth.has(month) ? ' has-events' : ''}`} key={month}>
      <h3>{months[month]}</h3>
      {byMonth.has(month) ? <div className="calendar-month-events">{byMonth.get(month)!.map((entry) => <CalendarEvent entry={entry} key={entry.id} />)}</div> : <p className="calendar-month-empty">Sin fechas publicadas</p>}
    </section>)}
  </div>;
}

function CalendarEvent({ entry }: { entry: AgendaEntry }) {
  const start = dateParts(entry.startsAt); const end = dateParts(entry.endsAt);
  const date = entry.startsAt === entry.endsAt ? `${start.day}` : start.month === end.month ? `${start.day}–${end.day}` : `${start.day}/${start.month + 1}–${end.day}/${end.month + 1}`;
  return <article className={`calendar-event is-${entry.type.toLowerCase().replace('_', '-')}`}>
    {entry.flyerUrl && <img src={resolveApiAssetUrl(entry.flyerUrl) ?? undefined} alt={`Flyer de ${entry.title}`} loading="lazy" />}
    <div><span className="calendar-event-date">{date}</span><span className="calendar-event-type">{entry.type === 'FRIENDLY' ? 'Torneo amigo' : 'Edición Copa Leyendas'}</span></div>
    <h4>{entry.title}</h4><p>{entry.placeName} · {entry.locality}, {entry.province}</p>
    {entry.friendlyTournament && <Link className="inline-link" to={`/torneos-amigos/${entry.friendlyTournament.slug}`}>Abrir torneo y bitácora</Link>}
  </article>;
}

function dateParts(value: string) { const [, month, day] = value.split('-').map(Number); return { month: month - 1, day }; }
