export type AppRole = "player" | "captain" | "venue_owner" | "organizer" | "professor" | "referee" | "admin";

export type FieldMode = "5v5" | "7v7" | "11v11";

export type TournamentFormat = "league" | "world_cup" | "knockout";

export type TournamentCommercialOrigin = "legacy" | "paid_tournament_pro" | "venue_pro_included" | "professor_pro_included" | "admin_grant" | "club_included";

export type TournamentCommercialStatus = "unverified" | "pending_payment" | "active" | "expired" | "revoked";

export type BillingPlanCode = "team_pro" | "tournament_pro" | "sponsor" | "featured_venue" | "professor_pro";

export type PaymentRequestStatus = "checkout_pending" | "pending_review" | "approved" | "rejected" | "cancelled";

export type ResultReviewStatus = "pending" | "accepted" | "rejected";

export type SupportTicketStatus = "open" | "in_progress" | "resolved" | "closed";

export type SupportTicketCategory = "account" | "payment" | "venue" | "team" | "tournament" | "bug" | "other";

export type LegalAcceptance = {
  id: string;
  user_id: string;
  email: string | null;
  terms_version: string;
  privacy_version: string;
  liability_version: string;
  accepted_at: string;
  source: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
};

export type AdCampaignStatus = "pending" | "active" | "paused" | "rejected" | "expired";

export type AdCampaignScope = "local" | "national";

export type AdSplashSoundVariant =
  | "off"
  | "classic_whistle"
  | "stadium_whistle"
  | "double_whistle"
  | "kickoff_hype"
  | "crowd_goal"
  | "final_whistle"
  | "stadium_horn"
  | "penalty_alert";

export type MatchStatus =
  | "scheduled"
  | "live"
  | "result_pending"
  | "confirmation_pending"
  | "final"
  | "disputed"
  | "postponed"
  | "cancelled";

export type LiveStreamMode = "external_link" | "official_auto" | "official_manual";

export type LiveStreamProvider = "youtube" | "kick" | "tiktok" | "facebook" | "instagram" | "external";

export type LiveStreamType = "match" | "final" | "draw" | "training" | "press" | "other";

export type LiveStreamLifecycleStatus = "scheduled" | "ready" | "testing" | "live" | "complete" | "cancelled" | "failed";

export type LiveStreamVisibility = "public" | "unlisted" | "private";

export type LiveStreamPermissionStatus = "active" | "suspended" | "expired";

export type LiveStreamChannelStatus = "active" | "busy" | "disabled";

export type StreamSafetyStatus = "not_declared" | "no_minors" | "minors_authorized" | "needs_review" | "minors_blocked";

export type StreamChatPolicy = "platform_default" | "moderated" | "off";

export type StreamReplayPolicy = "available" | "pending_review" | "blocked";

export type StreamSafetyReviewStatus = "draft" | "pending_review" | "approved" | "rejected" | "revoked";

export type StreamConsentRequestStatus = "pending" | "approved" | "rejected" | "revoked" | "expired";

export type ArenaVenue = {
  id: string;
  owner_id?: string | null;
  name: string;
  slug: string;
  neighborhood: string;
  address: string | null;
  phone?: string | null;
  phone_country_iso?: string | null;
  phone_country_code?: string | null;
  phone_national?: string | null;
  cover_url?: string | null;
  logo_url?: string | null;
  marker_url?: string | null;
  card_url?: string | null;
  hero_url?: string | null;
  gallery_urls?: string[] | null;
  /** Cupo de fotos: mes en formato YYYY-MM y cuantos cambios se usaron. */
  photo_quota_month?: string | null;
  photo_quota_used?: number | null;
  /** Servicios declarados por el dueno (parrilla, duchas, tercer tiempo...). */
  amenities?: string[] | null;
  media_frame?: Record<string, unknown> | null;
  latitude?: number | null;
  longitude?: number | null;
  price_per_hour: number;
  inscription_fee: number;
  format_prices?: Partial<Record<FieldMode, number>> | null;
  commission_rate: number;
  status: string;
  surface: string | null;
  field_modes?: FieldMode[];
  open_hours: string | null;
  /** Duracion base del turno en minutos. La grilla la ajusta por formato. */
  slot_minutes?: number | null;
  google_maps_url?: string | null;
  verification_note?: string | null;
};

export type ArenaTeam = {
  id: string;
  owner_id?: string | null;
  name: string;
  slug: string;
  short_name: string;
  badge_url: string | null;
  badge_icon_url?: string | null;
  badge_card_url?: string | null;
  badge_frame?: Record<string, unknown> | null;
  /**
   * El equipo no tiene Equipo Pro, así que `arena-data` le ocultó el escudo y las fotos del plantel.
   * Existe para poder EXPLICARLO en pantalla (28/10/2026): sin esta marca, quien mira el equipo de un
   * rival ve un escudo genérico y cartas con iniciales, y concluye que la app perdió las fotos. No se
   * perdió nada: está detrás del plan.
   */
  mediosOcultos?: boolean;
  primary_color: string;
  neighborhood: string | null;
  home_venue_id: string | null;
  /*
   * LA CATEGORIA DEL EQUIPO Y DE QUIEN DEPENDE.
   *
   * Todas nacen nulas y la app todavia no las lee: son el cimiento de la estructura de clubes,
   * escuelas y federaciones. La regla del modelo (en `lib/categories.ts`): SE GUARDAN LOS ANOS, SE
   * CALCULA LA ETIQUETA. Los nacidos en 2013 son "Infantil 2013" en 2026 y "Infantil 2014" en 2027.
   * `category_label` es lo que escribe la liga de cada club ("7ma", "Sub 13"): sirve para mostrar,
   * nunca para comparar, porque hay cuatro "4tas" con edades distintas en el futbol argentino.
   */
  organization_id?: string | null;
  birth_year_from?: number | null;
  birth_year_to?: number | null;
  gender?: string | null;
  discipline?: string | null;
  age_group_key?: string | null;
  category_label?: string | null;
  points?: number;
  played?: number;
  won?: number;
  drawn?: number;
  lost?: number;
  goalsFor?: number;
  goalsAgainst?: number;
  goalDiff?: number;
};

export type ArenaPlayer = {
  id: string;
  team_id: string;
  profile_id?: string | null;
  role?: "player" | "captain" | "coach";
  display_name: string;
  alias: string | null;
  jersey_number: number | null;
  position: string | null;
  photo_url: string | null;
  avatar_url?: string | null;
  card_photo_url?: string | null;
  photo_frame?: Record<string, unknown> | null;
  /** El equipo del jugador no tiene Equipo Pro y `arena-data` le ocultó la foto. Ver `ArenaTeam`. */
  mediosOcultos?: boolean;
  goals: number;
  yellow_cards?: number;
  red_cards?: number;
  /**
   * Cuando la persona entro a ese plantel. Lo usa `lib/arena-data.ts` para elegir la ULTIMA ficha -la mas
   * reciente- cuando arma lo que la pantalla precarga. Es una columna real de `team_members` que el tipo
   * todavia no declaraba.
   */
  created_at?: string;
};

export type ArenaTournament = {
  id: string;
  organizer_id?: string | null;
  name: string;
  slug: string;
  edition_label?: string | null;
  category_label?: string | null;
  division_label?: string | null;
  /*
   * LA CATEGORIA DEL TORNEO POR EDAD.
   *
   * `getArenaData` lee esta tabla con `select("*")`, asi que estas columnas YA venian en el dato: lo que
   * faltaba era el tipo. Se declararon el 08/10/2026, cuando el wizard de aceptacion tuvo que pedir la
   * banda del equipo cuando el torneo la exige (el disparador `tournament_teams_categoria` rechaza la
   * inscripcion si el torneo tiene banda y el equipo no).
   */
  birth_year_from?: number | null;
  birth_year_to?: number | null;
  gender?: string | null;
  discipline?: string | null;
  allow_one_year_exception?: boolean | null;
  public_summary?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  public_visibility?: "public" | "unlisted" | "private";
  format: TournamentFormat;
  status: string;
  field_mode: FieldMode;
  registration_fee: number;
  max_teams: number | null;
  starts_on: string | null;
  ends_on?: string | null;
  playable_weekdays?: number[];
  playable_start_time?: string | null;
  playable_end_time?: string | null;
  schedule_notes?: string | null;
  hero_url?: string | null;
  venue_id: string | null;
  commercial_origin?: TournamentCommercialOrigin;
  commercial_status?: TournamentCommercialStatus;
  commercial_source_venue_id?: string | null;
  commercial_source_payment_request_id?: string | null;
  commercial_note?: string | null;
};

export type TournamentPost = {
  id: string;
  tournament_id: string;
  author_id: string | null;
  title: string;
  body: string;
  status: "draft" | "published" | "archived";
  pinned: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TournamentDocument = {
  id: string;
  tournament_id: string;
  uploaded_by: string | null;
  title: string;
  document_url: string;
  document_type: "reglamento" | "planilla" | "fixture" | "comunicado" | "otro";
  status: "draft" | "published" | "archived";
  created_at: string;
  updated_at: string;
};

export type TournamentSponsorPackage = "date" | "tournament" | "premium";

export type TournamentSponsor = {
  id: string;
  tournament_id: string;
  ad_campaign_id: string | null;
  created_by: string | null;
  sponsor_name: string;
  package_code: TournamentSponsorPackage;
  status: AdCampaignStatus;
  logo_url: string | null;
  target_url: string | null;
  placement_notes: string | null;
  starts_at: string | null;
  ends_at: string | null;
  paid_amount: number;
  impressions_goal: number;
  created_at: string;
  updated_at: string;
};

export type TournamentStaffRole = "owner" | "admin" | "referee" | "scorekeeper" | "press" | "sponsor_manager" | "treasury";

export type TournamentStaff = {
  id: string;
  tournament_id: string;
  user_id: string | null;
  invited_email: string | null;
  role: TournamentStaffRole;
  status: "invited" | "active" | "revoked";
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type MatchEventKind = "goal" | "assist" | "yellow_card" | "red_card" | "mvp" | "injury" | "note";

export type MatchEvent = {
  id: string;
  match_id: string;
  tournament_id: string;
  team_id: string | null;
  player_id: string | null;
  event_kind: MatchEventKind;
  minute: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type PlayerSuspension = {
  id: string;
  tournament_id: string;
  team_id: string | null;
  player_id: string | null;
  reason: string;
  status: "pending" | "active" | "served" | "revoked";
  starts_at: string | null;
  ends_at: string | null;
  matches_to_serve: number;
  served_matches: number;
  source_match_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ArenaTournamentDraw = {
  id: string;
  tournament_id: string;
  created_by: string | null;
  mode: "demo" | "official";
  status: "completed" | "cancelled";
  seed: string;
  duration_seconds: number;
  teams_snapshot: Array<{
    id: string;
    name: string;
    shortName: string;
    badgeUrl: string | null;
    badgeFrame?: Record<string, unknown> | null;
  }>;
  groups: Array<{
    code: string;
    teams: Array<{
      id: string;
      name: string;
      shortName: string;
      badgeUrl: string | null;
      badgeFrame?: Record<string, unknown> | null;
    }>;
  }>;
  bracket: Array<{
    round: string;
    label: string;
    home: string;
    away: string;
  }>;
  youtube_watch_url: string | null;
  created_at: string;
  completed_at: string;
};

export type ArenaTournamentTeam = {
  tournament_id: string;
  team_id: string;
  group_code: string | null;
  seed: number | null;
  status: string;
  created_at?: string;
};

export type ArenaTeamFormation = {
  team_id: string;
  field_mode: FieldMode;
  formation: string;
  slot_order: string[];
  updated_by: string | null;
  updated_at: string;
};

export type ArenaMatch = {
  id: string;
  tournament_id: string;
  venue_id: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  phase: string;
  round_name: string;
  group_code: string | null;
  match_order: number;
  scheduled_at: string | null;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  /*
   * DEFINICION POR PENALES.
   *
   * Un partido de eliminacion directa puede terminar empatado en los 90 y definirse desde los
   * doce pasos. Sin estos dos campos, el motor no tenia forma de saber quien paso: devolvia
   * "sin ganador" y la llave siguiente quedaba vacia para siempre. Son opcionales porque la
   * enorme mayoria de los partidos (todos los de zona, y los de copa que no llegan a penales)
   * no los usa.
   */
  home_penalties?: number | null;
  away_penalties?: number | null;
  // La columna existe en `matches` y la escribe el cierre del resultado (revision admin).
  // Va opcional porque hay filas de demo que no la traen.
  result_locked_at?: string | null;
  homeTeam?: ArenaTeam | null;
  awayTeam?: ArenaTeam | null;
  venue?: ArenaVenue | null;
};

export type FriendlyMatch = {
  id: string;
  created_by: string;
  home_team_id: string;
  away_team_id: string | null;
  venue_id: string | null;
  field_mode: FieldMode;
  invite_code: string;
  title: string;
  note: string | null;
  scheduled_at: string | null;
  status: "open" | "accepted" | "scheduled" | "result_pending" | "final" | "cancelled";
  home_score: number | null;
  away_score: number | null;
  accepted_by: string | null;
  accepted_at: string | null;
  result_locked_at: string | null;
  created_at: string;
  updated_at: string;
  homeTeam?: ArenaTeam | null;
  awayTeam?: ArenaTeam | null;
  venue?: ArenaVenue | null;
};

export type FriendlyMatchStreamSafety = {
  id: string;
  friendly_match_id: string;
  declared_by_user_id: string | null;
  contains_minors: boolean;
  safety_status: StreamSafetyStatus;
  responsible_adult_name: string | null;
  responsible_adult_contact: string | null;
  guardian_consent_confirmed: boolean;
  organization_authorized: boolean;
  privacy_notice_accepted: boolean;
  participant_count: number;
  guardian_consent_count: number;
  chat_policy: StreamChatPolicy;
  replay_policy: StreamReplayPolicy;
  review_status?: StreamSafetyReviewStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  takedown_requested_at?: string | null;
  takedown_reason?: string | null;
  declared_at: string;
  updated_at: string;
};

export type LiveStreamChannel = {
  id: string;
  name: string;
  handle: string;
  provider: LiveStreamProvider | string;
  channel_url: string | null;
  is_official: boolean;
  supports_auto_mock: boolean;
  status: LiveStreamChannelStatus;
  created_at: string;
  updated_at: string;
};

export type LiveStreamPermission = {
  id: string;
  user_id: string;
  tournament_id: string | null;
  can_use_external_link: boolean;
  can_use_official_auto: boolean;
  max_streams_per_day: number;
  max_streams_per_week: number;
  allowed_stream_types: LiveStreamType[];
  allowed_channel_ids: string[];
  status: LiveStreamPermissionStatus;
  enabled_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type LiveStreamEvent = {
  id: string;
  tournament_id: string;
  // Un vivo de amistoso no tiene torneo: apunta al amistoso en lugar de al torneo.
  friendly_match_id?: string | null;
  match_id: string | null;
  created_by_user_id: string | null;
  channel_id: string | null;
  mode: LiveStreamMode;
  stream_type: LiveStreamType;
  title: string;
  description: string | null;
  youtube_watch_url: string | null;
  youtube_embed_url: string | null;
  youtube_broadcast_id: string | null;
  youtube_stream_id: string | null;
  stream_provider?: LiveStreamProvider | null;
  watch_url?: string | null;
  embed_url?: string | null;
  lifecycle_status: LiveStreamLifecycleStatus;
  visibility: LiveStreamVisibility;
  sponsor_name: string | null;
  sponsor_url: string | null;
  manual_view_count: number;
  manual_peak_viewers: number;
  manual_notes: string | null;
  contains_minors?: boolean;
  safety_status?: StreamSafetyStatus;
  responsible_adult_name?: string | null;
  responsible_adult_contact?: string | null;
  guardian_consent_required?: boolean;
  guardian_consent_confirmed?: boolean;
  organization_authorized?: boolean;
  privacy_notice_accepted?: boolean;
  participant_count?: number;
  guardian_consent_count?: number;
  chat_policy?: StreamChatPolicy;
  replay_policy?: StreamReplayPolicy;
  safety_declared_by_user_id?: string | null;
  safety_declared_at?: string | null;
  safety_reviewed_by?: string | null;
  safety_reviewed_at?: string | null;
  safety_review_status?: StreamSafetyReviewStatus;
  takedown_requested_at?: string | null;
  takedown_reason?: string | null;
  safety_notes?: string | null;
  scheduled_start_at: string | null;
  actual_started_at: string | null;
  actual_ended_at: string | null;
  created_at: string;
  updated_at: string;
};

export type StreamConsentRequest = {
  id: string;
  token: string;
  target_type: "live_event" | "friendly_match";
  live_stream_event_id: string | null;
  friendly_match_id: string | null;
  created_by_user_id: string | null;
  participant_label: string;
  guardian_name: string | null;
  guardian_contact: string | null;
  is_minor: boolean;
  consent_scope: string[];
  status: StreamConsentRequestStatus;
  responder_name: string | null;
  responder_document_last4: string | null;
  responder_relation: string | null;
  responder_contact: string | null;
  response_note: string | null;
  response_ip: string | null;
  response_user_agent: string | null;
  expires_at: string;
  approved_at: string | null;
  rejected_at: string | null;
  revoked_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LiveReplayClip = {
  id: string;
  live_stream_event_id: string;
  label: string;
  description: string | null;
  starts_at_seconds: number;
  sort_order: number;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type AppFeatureFlag = {
  key: string;
  enabled: boolean;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SessionUser = {
  id: string;
  email?: string;
  name?: string;
  avatarUrl?: string;
  roles: AppRole[];
};

export type PaymentRequest = {
  id: string;
  requester_id: string;
  plan_code: BillingPlanCode;
  target_type: "team" | "tournament" | "sponsor" | "venue" | "professor";
  target_id: string | null;
  title: string;
  amount: number;
  status: PaymentRequestStatus;
  proof_path: string | null;
  proof_filename: string | null;
  payer_note: string | null;
  admin_note: string | null;
  metadata: Record<string, unknown>;
  payment_provider?: "manual" | "mercadopago";
  provider_preference_id?: string | null;
  provider_payment_id?: string | null;
  provider_subscription_id?: string | null;
  provider_status?: string | null;
  provider_event_type?: string | null;
  external_reference?: string | null;
  checkout_url?: string | null;
  webhook_received_at?: string | null;
  provider_payload?: Record<string, unknown>;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentMessage = {
  id: string;
  payment_request_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export type SupportTicket = {
  id: string;
  requester_id: string;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  priority: "normal" | "high";
  related_type: string | null;
  related_id: string | null;
  assigned_to: string | null;
  last_message_at: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SupportMessage = {
  id: string;
  ticket_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export type MatchResultSubmission = {
  id: string;
  match_id: string;
  submitted_by: string | null;
  source_role: AppRole;
  home_score: number;
  away_score: number;
  /*
   * DEFINICION POR PENALES DEL ACTA.
   *
   * Opcionales: la enorme mayoria de las actas no los usa (toda la fase de zonas, y las llaves
   * que se definen en los 90). Viajan CON el acta y no directo al partido porque el resultado se
   * cierra recien cuando el admin la aprueba: si el dato no estuviera aca, se perderia entre que
   * el veedor lo carga y el admin lo aprueba, que es exactamente el hueco por el que el torneo
   * quedaba trabado.
   */
  home_penalties?: number | null;
  away_penalties?: number | null;
  status: ResultReviewStatus;
  note: string | null;
  created_at: string;
};

export type AccountEntitlement = {
  id: string;
  owner_id: string;
  plan_code: BillingPlanCode;
  target_type: "team" | "tournament" | "sponsor" | "venue" | "professor";
  target_id: string | null;
  source_payment_request_id: string | null;
  starts_at: string;
  expires_at: string | null;
  created_at: string;
};

export type UserBlock = {
  id: string;
  blocked_user_id: string;
  blocked_by: string | null;
  reason: string | null;
  created_at: string;
};

export type BillingPlanSetting = {
  plan_code: BillingPlanCode;
  title: string;
  kicker: string;
  description: string;
  amount: number;
  features: string[];
  is_active: boolean;
  sort_order: number;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type BillingPromotion = {
  id: string;
  plan_code: BillingPlanCode;
  title: string;
  badge: string;
  description: string | null;
  discount_type: "percent" | "fixed";
  discount_value: number;
  applies_to_renewals: boolean;
  /**
   * El descuento es SOLO del primer mes de una cuenta nueva: una vez por cuenta, no renovable, no acumulable.
   *
   * Lo agrego la migracion `20261009..._descuento_primer_mes_equipo_pro.sql` junto con la tabla
   * `billing_promotion_redemptions`, que es la que lo hace cumplir de verdad (una fila por cuenta y promo).
   * Es opcional en el tipo porque las filas viejas y las promos de otro tipo (la de fundadores, por ejemplo)
   * NO lo tienen: `undefined` se lee como `false`, que es el comportamiento actual.
   */
  first_month_only?: boolean;
  max_redemptions: number | null;
  free_months: number;
  renewal_discount_percent: number | null;
  renewal_discount_ends_at: string | null;
  requires_google_maps: boolean;
  audience: "all" | "new_customers" | "renewals";
  is_active: boolean;
  starts_at: string;
  ends_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type UserNotification = {
  id: string;
  /**
   * Cuenta que lo recibe.
   *
   * Es nulo en los avisos que van SOLO por mail, como una consulta de contacto o una
   * invitacion a alguien que todavia no tiene cuenta. La campanita no los puede mostrar
   * porque no hay a quien mostrarselos: eso no es un error.
   */
  user_id: string | null;
  title: string;
  body: string;
  notification_type: string;
  /** Uno de los cinco casos: account, support, contact, promo, social. */
  category?: string | null;
  /** La via: transaccional o campanas. Se deriva de la categoria, no se elige. */
  lane?: string | null;
  target_type: string | null;
  target_id: string | null;
  action_url: string | null;
  priority: "low" | "normal" | "high";
  status: "unread" | "read" | "dismissed";
  metadata: Record<string, unknown>;
  created_by: string | null;
  expires_at: string | null;
  read_at: string | null;
  created_at: string;
  /** Cuando el despachador lo proceso. NO significa que haya llegado. */
  processed_at?: string | null;
  /** Cuando llego de verdad a un dispositivo: el unico dato que significa entregado. */
  delivered_at?: string | null;
  /** Que paso con el push: delivered, no_device, failed, skipped, invalid. */
  push_status?: string | null;
  push_last_error?: string | null;
  /** Que paso con el mail: sent, failed, skipped, no_address. */
  email_status?: string | null;
};

export type AdCampaign = {
  id: string;
  created_by: string | null;
  approved_by: string | null;
  advertiser_name: string;
  headline: string;
  body: string | null;
  logo_url: string | null;
  target_url: string | null;
  placement: string;
  scope: AdCampaignScope;
  latitude: number | null;
  longitude: number | null;
  radius_km: number;
  status: AdCampaignStatus;
  starts_at: string;
  ends_at: string | null;
  sort_order: number;
  splash_enabled: boolean;
  splash_cta_label: string;
  splash_close_after_seconds: number;
  splash_frequency_hours: number;
  splash_creative_url: string | null;
  splash_creative_scale: number;
  splash_creative_animation: "none" | "soft_zoom" | "stadium_bounce" | "pulse_glow" | "slide_pan";
  splash_sound_variant: AdSplashSoundVariant;
  created_at: string;
  updated_at: string;
};

export type AdCampaignEvent = {
  id: string;
  campaign_id: string;
  user_id: string | null;
  anon_id: string | null;
  event_type: "impression" | "click" | "dismiss";
  placement: string;
  source_path: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

/**
 * LA FICHA QUE LA PERSONA YA TIENE, PARA NO VOLVER A CARGARLA (16/10/2026).
 *
 * Es con lo que la app PRECARGA el formulario cuando alguien entra a un equipo por una invitacion: el
 * nombre, el apodo, el dorsal y el puesto que ya cargo alguna vez. De donde sale cada dato, y por que en
 * ese orden, esta escrito en `lib/arena-data.ts`, donde se arma.
 */
export type ArenaFichaReutilizable = {
  alias: string | null;
  displayName: string | null;
  jerseyNumber: number | null;
  position: string | null;
};

export type ArenaData = {
  source: "supabase" | "demo";
  configured: boolean;
  user: SessionUser | null;
  activeTournament: ArenaTournament | null;
  tournaments: ArenaTournament[];
  tournamentPosts: TournamentPost[];
  tournamentDocuments: TournamentDocument[];
  tournamentSponsors: TournamentSponsor[];
  tournamentStaff: TournamentStaff[];
  matchEvents: MatchEvent[];
  playerSuspensions: PlayerSuspension[];
  tournamentDraws: ArenaTournamentDraw[];
  tournamentTeams: ArenaTournamentTeam[];
  teamFormations: ArenaTeamFormation[];
  venues: ArenaVenue[];
  teams: ArenaTeam[];
  players: ArenaPlayer[];
  /** Lo que la persona ya cargo en su ficha, para precargar la proxima. Ver `ArenaFichaReutilizable`. */
  miFicha: ArenaFichaReutilizable | null;
  matches: ArenaMatch[];
  friendlyMatches: FriendlyMatch[];
  standings: ArenaTeam[];
  paymentRequests: PaymentRequest[];
  paymentMessages: PaymentMessage[];
  supportTickets: SupportTicket[];
  supportMessages: SupportMessage[];
  legalAcceptances: LegalAcceptance[];
  entitlements: AccountEntitlement[];
  /*
    LOS EQUIPOS QUE TIENEN EQUIPO PRO PARA ESTA PERSONA (16/10/2026).
    Es la fuente unica que lee la pantalla (`hasTeamProAccess`), y NO son solo los beneficios propios:
    incluye los equipos donde la persona es JUGADOR de un club que pago. La regla vive en
    `lib/beneficios-de-equipo.ts` y la herencia la resuelve `public.equipos_con_pro_del_usuario()`.
    Se expone como lista de identificadores de equipo, porque es lo unico que hace falta preguntar:
    "¿este equipo tiene Pro?".
  */
  equiposConPro: string[];
  billingPlans: BillingPlanSetting[];
  billingPromotions: BillingPromotion[];
  userNotifications: UserNotification[];
  adCampaigns: AdCampaign[];
  liveChannels: LiveStreamChannel[];
  livePermissions: LiveStreamPermission[];
  liveEvents: LiveStreamEvent[];
  replayClips: LiveReplayClip[];
  featureFlags: AppFeatureFlag[];
};
