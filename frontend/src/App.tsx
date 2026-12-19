import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/AdminLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { SiteLayout } from './components/SiteLayout';
import { AuthProvider } from './lib/auth';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminBackupsPage } from './pages/AdminBackupsPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminPostEditorPage } from './pages/AdminPostEditorPage';
import { AdminPostsPage } from './pages/AdminPostsPage';
import { AdminRegistrationsPage } from './pages/AdminRegistrationsPage';
import { AdminPlayersPage } from './pages/AdminPlayersPage';
import { AdminTournamentRostersPage } from './pages/AdminTournamentRostersPage';
import { AdminLocalitiesPage } from './pages/AdminLocalitiesPage';
import { AdminCategoriesPage } from './pages/AdminCategoriesPage';
import { AdminCourtsPage } from './pages/AdminCourtsPage';
import { AdminTournamentsPage } from './pages/AdminTournamentsPage';
import { AdminTournamentDetailPage } from './pages/AdminTournamentDetailPage';
import { AdminZonePage } from './pages/AdminZonePage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminCashPage } from './pages/AdminCashPage';
import { AdminProgramPage } from './pages/AdminProgramPage';
import { AdminPlayingCourtsPage } from './pages/AdminPlayingCourtsPage';
import { AdminActivityPage } from './pages/AdminActivityPage';
import { HomePage } from './pages/HomePage';
import { PostPage } from './pages/PostPage';
import { RegistrationPage } from './pages/RegistrationPage';
import { SectionPage } from './pages/SectionPage';
import { TournamentEditionPage } from './pages/TournamentEditionPage';
import { AdminResultsPage } from './pages/AdminResultsPage';
import { AdminDistributionPage } from './pages/AdminDistributionPage';
import { TeamCuilPage } from './pages/TeamCuilPage';
import { FaqPage } from './pages/FaqPage';
import { AdminAnalyticsPage } from './pages/AdminAnalyticsPage';
import { AdminCommunityCourtsPage } from './pages/AdminCommunityCourtsPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { MyCopaPage } from './pages/MyCopaPage';
import { AgendaPage } from './pages/AgendaPage';
import { FriendlyTournamentPage } from './pages/FriendlyTournamentPage';
import { AdminAgendaPage } from './pages/AdminAgendaPage';

const CourtsDirectoryPage = lazy(() => import('./pages/CourtsDirectoryPage').then((module) => ({ default: module.CourtsDirectoryPage })));
const CourtSubmissionPage = lazy(() => import('./pages/CourtSubmissionPage').then((module) => ({ default: module.CourtSubmissionPage })));
const AdminCommunityCourtEditorPage = lazy(() => import('./pages/CourtSubmissionPage').then((module) => ({ default: module.AdminCommunityCourtEditorPage })));

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<SiteLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/secciones/:section" element={<SectionPage />} />
            <Route path="/preguntas-frecuentes" element={<FaqPage />} />
            <Route path="/museo-pelotari" element={<Navigate to="/secciones/historias" replace />} />
            <Route path="/torneos/:edition" element={<TournamentEditionPage />} />
            <Route path="/post/:slug" element={<PostPage />} />
            <Route path="/inscripcion" element={<RegistrationPage />} />
            <Route path="/cuil" element={<TeamCuilPage />} />
            <Route path="/mi-copa" element={<MyCopaPage />} />
            <Route path="/agenda" element={<AgendaPage />} />
            <Route path="/torneos-amigos/:slug" element={<FriendlyTournamentPage />} />
            <Route path="/canchas" element={<Suspense fallback={<div className="inline-state">Cargando mapa de canchas...</div>}><CourtsDirectoryPage /></Suspense>} />
            <Route path="/canchas/nueva" element={<Suspense fallback={<div className="inline-state">Cargando formulario...</div>}><CourtSubmissionPage /></Suspense>} />
          </Route>
          <Route path="/app/login" element={<AdminLoginPage />} />
          <Route path="/app/olvide-password" element={<ForgotPasswordPage />} />
          <Route path="/app/restablecer-password" element={<ResetPasswordPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/app" element={<AdminLayout />}>
              <Route index element={<AdminDashboardPage />} />
              <Route path="contenidos" element={<AdminPostsPage />} />
              <Route path="agenda" element={<AdminAgendaPage />} />
              <Route path="contenidos/nuevo" element={<AdminPostEditorPage />} />
              <Route path="contenidos/:id" element={<AdminPostEditorPage />} />
              <Route path="inscripciones" element={<AdminRegistrationsPage />} />
              <Route path="caja" element={<AdminCashPage />} />
              <Route path="jugadoras" element={<AdminPlayersPage />} />
              <Route path="equipos-categorias" element={<AdminTournamentRostersPage />} />
              <Route path="localidades" element={<AdminLocalitiesPage />} />
              <Route path="categorias" element={<AdminCategoriesPage />} />
              <Route path="canchas" element={<AdminCourtsPage />} />
              <Route path="canchas/internas" element={<AdminPlayingCourtsPage />} />
              <Route path="directorio-canchas" element={<AdminCommunityCourtsPage />} />
              <Route path="directorio-canchas/:id/editar" element={<Suspense fallback={<div className="inline-state">Cargando cancha...</div>}><AdminCommunityCourtEditorPage /></Suspense>} />
              <Route path="torneos" element={<AdminTournamentsPage />} />
              <Route path="torneos/:id" element={<AdminTournamentDetailPage />} />
              <Route path="distribucion" element={<AdminDistributionPage />} />
              <Route path="programa" element={<AdminProgramPage />} />
              <Route path="resultados" element={<AdminResultsPage />} />
              <Route path="zonas/:id" element={<AdminZonePage />} />
              <Route path="usuarios" element={<AdminUsersPage />} />
              <Route path="backups" element={<AdminBackupsPage />} />
              <Route path="actividad" element={<AdminActivityPage />} />
              <Route path="estadisticas" element={<AdminAnalyticsPage />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
