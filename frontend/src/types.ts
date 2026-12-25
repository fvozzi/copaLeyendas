export type ContentSection = 'leyendas' | 'canchas' | 'torneos' | 'historias';

export type RegistrationStatus =
  | 'RECEIVED'
  | 'UNDER_REVIEW'
  | 'CONFIRMED'
  | 'WAITLIST'
  | 'REJECTED';

export type AccessGrantStatus = 'ACTIVE' | 'USED' | 'REVOKED';
export type LocalityReference = Pick<Locality, 'id' | 'name' | 'provinceName'>;

export type HeardAboutSource = 'INSTAGRAM' | 'FRIEND' | 'CLUB' | 'OTHER';

export type ShirtSize = 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL' | 'XXXXL' | 'XXXXXL';
export type ShirtModel = 'Guastavino Color 1' | 'Guastavino Color 2' | 'Dabber Color 3' | 'Dabber Color 4';

export type UserRole = 'DIRECTOR' | 'COURT_LEADER' | 'ASSISTANT' | 'EDITOR';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

export interface ActivityLog {
  id: number;
  requestId: string;
  level: 'INFO' | 'WARNING' | 'ERROR';
  source: 'PUBLIC' | 'ADMIN';
  method: string;
  path: string;
  message: string;
  statusCode: number;
  durationMs: number;
  actorUserId: number | null;
  actorName: string | null;
  detail: string | null;
  createdAt: string;
}

export interface ActivityLogPage {
  items: ActivityLog[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}

export interface AnalyticsSummary {
  days: number;
  from: string;
  views: number;
  visitors: number;
  sections: { label: string; views: number; visitors: number }[];
  pages: { label: string; views: number; visitors: number }[];
  devices: { label: 'MOBILE' | 'TABLET' | 'DESKTOP'; views: number }[];
  referrers: { label: string; views: number }[];
  daily: { date: string; views: number; visitors: number }[];
}

export type CommunityPlayerGender = 'FEMALE' | 'MALE' | 'MIXED' | 'OTHER';
export type CommunityCourtType = 'TRINQUET' | 'FRONTON';
export type CommunityCourtOrganizationType = 'CLUB' | 'ASSOCIATION' | 'PRIVATE_ESTABLISHMENT' | 'EDUCATIONAL_INSTITUTION' | 'MUNICIPAL_PUBLIC' | 'UNION_MUTUAL' | 'NEIGHBORHOOD_CENTER' | 'OTHER';
export type CommunityFrontisFinish = 'TRADITIONAL' | 'HARD_STONE';
export type CommunityCourtColor = 'WHITE' | 'BLUE' | 'LIGHT_BLUE' | 'GREEN' | 'YELLOW' | 'GRAY' | 'OTHER';
export type TrinquetShareMaterial = 'WOOD' | 'MASONRY' | 'OTHER';
export type FrontonWallOrientation = 'LEFT_LONG' | 'RIGHT_LONG' | 'LEFT_ONLY' | 'RIGHT_ONLY';
export type FrontonTambur = 'LEFT' | 'RIGHT' | 'BOTH' | 'NONE';
export type FrontonBackType = 'REBOUND' | 'FREE_LIFT' | 'NO_REBOUND';

export interface CommunityCourtPlayerGroup {
  id?: number;
  gender: CommunityPlayerGender;
  minAge: number | null;
  maxAge: number | null;
  playerCount: number;
}

export interface CommunityCourtPhoto {
  id: number;
  url: string;
  originalName: string;
}

export interface CommunityCourt {
  id: number;
  name: string;
  organizationType: CommunityCourtOrganizationType | null;
  institutionName: string;
  crestUrl: string | null;
  country: string;
  province: string;
  locality: string;
  address: string | null;
  courtType: CommunityCourtType | null;
  frontisFinish: CommunityFrontisFinish | null;
  courtColor: CommunityCourtColor | null;
  history: string | null;
  inaugurationDate: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  contactUrl: string | null;
  contactInstagram?: string | null;
  hasSchool: boolean;
  hasCourtKeeper: boolean;
  currentlyInUse: boolean;
  needsReview?: boolean;
  trinquetShareMaterial: TrinquetShareMaterial | null;
  trinquetShareMaterialOther: string | null;
  frontonWallOrientation: FrontonWallOrientation | null;
  frontonTambur: FrontonTambur | null;
  frontonHasCacerola: boolean | null;
  frontonBackType: FrontonBackType | null;
  frontonReboundMaterial: string | null;
  latitude: number;
  longitude: number;
  locationConfirmed: boolean;
  sourceName?: string | null;
  sourceUrl?: string | null;
  lengthMeters: number | null;
  widthMeters: number | null;
  playerGroups: CommunityCourtPlayerGroup[];
  photos: CommunityCourtPhoto[];
  totalPlayers: number;
  createdAt: string;
}

export interface CommunityCourtCatalogItem extends CommunityCourt {
  hasContact: boolean;
  hasPhotos: boolean;
  searchText: string;
}

export interface CommunityCourtDirectoryStats {
  courts: number;
  localities: number;
  players: number;
  byCountry: Array<{ country: string; count: number }>;
}

export interface CommunityCourtCatalog {
  items: CommunityCourtCatalogItem[];
  stats: CommunityCourtDirectoryStats;
}

export type AgendaEntryType = 'FRIENDLY' | 'COPA_LEYENDAS';
export interface AgendaPhoto { id: number; url: string; originalName?: string; caption: string | null; takenAt: string | null; }
export interface AgendaEntry {
  id: number; calendarId?: number; type: AgendaEntryType; title: string; description: string | null; startsAt: string; endsAt: string;
  placeName: string; address: string | null; locality: string; province: string; country: string; latitude: number | null; longitude: number | null;
  flyerUrl: string | null; flyerOriginalName?: string | null; published?: boolean; tournamentId: number | null;
  friendlyTournament: { id?: number; slug: string; summary: string | null; photos?: AgendaPhoto[] } | null;
}
export interface AnnualAgenda { id: number; year: number; title: string; published?: boolean; entries: AgendaEntry[]; }
export interface FriendlyTournamentDetail { id: number; slug: string; summary: string | null; entry: AgendaEntry; photos: AgendaPhoto[]; }
export interface AgendaEntryPayload {
  calendarId: number; type: AgendaEntryType; title: string; description?: string; startsAt: string; endsAt: string; placeName: string; address?: string;
  locality: string; province: string; country: string; latitude?: number; longitude?: number; tournamentId?: number; published?: boolean; friendlySummary?: string; friendlySlug?: string;
}

export interface CommunityCourtPayload extends Omit<CommunityCourt, 'id' | 'totalPlayers' | 'createdAt' | 'playerGroups' | 'photos' | 'crestUrl' | 'courtType' | 'frontisFinish' | 'courtColor' | 'history'> {
  courtType: CommunityCourtType;
  frontisFinish: CommunityFrontisFinish;
  courtColor: CommunityCourtColor;
  history: string | null;
  playerGroups: Omit<CommunityCourtPlayerGroup, 'id'>[];
}

export interface AdminCommunityCourt extends CommunityCourt {
  active: boolean;
}

export type AdminCommunityCourtSummary = Pick<AdminCommunityCourt,
  'id' | 'name' | 'organizationType' | 'institutionName' | 'country' | 'province' | 'locality' | 'courtType' | 'locationConfirmed' | 'currentlyInUse' | 'needsReview' | 'active'
>;

export interface AdminCommunityCourtPage {
  items: AdminCommunityCourtSummary[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  countries: string[];
}

export interface AdminCommunityCourtDuplicateSummary {
  id: number;
  name: string;
  institutionName: string;
  country: string;
  province: string;
  locality: string;
  address: string | null;
  latitude: number;
  longitude: number;
  courtType: CommunityCourtType | null;
  sourceName: string | null;
  sourceUrl: string | null;
  sourceSubtype: string | null;
  photoCount: number;
  active: boolean;
}

export interface AdminCommunityCourtDuplicatePair {
  left: AdminCommunityCourtDuplicateSummary;
  right: AdminCommunityCourtDuplicateSummary;
  distanceMeters: number;
  confidence: 'HIGH' | 'MEDIUM';
  reasons: string[];
}

export interface AdminCommunityCourtDuplicatePage {
  items: AdminCommunityCourtDuplicatePair[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  countries: string[];
  highConfidencePairs: number;
  highConfidenceRemovals: number;
}

export type CommunityCourtImportAction = 'READY' | 'LOCATION_REQUIRED' | 'EXISTING' | 'REVIEW' | 'INVALID';
export interface CommunityCourtImportPreviewRow {
  recordId: string;
  institutionName: string;
  courtName: string;
  country: string;
  province: string;
  locality: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  locationConfirmed: boolean;
  requestedReview: boolean;
  sourceName: string | null;
  action: CommunityCourtImportAction;
  confidence: 'HIGH' | 'MEDIUM' | 'NONE';
  reasons: string[];
  existing: { id: number; name: string; institutionName: string; province: string; locality: string; active: boolean; photoCount: number } | null;
}
export interface CommunityCourtImportPreview {
  fileName: string;
  counts: { total: number; ready: number; locationRequired: number; existing: number; review: number; invalid: number };
  rows: CommunityCourtImportPreviewRow[];
}
export interface CommunityCourtImportResult { created: number; published: number; hidden: number; needsReview: number; skipped: number; createdIds: number[]; message: string }

export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserPayload {
  name: string;
  email: string;
  password?: string;
  role: 'DIRECTOR' | 'COURT_LEADER';
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export interface ContentPost {
  id: number;
  section: ContentSection;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  coverImageUrl: string | null;
  published: boolean;
  featured: boolean;
  sortOrder: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  activeTournament: { id: number; name: string } | null;
  players: { total: number; withCuil: number };
  posts: {
    total: number;
    published: number;
    featured: number;
    bySection: Record<string, number>;
  };
  registrations: {
    total: number;
    byCategory: Record<string, number>;
    confirmedByCategory: Record<string, number>;
    byCategoryAndStatus: Record<string, Record<RegistrationStatus, number>>;
    byStatus: Record<string, number>;
    shirtSizes: Record<string, number>;
    shirtDistribution?: { sizes: string[]; totals: Record<string, number>; models: { name: string; sizes: Record<string, number>; total: number; players?: { registrationId: number; position: string; name: string; size: string; team: string; category: string; zone?: string | null; brand: string | null }[] }[]; total: number };
  };
  accessGrants: {
    total: number;
    byCategory: Record<string, number>;
    byStatus: Record<string, number>;
  };
  matchesByVenue: {
    tournamentName: string | null;
    venues: { venue: string; categories: string[]; matches: number }[];
    totalMatches: number;
  };
}

export interface RegistrationAccessGrant {
  registrations?: Pick<PairRegistration, 'id' | 'status' | 'feeWaived' | 'paymentDeferredUntilConfirmed' | 'paymentProofStoredName'>[];
  id: number;
  tournamentId: number | null;
  tournament?: Tournament | null;
  token: string;
  categoryId: number;
  category: Category;
  localityId: number;
  locality: LocalityReference;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  notes: string | null;
  feeWaived: boolean;
  paymentDeferredUntilConfirmed: boolean;
  status: AccessGrantStatus;
  consumedAt: string | null;
  whatsappSentAt: string | null;
  whatsappMessageId?: string | null;
  whatsappDelivery?: { messageId: string; status: 'accepted' | 'sent' | 'delivered' | 'read' | 'failed'; statusAt: string; errorCode: number | null; errorMessage: string | null } | null;
  cuilStatus?: { completed: number; total: number };
  createdAt: string;
  updatedAt: string;
}

export interface CompleteTeamRemovalImpact {
  teamName: string;
  accessGrants: number;
  registrations: number;
  players: number;
  retainedPlayers: number;
  payments: number;
  cashIncomeAmount: number;
  zoneAssignments: number;
  affectedMatches: number;
  playedMatches: number;
}

export interface CuilWhatsAppPreview {
  pending: number;
  withoutPhone: number;
  complete: number;
}

export interface CuilWhatsAppResult extends CuilWhatsAppPreview {
  sent: number;
  failed: number;
  failures: { grantId: number; teamName: string; message: string }[];
}

export interface PublicAccessGrant {
  id: number;
  token: string;
  categoryId: number;
  category: Category;
  localityId: number;
  locality: LocalityReference;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  feeWaived: boolean;
  paymentDeferredUntilConfirmed: boolean;
  status: AccessGrantStatus;
  enabled: boolean;
  registration?: {
    fields: Partial<PublicRegistrationPayload>;
    photos: Record<'playerOne' | 'playerTwo' | 'playerThree', string | null>;
    paymentProofName: string | null;
    feePerPlayer?: number;
    coveredRosterSize?: number;
  } | null;
}

export type PublicPlayerLookup = { found: false; dni: string } | {
  found: true;
  player: {
    id: number;
    fullName: string;
    dni: string;
    sex: PlayerSex;
    country: string;
    cuil: string | null;
    birthDate: string | null;
    phone: string | null;
    instagram: string | null;
    shirtSize: ShirtSize | null;
  };
};

export interface PairRegistration {
  payments?: { id: number; kind: 'INITIAL' | 'ADDITIONAL' | 'REPLACEMENT'; players: number; amount: number; originalName: string; createdAt: string }[];
  id: number;
  accessGrantId: number;
  categoryId: number;
  category: Category;
  localityId: number;
  locality: LocalityReference;
  heardAboutSource: HeardAboutSource;
  heardAboutOtherText: string | null;
  tournamentAvailabilityConfirmed: boolean;
  representingText: string;
  contactEmail: string | null;
  feeWaived: boolean;
  paymentDeferredUntilConfirmed: boolean;
  playerOneName: string;
  playerOneSex: PlayerSex;
  playerOneDni: string;
  playerOneCountry: string;
  playerOneCuil: string | null;
  playerOneBirthDate: string;
  playerOnePhone: string;
  playerOneInstagram: string | null;
  playerOneShirtSize: ShirtSize;
  playerOneHasCommercialAgreement: boolean;
  playerOneCommercialAgreementDetails: string | null;
  playerTwoName: string;
  playerTwoSex: PlayerSex;
  playerTwoDni: string;
  playerTwoCountry: string;
  playerTwoCuil: string | null;
  playerTwoBirthDate: string;
  playerTwoPhone: string;
  playerTwoInstagram: string | null;
  playerTwoShirtSize: ShirtSize;
  playerTwoHasCommercialAgreement: boolean;
  playerTwoCommercialAgreementDetails: string | null;
  playerThreeName: string | null;
  playerThreeSex: PlayerSex | null;
  playerThreeDni: string | null;
  playerThreeCountry: string | null;
  playerThreeCuil: string | null;
  playerThreeBirthDate: string | null;
  playerThreePhone: string | null;
  playerThreeInstagram: string | null;
  playerThreeShirtSize: ShirtSize | null;
  playerThreeHasCommercialAgreement: boolean;
  playerThreeCommercialAgreementDetails: string | null;
  paymentProofStoredName: string | null;
  paymentProofOriginalName: string | null;
  paymentProofMimeType: string | null;
  paymentProofSizeBytes: number | null;
  status: RegistrationStatus;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicRegistrationPayload {
  accessToken: string;
  heardAboutSource: HeardAboutSource;
  heardAboutOtherText?: string;
  tournamentAvailabilityConfirmed: boolean;
  representingText: string;
  contactEmail?: string;
  playerOneName: string;
  playerOneSex: PlayerSex;
  playerOneId?: number;
  playerOneDni: string;
  playerOneCountry: string;
  playerOneCuil?: string;
  playerOneBirthDate: string;
  playerOnePhone: string;
  playerOneInstagram?: string;
  playerOneShirtSize: ShirtSize;
  playerOneHasCommercialAgreement: boolean;
  playerOneCommercialAgreementDetails?: string;
  playerTwoName: string;
  playerTwoSex: PlayerSex;
  playerTwoId?: number;
  playerTwoDni: string;
  playerTwoCountry: string;
  playerTwoCuil?: string;
  playerTwoBirthDate: string;
  playerTwoPhone: string;
  playerTwoInstagram?: string;
  playerTwoShirtSize: ShirtSize;
  playerTwoHasCommercialAgreement: boolean;
  playerTwoCommercialAgreementDetails?: string;
  playerThreeName?: string;
  playerThreeSex?: PlayerSex;
  playerThreeId?: number;
  playerThreeDni?: string;
  playerThreeCountry?: string;
  playerThreeCuil?: string;
  playerThreeBirthDate?: string;
  playerThreePhone?: string;
  playerThreeInstagram?: string;
  playerThreeShirtSize?: ShirtSize;
  playerThreeHasCommercialAgreement?: boolean;
  playerThreeCommercialAgreementDetails?: string;
  paymentProof?: File;
  playerOnePhoto?: File;
  playerTwoPhoto?: File;
  playerThreePhoto?: File;
}

export interface PublicRegistrationResponse {
  id: number;
  status: RegistrationStatus;
  message: string;
}

export interface PostPayload {
  section: ContentSection;
  title: string;
  slug?: string;
  excerpt: string;
  body: string;
  coverImageUrl?: string;
  published?: boolean;
  featured?: boolean;
  sortOrder?: number;
}

export interface RegistrationStatusPayload {
  status: RegistrationStatus;
  adminNotes?: string;
  feeWaived?: boolean;
}

export interface AccessGrantPayload {
  tournamentId?: number;
  localityId?: number;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  feeWaived?: boolean;
  paymentDeferredUntilConfirmed?: boolean;
}

export interface AccessGrantStatusPayload {
  status: AccessGrantStatus;
}

export interface Locality {
  id: number;
  name: string;
  provinceName: string;
  active: boolean;
  categoryId: number | null;
  category: Category | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalityPayload {
  name: string;
  provinceName: string;
  active?: boolean;
  categoryId?: number | null;
}

export interface Category { id: number; name: string; active: boolean; sortOrder: number; matchDurationMinutes?: number | null; }
export interface CategoryPayload { name: string; active?: boolean; sortOrder?: number; matchDurationMinutes?: number | null; }
export interface VenueLeader { id: number; name: string; email: string; }
export interface Venue { id: number; name: string; address: string | null; city: string | null; provinceName: string | null; startsAt: string; matchDurationMinutes: number; matchesPerDay: number; active: boolean; leaderIds: number[]; leaders: VenueLeader[]; }
export interface VenuePayload { name: string; address?: string; city?: string; provinceName?: string; startsAt?: string; matchDurationMinutes?: number; matchesPerDay?: number; active?: boolean; }
export interface TournamentCourt { id: number; name: string; venueId: number; venue?: Venue; address: string | null; city: string | null; provinceName: string | null; active: boolean; }
/** @deprecated Use TournamentCourt for the operational courts used by tournament scheduling. */
export type Court = TournamentCourt;
export interface CourtPayload { name: string; venueId: number; active?: boolean; }

export interface Tournament { id: number; name: string; feePerPlayer: number; startsAt: string | null; endsAt: string | null; playingDays: string[]; city: string | null; status: 'DRAFT' | 'ACTIVE' | 'COMPLETED'; }
export interface TournamentPayload { name: string; feePerPlayer?: number; startsAt?: string; endsAt?: string; playingDays?: string[]; city?: string; status?: 'DRAFT' | 'ACTIVE' | 'COMPLETED'; }
export type ZoneMethodology = 'PROVINCE' | 'ROUND_ROBIN';
export type KnockoutStage = 'QUARTERFINAL' | 'SEMIFINAL' | 'FINAL';
export interface TournamentCategory { id: number; categoryId: number; pointsPerSet: number; setsToWin: number; zoneSize: number; zoneCount: number | null; zoneCapacities: number[] | null; plannedTeamCount: number; methodology: ZoneMethodology; qualifiersPerZone: number; crossVenueSemifinals: boolean; category: Category; }
export interface TournamentZone { id: number; name: string; capacity: number; tournamentCategoryId: number; venueId: number; venue: Venue; tournamentCategory: TournamentCategory; entries?: ZoneEntry[]; }
export interface TournamentDetail extends Tournament { categories: TournamentCategory[]; zones: TournamentZone[]; }
export interface TournamentDistributionRegistration { id: number; localityId: number; localityName: string; label: string; locked?: boolean; }
export interface TournamentAttendanceRegistration extends TournamentDistributionRegistration { tournamentCategoryId: number; categoryName: string; present: boolean; }
export interface TournamentDistributionZone { id?: number; name: string; capacity: number; venue?: Pick<Venue, 'id' | 'name'> | null; venueAssignment?: 'AUTOMATIC' | 'MANUAL' | 'APPLIED'; registrations: TournamentDistributionRegistration[]; }
export interface TournamentDistributionCategory { tournamentCategoryId: number; categoryName: string; registrationCount: number; plannedTeamCount: number; newRegistrationCount: number; capacities: number[]; layoutMode: 'AUTOMATIC' | 'MANUAL'; methodology: ZoneMethodology; qualifiersPerZone: number; crossVenueSemifinals: boolean; nextStage: KnockoutStage | null; venue: Pick<Venue, 'id' | 'name'> | null; zones: TournamentDistributionZone[]; warnings: string[]; }
export interface TournamentDistribution { tournament: Pick<Tournament, 'id' | 'name'>; mode: 'PREVIEW' | 'CURRENT'; canApply: boolean; baseVersion: string; matchCount: number; hasResults: boolean; replacesPendingFixture: boolean; rules: string[]; plans: TournamentDistributionCategory[]; attendance: TournamentAttendanceRegistration[]; venues: Pick<Venue, 'id' | 'name'>[]; }
export interface TournamentMatch { id: number; zoneId?: number | null; sequence?: number | null; homeQualifierZoneId?: number | null; awayQualifierZoneId?: number | null; homeQualifierRank?: number | null; awayQualifierRank?: number | null; matchOrder: number; status: string; court?: Court | null; homeRegistration: PairRegistration | null; awayRegistration: PairRegistration | null; homeSource?: 'DIRECT' | 'WINNER' | 'LOSER'; awaySource?: 'DIRECT' | 'WINNER' | 'LOSER'; homeSourceMatchId?: number | null; awaySourceMatchId?: number | null; homeScore: number | null; awayScore: number | null; scheduledAt: string | null; startedAt?: string | null; resultSourcePhotoAvailable?: boolean; resultPhotoAvailable?: boolean; resultCleanPhotoAvailable?: boolean; resultPhotoOriginalName?: string | null; resultSubmittedAt?: string | null; photoUrl?: string | null; cleanPhotoUrl?: string | null; }
export interface ZoneEntry { id: number; seed: number; locked: boolean; registration: PairRegistration; }
export interface ZoneDetail extends TournamentZone { entries: ZoneEntry[]; }
export interface ZoneRegistrationPlacement {
  registration: PairRegistration | null;
  registrationId: number | null;
  localityId: number;
  locality: LocalityReference;
  playerOneName: string;
  playerTwoName: string;
  playerThreeName: string | null;
  zoneId: number | null;
  zoneName: string | null;
  seed: number | null;
}

export interface ProgramScenarioRule { categoryId: number; stage: 'ZONE' | 'QUARTERFINAL' | 'SEMIFINAL' | 'FINAL'; zoneId?: number; matchOrder?: number; venueId: number; courtId?: number | null; day: 'MAIN' | 'FINALS'; startAfterCategoryId?: number | null; }
export interface ProgramMatchOverride { sequence: number; courtId: number; scheduledAt: string; }
export interface ProgramScenario { mainDay: string; finalsDay: string; interleaveCategories: boolean; interleaveZones?: boolean; rules: ProgramScenarioRule[]; baseVersion?: string; overrides?: ProgramMatchOverride[]; }
export interface ProgramScenarioPreview { baseVersion: string; slots: TournamentScheduleSlot[]; warnings: { sequence: number; message: string }[]; capacityWarnings?: { sequence: number; message: string }[]; }
export interface PublicStanding { registration: PairRegistration; played: number; wins: number; losses: number; pointsFor: number; pointsAgainst: number; tablePoints: number; }
export interface PublicTournamentZone { id: number; name: string; category: string; venue: Venue; court?: Court; standings: PublicStanding[]; matches: TournamentMatch[]; }
export interface PublicTournament extends Tournament { zones: PublicTournamentZone[]; knockout: TournamentScheduleSlot[]; }
export interface PublicCurrentTournament { tournament: PublicTournament | null; courts: Court[]; }
export interface TournamentOperations { tournament: Pick<Tournament, 'id' | 'name' | 'startsAt' | 'endsAt'> | null; courts: Court[]; slots: TournamentScheduleSlot[]; }
export interface VenuePlayerRosterItem { id: number; venueId: number; venueName: string; playerId: number; fullName: string; dni: string; phone: string; category: string; team: string; }
export interface PublicProgramMapData { detail: TournamentDetail | null; slots: TournamentScheduleSlot[]; }
export interface PlayerPortalMatch {
  id: number;
  sequence: number;
  status: string;
  stage: string;
  zoneName: string;
  category: string;
  scheduledAt: string | null;
  estimatedAt: string | null;
  matchesAhead: number;
  court: { id: number; name: string; venue: { id: number; name: string; address: string | null; city: string | null; provinceName: string | null } | null } | null;
  opponent: { id: number; name: string; players: string[] } | null;
  score: { own: number; opponent: number } | null;
}
export interface PlayerPortalTeam {
  id?: number;
  name: string;
  players: string[];
}
export interface PlayerPortalCourt {
  id: number;
  name: string;
  venue: { id: number; name: string; address: string | null; city: string | null; provinceName: string | null } | null;
}
export interface PlayerPortalZone {
  id: number;
  name: string;
  category: string;
  qualifiersPerZone: number;
  standings: { position: number; registrationId: number; team: PlayerPortalTeam; own: boolean; played: number; wins: number; losses: number; pointsFor: number; pointsAgainst: number; tablePoints: number }[];
  matches: { id: number; sequence: number; status: string; home: PlayerPortalTeam | null; away: PlayerPortalTeam | null; homeScore: number | null; awayScore: number | null; scheduledAt: string | null; court: PlayerPortalCourt | null }[];
  possibleNextMatches: { id: number; sequence: number; stage: string; condition: string; opponent: PlayerPortalTeam | null; scheduledAt: string | null; court: PlayerPortalCourt | null }[];
}
export interface PlayerPortalDashboard {
  tournament: Pick<Tournament, 'id' | 'name' | 'startsAt' | 'endsAt' | 'city'> | null;
  player: { fullName: string; documentNumber: string } | null;
  teams: { id: number; name: string; category: string; players: string[] }[];
  matches: PlayerPortalMatch[];
  zones: PlayerPortalZone[];
  nextMatch: PlayerPortalMatch | null;
  estimateUpdatedAt: string;
}
export interface PlayerPushConfig { enabled: boolean; publicKey: string | null; }
export interface TournamentScheduleSlot { capacityWarning?: string | null; zoneCapacity?: number | null; id: number; matchId?: number | null; match?: TournamentMatch | null; tournamentId: number; tournamentCategoryId: number; zoneName: string; matchOrder: number; stage: 'ZONE' | 'QUARTERFINAL' | 'SEMIFINAL' | 'FINAL'; sequence: number; courtId: number | null; court: Court | null; scheduledAt: string | null; tournamentCategory: TournamentCategory; }

export type PlayerSex = 'FEMALE' | 'MALE' | 'OTHER';
export interface TournamentPlayerAssignment {
  id: number;
  tournamentId: number;
  tournament: Tournament;
  playerId: number;
  localityId: number;
  locality: Locality;
  categoryId: number | null;
  category: Category | null;
}

export interface TournamentRosterSummary {
  tournamentCategoryId: number;
  categoryId: number;
  categoryName: string;
  plannedTeamCount: number;
  teamCount: number;
  registeredTeamCount: number;
  confirmedTeamCount: number;
  playerCount: number;
}

export interface TournamentRosterTeam {
  categoryId: number | null;
  categoryName: string;
  localityId: number;
  localityName: string;
  provinceName: string;
  players: Player[];
  accessGrantStatus: AccessGrantStatus | null;
  registrationStatus: RegistrationStatus | null;
  registrationId: number | null;
}

export interface TournamentRosterOverview {
  tournament: Pick<Tournament, 'id' | 'name' | 'status'>;
  summaries: TournamentRosterSummary[];
  teams: TournamentRosterTeam[];
}

export interface TournamentRosterPayload {
  tournamentId: number;
  categoryId: number;
  localityId: number;
  playerIds: number[];
  previousCategoryId?: number;
  previousLocalityId?: number;
}

export interface Player {
  hasPhoto?: boolean;
  categoryName?: string | null;
  shirtModel: ShirtModel | null;
  hasCommercialAgreement?: boolean | null;
  commercialAgreementDetails?: string | null;
  id: number;
  fullName: string;
  dni: string;
  sex: PlayerSex;
  country: string;
  cuil: string | null;
  birthDate: string | null;
  phone: string | null;
  instagram: string | null;
  shirtSize: ShirtSize | null;
  assignments: TournamentPlayerAssignment[];
  tournamentAssignment: TournamentPlayerAssignment | null;
  createdAt: string;
  updatedAt: string;
}

export interface DatabaseBackup {
  id: number; triggerType: 'MANUAL' | 'SCHEDULED'; status: 'RUNNING' | 'SUCCESS' | 'FAILED';
  createdByName: string | null; fileName: string | null; fileSizeBytes: number | null;
  errorMessage: string | null; startedAt: string; finishedAt: string | null; canDownload: boolean;
}
export interface BackupSettings {
  enabled: boolean; retentionCount: number; scheduleHour: number; scheduleMinute: number;
}
export interface BackupOverview extends BackupSettings { timezone: string; backups: DatabaseBackup[]; }

export interface PlayerPayload {
  fullName: string;
  dni: string;
  sex: PlayerSex;
  country?: string;
  cuil?: string;
  birthDate?: string;
  phone?: string;
  instagram?: string;
  shirtSize?: ShirtSize | '';
  shirtModel?: ShirtModel | '' | null;
}

export interface PublicTeamCuilRoster {
  teamName: string;
  categoryName: string;
  players: { id: number; fullName: string; maskedDni: string; completed: boolean; cuilLastDigits: string | null }[];
}

export interface CashIncome {
  id: number;
  source: 'REGISTRATION' | 'MANUAL';
  manualIncomeId: number | null;
  registrationId: number | null;
  concept: string;
  team: string | null;
  players: number | null;
  amount: number;
  status: 'PROJECTED' | 'REALIZED';
  expectedAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface CashExpense {
  id: number;
  reason: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  status: 'PROJECTED' | 'REALIZED';
  expectedAt: string | null;
  occurredAt: string | null;
  createdAt: string;
}

export type CashStatus = 'PROJECTED' | 'REALIZED';
export interface CashIncomePayload { concept: string; payer: string; amount: number; status: CashStatus; expectedAt: string | null; occurredAt: string | null }
export interface RegistrationCashIncomePayload { amount: number; occurredAt: string }
export interface CashExpensePayload { reason: string; quantity: number; unitPrice: number; status: CashStatus; expectedAt: string | null; occurredAt: string | null }

export interface CashSummary {
  feePerPlayer: number;
  incomes: CashIncome[];
  expenses: CashExpense[];
  totalIncome: number;
  projectedIncome: number;
  forecastIncome: number;
  totalExpense: number;
  projectedExpense: number;
  forecastExpense: number;
  balance: number;
  forecastBalance: number;
  incomeToCover: number;
  calculatedIncome: number;
  pairFee: number;
  minimumPairsToCharge: number | null;
  paidPairCount: number;
  chargeablePairCount: number;
  waivedPairCount: number;
}
