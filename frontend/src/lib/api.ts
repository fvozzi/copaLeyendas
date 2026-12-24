import type {
  ProgramScenario, ProgramScenarioPreview,
  BackupOverview, BackupSettings, DatabaseBackup,
  AccessGrantPayload,
  AccessGrantStatusPayload,
  DashboardSummary,
  LoginResponse,
  PairRegistration,
  PostPayload,
  PublicAccessGrant,
  PublicPlayerLookup,
  PublicRegistrationPayload,
  PublicRegistrationResponse,
  PublicCurrentTournament,
  PublicProgramMapData,
  PlayerPortalDashboard, PlayerPushConfig,
  TournamentDistribution,
  RegistrationAccessGrant,
  CompleteTeamRemovalImpact,
  CuilWhatsAppPreview, CuilWhatsAppResult,
  RegistrationStatusPayload,
  ContentPost,
  Locality,
  LocalityPayload,
  Player,
  PlayerPayload,
  TournamentRosterOverview,
  TournamentRosterPayload,
  PublicTeamCuilRoster,
  Category, CategoryPayload, Court, CourtPayload, Venue, VenuePayload,
  Tournament, TournamentPayload, TournamentDetail, TournamentMatch, ZoneDetail, ZoneRegistrationPlacement, AdminUser, AdminUserPayload, CashExpense, CashExpensePayload, CashIncomePayload, CashSummary, RegistrationCashIncomePayload, TournamentScheduleSlot,
  ActivityLogPage, TournamentOperations, VenuePlayerRosterItem, ZoneMethodology,
  AnalyticsSummary,
  AdminCommunityCourt, AdminCommunityCourtDuplicatePage, AdminCommunityCourtPage, CommunityCourt, CommunityCourtCatalog, CommunityCourtPayload, CommunityCourtType, CommunityPlayerGender,
  CommunityCourtImportPreview, CommunityCourtImportResult,
  AgendaEntry, AgendaEntryPayload, AnnualAgenda, FriendlyTournamentDetail,
} from '../types';

const configuredApiUrl = import.meta.env.VITE_API_URL;
const API_URL = configuredApiUrl === 'auto'
  ? `${window.location.protocol}//${window.location.hostname}:3001/api`
  : configuredApiUrl ?? 'http://localhost:3000/api';
const TOKEN_KEY = 'copa_leyendas_token';
const USER_KEY = 'copa_leyendas_user';

export function resolveApiAssetUrl(path: string | null | undefined, apiUrl = API_URL) {
  if (!path || /^(?:https?:)?\/\//i.test(path)) return path ?? null;
  const relativePath = path.startsWith('/api/') ? path.slice('/api/'.length) : path.replace(/^\/+/, '');
  return `${apiUrl.replace(/\/+$/, '')}/${relativePath}`;
}

export function getBackups() { return request<BackupOverview>('/backups', {}, true); }
export function getActivity(params: { page?: number; pageSize?: number; level?: string; method?: string; search?: string }) { return request<ActivityLogPage>(`/activity${buildQuery(params)}`, {}, true); }
export function getAnalyticsSummary(days = 30) { return request<AnalyticsSummary>(`/analytics/summary?days=${days}`, {}, true); }
export async function recordPageView(payload: { path: string; visitorId: string; referrer?: string }) {
  const response = await fetch(`${API_URL}/public/analytics/page-view`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true });
  if (!response.ok) throw new Error('No se pudo registrar la visita.');
}
export function getPublicCourts(filters: { search?: string; country?: string; courtType?: CommunityCourtType; gender?: CommunityPlayerGender; age?: number } = {}) {
  return request<CommunityCourt[]>(`/public/court-directory${buildQuery(filters)}`);
}
export function getPublicCourtCatalog(country?: string) { return request<CommunityCourtCatalog>(`/public/court-directory/catalog${buildQuery({ country })}`); }
export function getPublicCourtDetails(ids: number[]) { return request<CommunityCourt[]>(`/public/court-directory/details${buildQuery({ ids: ids.join(',') })}`); }
export function getPublicAgenda(year?: number) { return request<AnnualAgenda[]>(`/public/agenda${buildQuery({ year })}`); }
export function getPublicFriendlyTournament(slug: string) { return request<FriendlyTournamentDetail>(`/public/agenda/friendly/${encodeURIComponent(slug)}`); }
export function getAdminAgenda() { return request<AnnualAgenda[]>('/agenda', {}, true); }
export function createAgendaCalendar(payload: { year: number; title: string; published?: boolean }) { return request<AnnualAgenda>('/agenda/calendars', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function saveAgendaEntry(payload: AgendaEntryPayload, flyer?: File | null, photos: File[] = [], id?: number) {
  const body = new FormData();
  for (const [key, value] of Object.entries(payload)) if (value !== undefined && value !== null) body.append(key, String(value));
  if (flyer) body.append('flyer', flyer, flyer.name);
  for (const photo of photos) body.append('photos', photo, photo.name);
  return request<AgendaEntry>(id ? `/agenda/entries/${id}` : '/agenda/entries', { method: id ? 'PATCH' : 'POST', body }, true);
}
export function deleteAgendaEntry(id: number) { return request<{ id: number }>(`/agenda/entries/${id}`, { method: 'DELETE' }, true); }
export function searchCommunityCourtLocation(params: { query: string; countryCode?: string }) {
  return request<{ latitude: number; longitude: number; displayName: string }>(`/public/court-directory/geocode${buildQuery(params)}`);
}
export function createPublicCourt(payload: CommunityCourtPayload, photos: File[] = [], crest?: File | null) {
  const formData = communityCourtFormData(payload, photos, crest);
  return request<CommunityCourt>('/public/court-directory', { method: 'POST', body: formData });
}
export function getAdminCommunityCourts(params: { page?: number; pageSize?: number; search?: string; country?: string; location?: 'CONFIRMED' | 'PENDING'; review?: 'PENDING' | 'REVIEWED' } = {}) {
  return request<AdminCommunityCourtPage>(`/court-directory${buildQuery(params)}`, {}, true);
}
export function getAdminCommunityCourtDuplicates(params: { page?: number; pageSize?: number; country?: string } = {}) {
  return request<AdminCommunityCourtDuplicatePage>(`/court-directory/duplicates${buildQuery(params)}`, {}, true);
}
export function mergeAdminCommunityCourtDuplicate(keepId: number, removeId: number) {
  return request<{ kept: AdminCommunityCourt; removedId: number }>('/court-directory/duplicates/merge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keepId, removeId }) }, true);
}
export function mergeHighConfidenceAdminCommunityCourtDuplicates(country?: string) {
  return request<{ mergedGroups: number; removed: number; keptIds: number[] }>('/court-directory/duplicates/merge-high-confidence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country: country || undefined }) }, true);
}
export function getAdminCommunityCourt(id: number) { return request<AdminCommunityCourt>(`/court-directory/${id}`, {}, true); }
export function confirmAndPublishAdminCommunityCourt(id: number) { return request<AdminCommunityCourt>(`/court-directory/${id}/confirm-and-publish`, { method: 'PATCH' }, true); }
export function markAdminCommunityCourtReviewed(id: number) { return request<AdminCommunityCourt>(`/court-directory/${id}/mark-reviewed`, { method: 'PATCH' }, true); }
export function previewCommunityCourtImport(file: File, coordinateOverrides: Record<string, { latitude: number; longitude: number; locationConfirmed: boolean }> = {}) {
  const formData = new FormData(); formData.append('file', file); formData.append('coordinateOverrides', JSON.stringify(coordinateOverrides));
  return request<CommunityCourtImportPreview>('/court-directory/import/preview', { method: 'POST', body: formData }, true);
}
export function confirmCommunityCourtImport(file: File, selectedRecordIds: string[], reviewRecordIds: string[], coordinateOverrides: Record<string, { latitude: number; longitude: number; locationConfirmed: boolean }> = {}) {
  const formData = new FormData(); formData.append('file', file); formData.append('selectedRecordIds', JSON.stringify(selectedRecordIds)); formData.append('reviewRecordIds', JSON.stringify(reviewRecordIds)); formData.append('coordinateOverrides', JSON.stringify(coordinateOverrides));
  return request<CommunityCourtImportResult>('/court-directory/import/confirm', { method: 'POST', body: formData }, true);
}
export function deleteAdminCommunityCourt(id: number) { return request<{ id: number }>(`/court-directory/${id}`, { method: 'DELETE' }, true); }
export function updateAdminCommunityCourt(id: number, payload: CommunityCourtPayload, active: boolean, photos: File[] = [], crest?: File | null) {
  const formData = communityCourtFormData(payload, photos, crest); formData.append('active', String(active));
  return request<AdminCommunityCourt>(`/court-directory/${id}`, { method: 'PATCH', body: formData }, true);
}

function communityCourtFormData(payload: CommunityCourtPayload, photos: File[], crest?: File | null) {
  const formData = new FormData();
  for (const [field, value] of Object.entries(payload)) {
    if (value === null || value === undefined) continue;
    formData.append(field, field === 'playerGroups' ? JSON.stringify(value) : String(value));
  }
  for (const photo of photos) formData.append('photos', photo, photo.name);
  if (crest) formData.append('crest', crest, crest.name);
  return formData;
}
export function updateBackupSettings(settings: BackupSettings) { return request<BackupOverview>('/backups/settings', { method: 'PATCH', body: JSON.stringify(settings) }, true); }
export function createBackup() { return request<{ id: number; status: 'RUNNING' }>('/backups', { method: 'POST' }, true); }
export async function downloadBackup(backup: DatabaseBackup) {
  const token = getToken();
  const response = await fetch(`${API_URL}/backups/${backup.id}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(await readError(response));
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url; link.download = backup.fileName ?? `copa-leyendas-${backup.id}.dump`;
  document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getToken() {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser() {
  const raw = window.localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function storeSession(payload: LoginResponse) {
  window.localStorage.setItem(TOKEN_KEY, payload.accessToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(payload.user));
}

export function clearSession() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

function buildQuery(params: Record<string, string | number | boolean | undefined>) {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === '') {
      return;
    }

    searchParams.set(key, String(value));
  });

  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

async function readError(response: Response) {
  const body = await response.text();

  if (!body.trim()) {
    return 'Request failed';
  }

  try {
    const parsed = JSON.parse(body) as { message?: string | string[]; requestId?: string };
    if (Array.isArray(parsed.message)) {
      return parsed.message.join('\n');
    }
    const message = parsed.message ?? body;
    return parsed.requestId ? `${message} (código ${parsed.requestId.slice(0, 8)})` : message;
  } catch {
    if (response.status === 504) return 'El servidor tardó demasiado en responder. Probá nuevamente.';
    if (response.headers.get('content-type')?.includes('text/html') || /^\s*</.test(body)) return `Error del servidor (${response.status}).`;
    return body;
  }
}

async function request<T>(path: string, init: RequestInit = {}, requireAuth = false): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};

  if (init.body && !(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (requireAuth && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    cache: 'no-store',
    headers,
  });

  if (!response.ok) {
    if (response.status === 401 && requireAuth) {
      clearSession();
    }

    throw new Error(await readError(response));
  }

  if (response.status === 204) {
    return null as T;
  }

  return response.json() as Promise<T>;
}

export function login(email: string, password: string) {
  return request<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function requestPasswordReset(email: string) {
  return request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
}

export function resetPassword(token: string, password: string) {
  return request<{ message: string }>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
}

export function getCurrentUser() {
  return request<LoginResponse['user']>('/auth/me', {}, true);
}

export function getUsers() { return request<AdminUser[]>('/users', {}, true); }
export function createUser(payload: AdminUserPayload) { return request<AdminUser>('/users', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateUser(id: number, payload: AdminUserPayload) { return request<AdminUser>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function deleteUser(id: number) { return request<{ success: boolean }>(`/users/${id}`, { method: 'DELETE' }, true); }

export function getPublicPosts(params?: { section?: string; featured?: boolean }) {
  return request<ContentPost[]>(
    `/public/posts${buildQuery({
      section: params?.section,
      featured: params?.featured,
    })}`,
  );
}

export function getPublicPostBySlug(slug: string) {
  return request<ContentPost>(`/public/posts/${slug}`);
}

export function getPublicRegistrationAccess(token: string) {
  return request<PublicAccessGrant>(`/public/registrations/access/${encodeURIComponent(token)}`);
}

export function getPublicRegistrationPlayer(token: string, dni: string) {
  return request<PublicPlayerLookup>(`/public/registrations/access/${encodeURIComponent(token)}/player`, {
    method: 'POST', body: JSON.stringify({ dni }),
  });
}

export function getPublicTeamCuilRoster(token: string) {
  return request<PublicTeamCuilRoster>(`/public/registrations/cuil/${encodeURIComponent(token)}`);
}

export function updatePublicTeamCuilRoster(token: string, players: { playerId: number; cuil: string }[]) {
  return request<{ success: boolean }>(`/public/registrations/cuil/${encodeURIComponent(token)}`, {
    method: 'POST', body: JSON.stringify({ players }),
  });
}

export function getPublicCurrentTournament() {
  return request<PublicCurrentTournament>('/public/tournaments/current');
}

export function getPublicProgramMap() {
  return request<PublicProgramMapData>('/public/tournaments/current/map');
}

export function getPlayerPortal(documentNumber: string) {
  return request<PlayerPortalDashboard>('/public/tournaments/current/player', {
    method: 'POST', body: JSON.stringify({ documentNumber }),
  });
}

export function getPlayerPortalPreview(tournamentId: number, documentNumber: string) {
  return request<PlayerPortalDashboard>(`/tournaments/${tournamentId}/player-portal/preview`, {
    method: 'POST', body: JSON.stringify({ documentNumber }),
  }, true);
}

export function getPlayerPushConfig() {
  return request<PlayerPushConfig>('/public/tournaments/player/push-config');
}

export function subscribePlayerPush(documentNumber: string, subscription: PushSubscriptionJSON) {
  return request<{ subscribed: true }>('/public/tournaments/player/push-subscriptions', {
    method: 'POST', body: JSON.stringify({ documentNumber, endpoint: subscription.endpoint, keys: subscription.keys }),
  });
}

export function subscribePlayerPreviewPush(tournamentId: number, documentNumber: string, subscription: PushSubscriptionJSON) {
  return request<{ subscribed: true }>(`/tournaments/${tournamentId}/player-portal/push-subscriptions`, {
    method: 'POST', body: JSON.stringify({ documentNumber, endpoint: subscription.endpoint, keys: subscription.keys }),
  }, true);
}

export function sendPlayerPreviewTestNotification(tournamentId: number, documentNumber: string) {
  return request<{ sent: number }>(`/tournaments/${tournamentId}/player-portal/test-notification`, {
    method: 'POST', body: JSON.stringify({ documentNumber }),
  }, true);
}

export function unsubscribePlayerPush(endpoint: string) {
  return request<{ subscribed: false }>('/public/tournaments/player/push-subscriptions', {
    method: 'DELETE', body: JSON.stringify({ endpoint }),
  });
}

export function createPublicRegistration(payload: PublicRegistrationPayload) {
  const formData = new FormData();
  formData.set('accessToken', payload.accessToken);
  formData.set('heardAboutSource', payload.heardAboutSource);
  if (payload.heardAboutOtherText) {
    formData.set('heardAboutOtherText', payload.heardAboutOtherText);
  }
  formData.set('tournamentAvailabilityConfirmed', String(payload.tournamentAvailabilityConfirmed));
  formData.set('representingText', payload.representingText);
  if (payload.contactEmail) {
    formData.set('contactEmail', payload.contactEmail);
  }
  formData.set('playerOneName', payload.playerOneName);
  formData.set('playerOneSex', payload.playerOneSex);
  if (payload.playerOneId) formData.set('playerOneId', String(payload.playerOneId));
  formData.set('playerOneDni', payload.playerOneDni);
  formData.set('playerOneCountry', payload.playerOneCountry);
  if (payload.playerOneCuil) formData.set('playerOneCuil', payload.playerOneCuil);
  formData.set('playerOneBirthDate', payload.playerOneBirthDate);
  formData.set('playerOnePhone', payload.playerOnePhone);
  if (payload.playerOneInstagram) {
    formData.set('playerOneInstagram', payload.playerOneInstagram);
  }
  formData.set('playerOneShirtSize', payload.playerOneShirtSize);
  formData.set('playerOneHasCommercialAgreement', String(payload.playerOneHasCommercialAgreement));
  if (payload.playerOneCommercialAgreementDetails) formData.set('playerOneCommercialAgreementDetails', payload.playerOneCommercialAgreementDetails);
  formData.set('playerTwoName', payload.playerTwoName);
  formData.set('playerTwoSex', payload.playerTwoSex);
  if (payload.playerTwoId) formData.set('playerTwoId', String(payload.playerTwoId));
  formData.set('playerTwoDni', payload.playerTwoDni);
  formData.set('playerTwoCountry', payload.playerTwoCountry);
  if (payload.playerTwoCuil) formData.set('playerTwoCuil', payload.playerTwoCuil);
  formData.set('playerTwoBirthDate', payload.playerTwoBirthDate);
  formData.set('playerTwoPhone', payload.playerTwoPhone);
  if (payload.playerTwoInstagram) {
    formData.set('playerTwoInstagram', payload.playerTwoInstagram);
  }
  formData.set('playerTwoShirtSize', payload.playerTwoShirtSize);
  formData.set('playerTwoHasCommercialAgreement', String(payload.playerTwoHasCommercialAgreement));
  if (payload.playerTwoCommercialAgreementDetails) formData.set('playerTwoCommercialAgreementDetails', payload.playerTwoCommercialAgreementDetails);
  if (payload.playerThreeName) {
    formData.set('playerThreeName', payload.playerThreeName);
    if (payload.playerThreeSex) formData.set('playerThreeSex', payload.playerThreeSex);
  }
  if (payload.playerThreeId) formData.set('playerThreeId', String(payload.playerThreeId));
  if (payload.playerThreeDni) {
    formData.set('playerThreeDni', payload.playerThreeDni);
  }
  if (payload.playerThreeCountry) formData.set('playerThreeCountry', payload.playerThreeCountry);
  if (payload.playerThreeCuil) formData.set('playerThreeCuil', payload.playerThreeCuil);
  if (payload.playerThreeBirthDate) {
    formData.set('playerThreeBirthDate', payload.playerThreeBirthDate);
  }
  if (payload.playerThreePhone) {
    formData.set('playerThreePhone', payload.playerThreePhone);
  }
  if (payload.playerThreeInstagram) {
    formData.set('playerThreeInstagram', payload.playerThreeInstagram);
  }
  if (payload.playerThreeShirtSize) {
    formData.set('playerThreeShirtSize', payload.playerThreeShirtSize);
  }
  if (payload.playerThreeName) {
    formData.set('playerThreeHasCommercialAgreement', String(payload.playerThreeHasCommercialAgreement ?? false));
    if (payload.playerThreeCommercialAgreementDetails) formData.set('playerThreeCommercialAgreementDetails', payload.playerThreeCommercialAgreementDetails);
  }
  if (payload.paymentProof) {
    formData.set('paymentProof', payload.paymentProof);
  }
  if (payload.playerOnePhoto) formData.set('playerOnePhoto', payload.playerOnePhoto);
  if (payload.playerTwoPhoto) formData.set('playerTwoPhoto', payload.playerTwoPhoto);
  if (payload.playerThreePhoto) formData.set('playerThreePhoto', payload.playerThreePhoto);

  return request<PublicRegistrationResponse>('/public/registrations', {
    method: 'POST',
    body: formData,
  });
}

export function getDashboardSummary() {
  return request<DashboardSummary>('/dashboard/summary', {}, true);
}

export async function downloadShirtProjection() {
  const token = getToken();
  const response = await fetch(`${API_URL}/dashboard/shirts/projection.xlsx`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(await readError(response));
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'proyeccion-camisetas-200.xlsx';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getCash() { return request<CashSummary>('/cash', {}, true); }
export function updateCashFee(feePerPlayer: number) { return request<{ id: number; feePerPlayer: number }>('/cash/fee', { method: 'PATCH', body: JSON.stringify({ feePerPlayer }) }, true); }
export function createCashIncome(payload: CashIncomePayload) { return request<{ id: number }>('/cash/incomes', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateCashIncome(id: number, payload: Partial<CashIncomePayload>) { return request<{ id: number }>(`/cash/incomes/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function updateRegistrationCashIncome(id: number, payload: RegistrationCashIncomePayload) { return request<{ id: number }>(`/cash/registration-incomes/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function deleteCashIncome(id: number) { return request<{ success: boolean }>(`/cash/incomes/${id}`, { method: 'DELETE' }, true); }
export function createCashExpense(payload: CashExpensePayload) { return request<CashExpense>('/cash/expenses', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateCashExpense(id: number, payload: Partial<CashExpensePayload>) { return request<CashExpense>(`/cash/expenses/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function deleteCashExpense(id: number) { return request<{ success: boolean }>(`/cash/expenses/${id}`, { method: 'DELETE' }, true); }

export function getAdminPosts(params?: {
  section?: string;
  published?: boolean;
  search?: string;
}) {
  return request<ContentPost[]>(
    `/posts${buildQuery({
      section: params?.section,
      published: params?.published,
      search: params?.search,
    })}`,
    {},
    true,
  );
}

export function getAdminPost(id: number) {
  return request<ContentPost>(`/posts/${id}`, {}, true);
}

export function createPost(payload: PostPayload) {
  return request<ContentPost>(
    '/posts',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true,
  );
}

export function updatePost(id: number, payload: PostPayload) {
  return request<ContentPost>(
    `/posts/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    true,
  );
}

export function deletePost(id: number) {
  return request<{ success: boolean }>(`/posts/${id}`, { method: 'DELETE' }, true);
}

export function getLocalities(search?: string) {
  return request<Locality[]>(`/localities${buildQuery({ search })}`, {}, true);
}

export function getCategories() { return request<Category[]>('/categories', {}, true); }
export function createCategory(payload: CategoryPayload) { return request<Category>('/categories', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateCategory(id: number, payload: Partial<CategoryPayload>) { return request<Category>(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function deleteCategory(id: number) { return request<{ success: boolean }>(`/categories/${id}`, { method: 'DELETE' }, true); }
export function getCourts(search?: string) { return request<Court[]>(`/courts${buildQuery({ search })}`, {}, true); }
export function createCourt(payload: CourtPayload) { return request<Court>('/courts', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateCourt(id: number, payload: CourtPayload) { return request<Court>(`/courts/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function deleteCourt(id: number) { return request<{ success: boolean }>(`/courts/${id}`, { method: 'DELETE' }, true); }
export function getVenues() { return request<Venue[]>('/courts/venues', {}, true); }
export function createVenue(payload: VenuePayload) { return request<Venue>('/courts/venues', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateVenue(id: number, payload: VenuePayload) { return request<Venue>(`/courts/venues/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function updateVenueLeaders(id: number, userIds: number[]) { return request<Venue>(`/courts/venues/${id}/leaders`, { method: 'PUT', body: JSON.stringify({ userIds }) }, true); }
export function deleteVenue(id: number) { return request<{ success: boolean }>(`/courts/venues/${id}`, { method: 'DELETE' }, true); }
export function getTournaments() { return request<Tournament[]>('/tournaments', {}, true); }
export function deleteTournament(id: number) { return request<{ success: true; teams: number; registrations: number; players: number }>(`/tournaments/${id}`, { method: 'DELETE' }, true); }
export function createTournament(payload: TournamentPayload) { return request<Tournament>('/tournaments', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateTournament(id: number, payload: TournamentPayload) { return request<Tournament>(`/tournaments/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function getTournament(id: number) { return request<TournamentDetail>(`/tournaments/${id}`, {}, true); }
export function addTournamentCategory(id: number, payload: { categoryId: number; pointsPerSet: number; setsToWin: number; zoneSize: number; zoneCount: number | null }) { return request(`/tournaments/${id}/categories`, { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateTournamentCategory(id: number, payload: { pointsPerSet: number; setsToWin: number; zoneSize: number; zoneCount: number | null }) { return request(`/tournaments/categories/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function createTournamentZone(payload: { tournamentCategoryId: number; venueId: number; name: string; capacity: number }) { return request('/tournaments/zones', { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateTournamentZone(id: number, payload: { name: string; venueId: number; capacity: number }) { return request(`/tournaments/zones/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function deleteTournamentZone(id: number) { return request<{ success: boolean }>(`/tournaments/zones/${id}`, { method: 'DELETE' }, true); }
export function divideTournamentZones(id: number) { return request(`/tournaments/categories/${id}/divide-zones`, { method: 'POST' }, true); }
export function getTournamentDistribution(id: number) { return request<TournamentDistribution>(`/tournaments/${id}/distribution`, {}, true); }
export function setTournamentDistributionVenue(id: number, tournamentCategoryId: number, zoneIndex: number, venueId: number) { return request<TournamentDistribution>(`/tournaments/${id}/distribution/venue`, { method: 'PATCH', body: JSON.stringify({ tournamentCategoryId, zoneIndex, venueId }) }, true); }
export function setTournamentDistributionLayout(id: number, tournamentCategoryId: number, capacities: number[] | null, plannedTeamCount: number, methodology: ZoneMethodology, qualifiersPerZone: number, crossVenueSemifinals: boolean) { return request<TournamentDistribution>(`/tournaments/${id}/distribution/layout`, { method: 'PATCH', body: JSON.stringify({ tournamentCategoryId, capacities, plannedTeamCount, methodology, qualifiersPerZone, crossVenueSemifinals }) }, true); }
export function applyTournamentDistribution(id: number, baseVersion: string, resetProgram = false) { return request<TournamentDistribution>(`/tournaments/${id}/distribution/apply`, { method: 'POST', body: JSON.stringify({ baseVersion, resetProgram }) }, true); }
export function setTournamentAttendance(id: number, registrationId: number, present: boolean) { return request<TournamentDistribution>(`/tournaments/${id}/attendance/${registrationId}`, { method: 'PATCH', body: JSON.stringify({ present }) }, true); }
export function getTournamentScheduleGrid(id: number) { return request<TournamentScheduleSlot[]>(`/tournaments/${id}/schedule-grid`, {}, true); }
export async function downloadTournamentVenueWorksheet(tournamentId: number, venueId: number, venueName: string) {
  const token = getToken();
  const response = await fetch(`${API_URL}/tournaments/${tournamentId}/venues/${venueId}/worksheet.pdf`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(await readError(response));
  const url = URL.createObjectURL(await response.blob());
  const safeVenue = venueName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'sede';
  const link = document.createElement('a');
  link.href = url; link.download = `planilla-a3-${safeVenue}.pdf`;
  document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function downloadTournamentVenuePlayers(tournamentId: number, venueId: number, venueName: string) {
  const token = getToken();
  const response = await fetch(`${API_URL}/tournaments/${tournamentId}/venues/${venueId}/players.xlsx`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(await readError(response));
  const url = URL.createObjectURL(await response.blob());
  const safeVenue = venueName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'sede';
  const link = document.createElement('a');
  link.href = url; link.download = `jugadoras-${safeVenue}.xlsx`;
  document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function redistributeTournamentCourts(id: number) { return request<TournamentScheduleSlot[]>(`/tournaments/${id}/redistribute-courts`, { method: 'POST' }, true); }
export function previewProgramScenario(id: number, payload: ProgramScenario) { return request<ProgramScenarioPreview>(`/tournaments/${id}/program-scenario/preview`, { method: 'POST', body: JSON.stringify(payload) }, true); }
export function applyProgramScenario(id: number, payload: ProgramScenario) { return request<ProgramScenarioPreview>(`/tournaments/${id}/program-scenario/apply`, { method: 'POST', body: JSON.stringify(payload) }, true); }
export function updateTournamentScheduleSlot(id: number, payload: { scheduledAt?: string | null; courtId?: number | null }) { return request<TournamentScheduleSlot>(`/tournaments/schedule-slots/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true); }
export function getZoneMatches(id: number) { return request<TournamentMatch[]>(`/tournaments/zones/${id}/matches`, {}, true); }
export function generateZoneFixture(id: number) { return request<TournamentMatch[]>(`/tournaments/zones/${id}/fixture`, { method: 'POST' }, true); }
export function getTournamentOperations(tournamentId?: number) { return request<TournamentOperations>(`/tournaments/operations${tournamentId ? `?tournamentId=${tournamentId}` : ''}`, {}, true); }
export function getTournamentOperationPlayers(tournamentId?: number) { return request<VenuePlayerRosterItem[]>(`/tournaments/operations/players${tournamentId ? `?tournamentId=${tournamentId}` : ''}`, {}, true); }
async function prepareMatchPhoto(photo: File) {
  if (photo.size < 512 * 1024) return photo;
  try {
    const resized = await optimizePhoto(photo, 1920, 'image/jpeg');
    return resized.size < photo.size ? resized : photo;
  } catch {
    return photo;
  }
}

export async function startMatch(id: number, photo: File) {
  const form = new FormData();
  form.set('photo', await prepareMatchPhoto(photo));
  return request<TournamentMatch>(`/tournaments/matches/${id}/start`, { method: 'POST', body: form, signal: AbortSignal.timeout(45000) }, true);
}
export function cancelMatchStart(id: number) {
  return request<TournamentMatch>(`/tournaments/matches/${id}/start`, { method: 'DELETE' }, true);
}
export async function replaceMatchPhoto(id: number, photo: File) {
  const form = new FormData();
  form.set('photo', await prepareMatchPhoto(photo));
  return request<TournamentMatch>(`/tournaments/matches/${id}/photo`, { method: 'POST', body: form }, true);
}
export async function saveMatchResult(id: number, homeScore: number, awayScore: number, photo?: File) {
  if (!photo) return request<TournamentMatch>(`/tournaments/matches/${id}/result`, { method: 'POST', body: JSON.stringify({ homeScore, awayScore }) }, true);
  const form = new FormData();
  form.set('homeScore', String(homeScore));
  form.set('awayScore', String(awayScore));
  form.set('photo', await prepareMatchPhoto(photo));
  return request<TournamentMatch>(`/tournaments/matches/${id}/result`, { method: 'POST', body: form }, true);
}
export function matchResultPhotoUrl(id: number, apiUrl = API_URL) {
  return resolveApiAssetUrl(`/api/public/tournaments/matches/${id}/photo`, apiUrl)!;
}
export function matchCleanPhotoUrl(id: number, apiUrl = API_URL) {
  return resolveApiAssetUrl(`/api/public/tournaments/matches/${id}/clean-photo?layout=top-v2`, apiUrl)!;
}
export function openMatchResultPhoto(id: number) {
  window.open(matchResultPhotoUrl(id), '_blank', 'noopener,noreferrer');
}
export function openMatchCleanPhoto(id: number) {
  window.open(matchCleanPhotoUrl(id), '_blank', 'noopener,noreferrer');
}
export function updateMatchSchedule(id: number, scheduledAt: string) { return request<TournamentMatch>(`/tournaments/matches/${id}/schedule`, { method: 'PATCH', body: JSON.stringify({ scheduledAt }) }, true); }
export function getZone(id: number) { return request<ZoneDetail>(`/tournaments/zones/${id}`, {}, true); }
export function getAvailableZoneRegistrations(categoryId: number) { return request<PairRegistration[]>(`/tournaments/categories/${categoryId}/registrations`, {}, true); }
export function getZoneRegistrationPlacements(categoryId: number) { return request<ZoneRegistrationPlacement[]>(`/tournaments/categories/${categoryId}/registration-placements`, {}, true); }
export function addZoneEntry(zoneId: number, registrationId: number) { return request(`/tournaments/zones/${zoneId}/entries`, { method: 'POST', body: JSON.stringify({ registrationId }) }, true); }
export function assignZonePlace(zoneId: number, seed: number, team: number | { registrationId: number | null; localityId: number }) {
  const payload = typeof team === 'number' ? { registrationId: team } : team;
  return request(`/tournaments/zones/${zoneId}/places/${seed}`, { method: 'PATCH', body: JSON.stringify(payload) }, true);
}
export function setZoneEntryLocked(zoneId: number, entryId: number, locked: boolean) { return request(`/tournaments/zones/${zoneId}/entries/${entryId}/lock`, { method: 'PATCH', body: JSON.stringify({ locked }) }, true); }

export async function getPlayerPhoto(id: number) {
  const token = getToken();
  const response = await fetch(`${API_URL}/players/${id}/photo`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(await readError(response));
  return response.blob();
}

export function createLocality(payload: LocalityPayload) {
  return request<Locality>('/localities', { method: 'POST', body: JSON.stringify(payload) }, true);
}

export function updateLocality(id: number, payload: LocalityPayload) {
  return request<Locality>(`/localities/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true);
}

export function deleteLocality(id: number) {
  return request<{ success: boolean }>(`/localities/${id}`, { method: 'DELETE' }, true);
}

export function getPlayers(search?: string, tournamentId?: number) {
  return request<Player[]>(`/players${buildQuery({ search, tournamentId })}`, {}, true);
}

export function getTournamentRosters(tournamentId: number) {
  return request<TournamentRosterOverview>(`/players/tournament-rosters/overview${buildQuery({ tournamentId })}`, {}, true);
}

export function saveTournamentRoster(payload: TournamentRosterPayload) {
  return request<TournamentRosterOverview>('/players/tournament-rosters', { method: 'POST', body: JSON.stringify(payload) }, true);
}

export async function downloadPlayersExport(kind: 'full' | 'insurance') {
  const token = getToken();
  const response = await fetch(`${API_URL}/players/export/${kind}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(await readError(response));
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = kind === 'insurance' ? 'jugadores-seguro.csv' : 'jugadores-completo.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export function createPlayer(payload: PlayerPayload) {
  return request<Player>('/players', { method: 'POST', body: JSON.stringify(payload) }, true);
}

export function updatePlayer(id: number, payload: PlayerPayload) {
  return request<Player>(`/players/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true);
}

export function deletePlayer(id: number) {
  return request<{ success: boolean }>(`/players/${id}`, { method: 'DELETE' }, true);
}

export function getRegistrations(params?: {
  tournamentId?: number;
  categoryId?: number;
  status?: string;
  search?: string;
}) {
  return request<PairRegistration[]>(
    `/registrations${buildQuery({
      tournamentId: params?.tournamentId,
      categoryId: params?.categoryId,
      status: params?.status,
      search: params?.search,
    })}`,
    {},
    true,
  );
}

export function updateRegistrationStatus(id: number, payload: RegistrationStatusPayload) {
  return request<PairRegistration>(
    `/registrations/${id}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    true,
  );
}

export function deleteRegistration(id: number) {
  return request<{ success: boolean }>(`/registrations/${id}`, { method: 'DELETE' }, true);
}

export function getAccessGrants(params?: {
  tournamentId?: number;
  categoryId?: number;
  status?: string;
  search?: string;
}) {
  return request<RegistrationAccessGrant[]>(
    `/registrations/access-grants${buildQuery({
      tournamentId: params?.tournamentId,
      categoryId: params?.categoryId,
      status: params?.status,
      search: params?.search,
    })}`,
    {},
    true,
  );
}

export function createAccessGrant(payload: AccessGrantPayload) {
  return request<RegistrationAccessGrant>(
    '/registrations/access-grants',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true,
  );
}

export function updateAccessGrantStatus(id: number, payload: AccessGrantStatusPayload) {
  return request<RegistrationAccessGrant>(
    `/registrations/access-grants/${id}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    true,
  );
}

export function deleteAccessGrant(id: number) {
  return request<{ success: boolean }>(`/registrations/access-grants/${id}`, { method: 'DELETE' }, true);
}

export function getCompleteTeamRemovalImpact(id: number) {
  return request<CompleteTeamRemovalImpact>(`/registrations/access-grants/${id}/complete-removal-impact`, {}, true);
}

export function deleteCompleteTeam(id: number) {
  return request<{ success: boolean } & CompleteTeamRemovalImpact>(`/registrations/access-grants/${id}/complete`, { method: 'DELETE' }, true);
}

export function sendAccessGrantTokenByWhatsApp(id: number) {
  return request<{ success: boolean; messageId: string; whatsappSentAt: string; contactName: string; contactPhone: string }>(
    `/registrations/access-grants/${id}/send-whatsapp`,
    { method: 'POST', body: JSON.stringify({ siteUrl: window.location.origin }) },
    true,
  );
}

export function sendAccessGrantCuilRequestByWhatsApp(id: number) {
  return request<{ success: boolean; messageId: string; contactName: string; contactPhone: string; teamName: string }>(
    `/registrations/access-grants/${id}/send-cuil-whatsapp`,
    { method: 'POST', body: JSON.stringify({ siteUrl: window.location.origin }) },
    true,
  );
}

export function getCuilWhatsAppPreview() {
  return request<CuilWhatsAppPreview>('/registrations/access-grants/cuil-whatsapp/preview', {}, true);
}

export function sendPendingCuilRequests() {
  return request<CuilWhatsAppResult>('/registrations/access-grants/cuil-whatsapp/send', {
    method: 'POST', body: JSON.stringify({ siteUrl: window.location.origin }),
  }, true);
}

export function getPaymentProofUrl(id: number) {
  return `${API_URL}/registrations/${id}/payment-proof`;
}

export async function openRegistrationPaymentProof(id: number, paymentId?: number) {
  const token = getToken();
  const response = await fetch(paymentId === undefined ? getPaymentProofUrl(id) : `${API_URL}/registrations/${id}/payment-proofs/${paymentId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  window.open(objectUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 60_000);
}
import { optimizePhoto } from './optimize-photo';
