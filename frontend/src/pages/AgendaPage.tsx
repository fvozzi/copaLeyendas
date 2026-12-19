import { useEffect, useState } from 'react';
import { AnnualCalendar } from '../components/AnnualCalendar';
import { getPublicAgenda } from '../lib/api';
import type { AnnualAgenda } from '../types';

export function AgendaPage() {
  const [calendars, setCalendars] = useState<AnnualAgenda[]>([]); const [year, setYear] = useState<number | null>(null); const [loading, setLoading] = useState(true);
  useEffect(() => { getPublicAgenda().then((items) => { setCalendars(items); setYear(items[0]?.year ?? null); }).finally(() => setLoading(false)); }, []);
  const calendar = calendars.find((item) => item.year === year);
  return <section className="content-band agenda-page"><header className="section-heading"><p className="eyebrow">Calendario federal</p><h1>Calendario de Pelota a Paleta</h1><p>Ediciones de Copa Leyendas y torneos amigos para encontrarnos durante todo el año.</p></header>
    {calendars.length > 1 && <label className="agenda-year-select">Año<select value={year ?? ''} onChange={(event) => setYear(Number(event.target.value))}>{calendars.map((item) => <option value={item.year} key={item.id}>{item.year}</option>)}</select></label>}
    {loading ? <div className="inline-state">Cargando calendario...</div> : calendar ? <AnnualCalendar calendar={calendar} /> : <div className="inline-state">Todavía no hay fechas publicadas.</div>}
  </section>;
}
