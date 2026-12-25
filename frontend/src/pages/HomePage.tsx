import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPublicAgenda, getPublicPosts } from '../lib/api';
import { publicSectionKeys, sectionMeta, tournamentHighlights, tournamentStory } from '../lib/content';
import type { AnnualAgenda, ContentPost } from '../types';
import angelArmasBanner from '../assets/angel-armas-2027.webp';
import { AnnualCalendar } from '../components/AnnualCalendar';

export function HomePage() {
  const [posts, setPosts] = useState<ContentPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [calendar, setCalendar] = useState<AnnualAgenda | null>(null);

  useEffect(() => {
    getPublicPosts()
      .then(setPosts)
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { getPublicAgenda().then((items) => setCalendar(items[0] ?? null)).catch(() => undefined); }, []);

  const featuredPosts = posts.filter((post) => post.featured && publicSectionKeys.includes(post.section)).slice(0, 3);
  return (
    <>
      <section className="hero-band">
        <div className="hero-shell">
          <div className="hero-content">
            <p className="eyebrow">Pelota a Paleta federal</p>
            <h1>{tournamentStory.title}</h1>
            <p className="hero-copy">{tournamentStory.description}</p>
            <div className="hero-meta">
              <span>{tournamentStory.schedule}</span>
              <span>{tournamentStory.place}</span>
            </div>
            <div className="hero-actions">
              <Link to="/secciones/torneos" className="primary-button">
                Ver ediciones
              </Link>
              <Link to="/preguntas-frecuentes" className="secondary-button">Preguntas frecuentes</Link>
              <Link to="/canchas" className="secondary-button">{sectionMeta.canchas.label}</Link>
              <Link to="/agenda" className="secondary-button">Calendario</Link>
            </div>
          </div>

          <div className="hero-brand hero-edition">
            <img
              className="hero-edition-banner"
              src={angelArmasBanner}
              width={1672}
              height={941}
              alt="Copa Leyendas, edición Ángel Armas 2027, 26, 27 y 28 de febrero"
            />
            <Link to="/inscripcion" className="primary-button">Inscripción</Link>
          </div>
        </div>
      </section>

      <section className="info-band">
        <div className="info-grid">
          {tournamentHighlights.map((item) => (
            <article key={item} className="metric-card">
              <p>{item}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="content-band home-agenda-band">
        <div className="section-heading agenda-heading"><div><p className="eyebrow">Calendario federal</p><h2>{calendar ? `Calendario ${calendar.year}` : 'Calendario anual'}</h2><p>Ediciones de Copa Leyendas y torneos amigos, con sus fechas y lugares.</p></div><Link to="/agenda" className="secondary-button">Ver calendario completo</Link></div>
        {calendar ? <AnnualCalendar calendar={calendar} compact /> : <div className="inline-state">Próximamente publicaremos las fechas del año.</div>}
      </section>

      <section className="content-band">
        <div className="section-heading">
          <p className="eyebrow">Secciones editoriales</p>
          <h2>Una base digital para todo el año</h2>
        </div>
        <div className="section-grid">
          {publicSectionKeys.map((key) => (
            <article key={key} className={`section-card section-card-${key}`}>
              <p className="section-card-kicker">{sectionMeta[key].label}</p>
              <p>{sectionMeta[key].intro}</p>
              <Link to={`/secciones/${key}`} className="inline-link">
                Abrir seccion
              </Link>
            </article>
          ))}
          <article className="section-card section-card-canchas">
            <p className="section-card-kicker">{sectionMeta.canchas.label}</p>
            <p>{sectionMeta.canchas.intro}</p>
            <Link to="/canchas" className="inline-link">Abrir mapa de canchas</Link>
          </article>
        </div>
      </section>

      <section className="content-band content-band-accent">
        <div className="section-heading">
          <p className="eyebrow">Lecturas destacadas</p>
          <h2>Contenido listo para crecer desde el backoffice</h2>
        </div>
        {loading ? (
          <div className="inline-state">Cargando publicaciones...</div>
        ) : (
          <div className="post-grid">
            {featuredPosts.length > 0 ? (
              featuredPosts.map((post) => (
                <article key={post.id} className="post-card">
                  <p className="post-section">{sectionMeta[post.section].label}</p>
                  <h3>{post.title}</h3>
                  <p>{post.excerpt}</p>
                  <Link to={`/post/${post.slug}`} className="inline-link">
                    Leer nota
                  </Link>
                </article>
              ))
            ) : (
              <div className="inline-state">Todavia no hay destacados publicados.</div>
            )}
          </div>
        )}
      </section>
    </>
  );
}
