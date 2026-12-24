import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';

export function AdminLayout() {
  const { user, logout } = useAuth();
  const isDirector = user?.role === 'DIRECTOR';
  const staging = import.meta.env.VITE_APP_ENVIRONMENT === 'staging';
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${menuOpen ? 'is-open' : ''}`}>
        <div className="admin-sidebar-header">
          <div>
          <p className="sidebar-kicker">{staging ? 'Sitio de prueba' : isDirector ? 'Dirección del Torneo' : 'Líder de sede'}</p>
          <h1>Copa Leyendas</h1>
          <p className="sidebar-user">{user?.name}</p>
          </div>
          <button type="button" className="admin-menu-toggle" aria-label={menuOpen ? 'Cerrar menu' : 'Abrir menu'} aria-expanded={menuOpen} aria-controls="admin-navigation" onClick={() => setMenuOpen((open) => !open)}>
            <span />
            <span />
            <span />
          </button>
        </div>
        <nav id="admin-navigation" className="admin-nav" onClick={() => setMenuOpen(false)}>
          <NavLink to="/app" end className="admin-nav-link">Resumen</NavLink>
          <NavLink to="/app/resultados" className="admin-nav-link">Cargar resultados</NavLink>
          {isDirector && <>
            <div className="admin-nav-group" role="group" aria-label="Competencia">
              <h2>Competencia</h2>
              <NavLink to="/app/torneos" className="admin-nav-link">Torneos</NavLink>
              <NavLink to="/app/distribucion" className="admin-nav-link">Armado de zonas</NavLink>
              <NavLink to="/app/programa" className="admin-nav-link">Programación</NavLink>
            </div>
            <div className="admin-nav-group" role="group" aria-label="Inscripciones">
              <h2>Inscripciones</h2>
              <NavLink to="/app/inscripciones" className="admin-nav-link">Inscripciones</NavLink>
              <NavLink to="/app/equipos-categorias" className="admin-nav-link">Equipos por categoría</NavLink>
              <NavLink to="/app/jugadoras" className="admin-nav-link">Jugadores/as</NavLink>
              <NavLink to="/app/caja" className="admin-nav-link">Caja</NavLink>
            </div>
            <div className="admin-nav-group" role="group" aria-label="Organización">
              <h2>Organización</h2>
              <NavLink to="/app/categorias" className="admin-nav-link">Categorías</NavLink>
              <NavLink to="/app/localidades" className="admin-nav-link">Localidades</NavLink>
              <NavLink to="/app/canchas" end className="admin-nav-link">Sedes</NavLink>
              <NavLink to="/app/canchas/internas" className="admin-nav-link">Canchas del torneo</NavLink>
            </div>
            <div className="admin-nav-group" role="group" aria-label="Sitio público">
              <h2>Sitio público</h2>
              <NavLink to="/app/contenidos" className="admin-nav-link">Contenidos</NavLink>
              <NavLink to="/app/agenda" className="admin-nav-link">Calendario anual</NavLink>
              <NavLink to="/app/directorio-canchas" className="admin-nav-link">Directorio de canchas</NavLink>
            </div>
            <div className="admin-nav-group" role="group" aria-label="Administración">
              <h2>Administración</h2>
              <NavLink to="/app/estadisticas" className="admin-nav-link">Estadísticas</NavLink>
              <NavLink to="/app/actividad" className="admin-nav-link">Actividad</NavLink>
              <NavLink to="/app/usuarios" className="admin-nav-link">Usuarios</NavLink>
              <NavLink to="/app/backups" className="admin-nav-link">Backups</NavLink>
            </div>
          </>}
          <NavLink to="/" className="admin-nav-link">Ver sitio</NavLink>
        </nav>
        <button type="button" className="ghost-button admin-logout" onClick={logout}>
          Cerrar sesion
        </button>
      </aside>
      <div className="admin-content">
        {staging && <div className="environment-banner" role="status">Sitio de prueba · Base y archivos aislados de producción</div>}
        <Outlet />
      </div>
    </div>
  );
}
