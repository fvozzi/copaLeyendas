import { useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { publicSectionKeys, sectionMeta, tournamentStory } from '../lib/content';
import { PublicDocumentTranslator, PublicLanguageProvider, publicLocales, usePublicLanguage } from '../lib/public-i18n';
import { PageViewTracker } from './PageViewTracker';

export function SiteLayout() {
  return <PublicLanguageProvider><SiteLayoutContent /></PublicLanguageProvider>;
}

function SiteLayoutContent() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { locale, setLocale } = usePublicLanguage();
  const shellRef = useRef<HTMLDivElement>(null);
  const staging = import.meta.env.VITE_APP_ENVIRONMENT === 'staging';

  return (
    <div className={`site-shell ${staging ? 'is-staging' : ''}`} ref={shellRef}>
      <PublicDocumentTranslator rootRef={shellRef} />
      <PageViewTracker />
      {staging && <div className="environment-banner" role="status">Sitio de prueba · Los datos no pertenecen a producción</div>}
      <header className="site-header">
        <NavLink to="/" className="brandmark" onClick={() => setMenuOpen(false)}>
          <span className="brandmark-kicker">Copa</span>
          <span className="brandmark-title">Leyendas</span>
        </NavLink>
        <button
          type="button"
          className="mobile-menu-toggle"
          aria-label={menuOpen ? 'Cerrar menu' : 'Abrir menu'}
          aria-expanded={menuOpen}
          aria-controls="site-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>
        <nav id="site-navigation" className={`site-nav ${menuOpen ? 'is-open' : ''}`} onClick={() => setMenuOpen(false)}>
          {publicSectionKeys.map((key) => (
            <NavLink key={key} to={`/secciones/${key}`} className="site-nav-link">
              {sectionMeta[key].label}
            </NavLink>
          ))}
          <NavLink to="/preguntas-frecuentes" className="site-nav-link">
            Preguntas frecuentes
          </NavLink>
          <NavLink to="/canchas" className="site-nav-link">
            {sectionMeta.canchas.label}
          </NavLink>
          <NavLink to="/agenda" className="site-nav-link">Calendario</NavLink>
          <NavLink to="/mi-copa" className="site-nav-link site-nav-link-accent">
            Mi Copa
          </NavLink>
          <label className="site-language-switcher" onClick={(event) => event.stopPropagation()}>
            <span className="site-language-label">Idioma</span>
            <select value={locale} onChange={(event) => { setLocale(event.target.value as typeof locale); setMenuOpen(false); }} aria-label="Idioma del sitio">
              {publicLocales.map((language) => <option key={language.code} value={language.code}>{language.shortLabel}</option>)}
            </select>
          </label>
          <div className="site-social-links" aria-label="Redes de Copa Leyendas">
            <a href={tournamentStory.instagramUrl} target="_blank" rel="noreferrer" aria-label="Copa Leyendas en Instagram" title="Instagram"><InstagramIcon /></a>
            <a href={tournamentStory.youtubeUrl} target="_blank" rel="noreferrer" aria-label="Entrevistas de Copa Leyendas en YouTube" title="YouTube"><YoutubeIcon /></a>
          </div>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div>
          <p className="footer-title">{tournamentStory.title}</p>
          <p>{tournamentStory.place}</p>
        </div>
        <div>
          <a href={tournamentStory.instagramUrl} target="_blank" rel="noreferrer">
            Instagram oficial
          </a>
          <a href={tournamentStory.youtubeUrl} target="_blank" rel="noreferrer">
            Entrevistas en YouTube
          </a>
        </div>
      </footer>
    </div>
  );
}

function InstagramIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4.25" /><circle className="social-icon-dot" cx="17.4" cy="6.7" r="1" /></svg>;
}

function YoutubeIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8.1a3 3 0 0 0-2.1-2.2C17.1 5.4 12 5.4 12 5.4s-5.1 0-6.9.5A3 3 0 0 0 3 8.1 31 31 0 0 0 2.6 12 31 31 0 0 0 3 15.9a3 3 0 0 0 2.1 2.2c1.8.5 6.9.5 6.9.5s5.1 0 6.9-.5a3 3 0 0 0 2.1-2.2 31 31 0 0 0 .4-3.9 31 31 0 0 0-.4-3.9Z" /><path className="social-icon-play" d="m10 9 5 3-5 3Z" /></svg>;
}
