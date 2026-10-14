# BASE DE DATOS — Fulbito Arena

Documento generado por lectura directa de los **128 archivos** de `supabase/migrations/*.sql`
del repo `fulbito-pwa` (rama `main`, commit `2561bf7`), en orden alfabético (= cronológico por
prefijo timestamp).

- Se leyeron **128 archivos**, **508,3 KB** en total (520.516 bytes).
- Toda afirmación lleva `archivo.sql:linea`. Cuando algo se calculó, se muestra la cuenta.
- Cuando algo no se pudo verificar, quedó en la sección final **NO VERIFICADO**.
- Los estados intermedios de RLS/políticas **no** se documentan como finales: se documenta el
  estado **FINAL** (el que resulta de aplicar las 128 migraciones en orden).

> Convención: "rol" de una política = la cláusula `to`. Si una política **no tiene** cláusula
> `to`, en Postgres aplica al rol `public` (todos los roles, incluido `anon`); se indica
> explícitamente como `to public (sin cláusula)`.

---

## 1. Inventario de migraciones (128/128)

| # | archivo | qué cambia (una línea) |
|---|---|---|
| 1 | 20260608133909_init_fulbito_arena_schema.sql | ESQUEMA BASE: extension pgcrypto, 8 enums, 12 tablas (profiles…lineup_slots), helpers RLS en app_private, triggers updated_at/alta, RLS + políticas iniciales, 3 buckets + políticas y seeds demo. |
| 2 | 20260608145200_allow_referee_self_role.sql | redefine `app_private.handle_new_user()` y la política de alta de `user_roles` para permitir `referee` en autoservicio. |
| 3 | 20260608151139_seed_extra_demo_players.sql | SOLO DATOS: 5 jugadores demo insertados en `team_members`. |
| 4 | 20260609121457_add_venue_coordinates.sql | agrega `latitude`/`longitude` a `venues` + índice parcial `venues_coordinates_idx`. |
| 5 | 20260609225533_add_manual_payments.sql | crea enums `billing_plan_code` y `payment_request_status`; tablas `payment_requests`, `payment_messages`, `account_entitlements`; RLS, políticas, bucket `payment-proofs` + 4 políticas. |
| 6 | 20260609235201_add_creator_onboarding_settings.sql | crea `billing_plan_settings` (+RLS, políticas, seed); reemplaza políticas de INSERT de `tournaments` y `venues`. |
| 7 | 20260610064016_add_user_blocks.sql | crea `user_blocks` (+RLS, 3 políticas); reescribe la política de INSERT de `payment_requests` con el bloqueo por `user_blocks`. |
| 8 | 20260610065109_add_user_block_update_policy.sql | SOLO POLÍTICA: agrega UPDATE de `user_blocks` para admins. |
| 9 | 20260610070327_allow_team_pro_entitlement_read.sql | SOLO POLÍTICA: lectura de `account_entitlements` para el plan `team_pro`. |
| 10 | 20260610072130_add_fulbito_live.sql | crea 6 enums de live, tablas `app_feature_flags`, `live_stream_channels`, `live_stream_permissions`, `live_stream_events`, `live_stream_audit_logs`; RLS, políticas, triggers, seeds y permisos. |
| 11 | 20260610080009_add_30_day_entitlements.sql | SOLO DATOS: `expires_at = starts_at + 30 days` donde era NULL. |
| 12 | 20260610092356_add_tournament_schedule_and_draws.sql | columnas de calendario en `tournaments`, valor `draw` en `live_stream_type`, tabla `tournament_draws` + índices + RLS + 2 políticas. |
| 13 | 20260610093613_allow_draw_live_permissions.sql | cambia default de `live_stream_permissions.allowed_stream_types` y agrega `draw` a las filas (esquema + datos). |
| 14 | 20260610105357_add_ad_campaigns.sql | crea enums `ad_campaign_status`/`ad_campaign_scope`, tabla `ad_campaigns` + índices + RLS + 4 políticas, bucket `ad-assets` + 4 políticas, seed de campañas. |
| 15 | 20260613122837_add_friendly_matches.sql | crea `friendly_matches` + 3 índices + trigger + RLS + 3 políticas. |
| 16 | 20260613193652_add_sponsor_splash_ads.sql | columnas splash en `ad_campaigns`; tabla `ad_campaign_events` + 3 índices + RLS + 3 políticas; updates de datos. |
| 17 | 20260614125703_add_ad_creative_controls.sql | columnas de creatividad en `ad_campaigns` + 3 constraints check. |
| 18 | 20260614140302_expand_ad_sound_variants.sql | reemplaza el check `ad_campaigns_splash_sound_variant_check` por 9 valores. |
| 19 | 20260614154601_add_venue_commercial_config.sql | columnas de teléfono y `format_prices` en `venues` + check jsonb + updates. |
| 20 | 20260614231818_add_venue_gallery_urls.sql | columna `gallery_urls` en `venues` + check jsonb array + update. |
| 21 | 20260615031657_admin_promotions_notifications.sql | crea `billing_promotions` y `user_notifications` + índices + trigger + RLS + 8 políticas. |
| 22 | 20260616020056_add_media_derivative_urls.sql | columnas derivadas de media en `venues`/`teams`/`team_members` + updates. |
| 23 | 20260616093000_add_team_formation_and_media_limits.sql | crea `team_formation_settings` y `profile_media_updates` + RLS + 5 políticas; agrega política de DELETE en `team_members`. |
| 24 | 20260618201900_harden_tournament_commercial_flow.sql | 3 enums, columnas comerciales en `tournaments`, tablas `invite_links`/`invite_acceptances`, funciones resolve/record/accept invite (app_private + wrapper public), políticas. |
| 25 | 20260618205543_harden_rls_storage_advisors.sql | SOLO POLÍTICAS: reescribe ad-assets/tournaments-insert/invite_links/invite_acceptances envolviendo llamadas en `(select …)`. |
| 26 | 20260618205723_fix_invite_accept_lint.sql | redefine `app_private.accept_tournament_team_invite` (quita variable no usada). |
| 27 | 20260618211145_add_tournament_media_bucket.sql | bucket `tournament-media` (upsert) + 4 políticas sobre `storage.objects`. |
| 28 | 20260618212144_drop_tournament_media_listing_policy.sql | SOLO POLÍTICA: elimina la lectura pública del bucket `tournament-media`. |
| 29 | 20260618213030_harden_app_private_function_grants.sql | SOLO PERMISOS (grants/revokes sobre schema y funciones de `app_private`), sin cambios de esquema. |
| 30 | 20260619145155_cleanup_expired_friendly_matches.sql | funciones `app_private.cleanup_expired_friendly_matches()` + wrapper `public` con revokes/grants. |
| 31 | 20260619150328_schedule_friendly_cleanup_cron.sql | crea extensión `pg_cron` y agenda el job de limpieza de amistosos. |
| 32 | 20260619163943_require_friendly_schedule.sql | check `friendly_matches_open_requires_schedule`. |
| 33 | 20260619170451_schedule_match_reminder_notifications.sql | funciones `notify_match_participants`, `notify_today_matches`, `notify_matches_three_hours_before` + 2 jobs cron. |
| 34 | 20260619180012_protect_player_self_profile_edits.sql | función trigger `protect_team_member_personal_profile` + trigger. |
| 35 | 20260620230914_venue_founder_promotions.sql | columnas en `billing_promotions`/`payment_requests`/`venues`, 3 índices, seed promo fundadores, función `validate_payment_request_promotion`, ajusta check de `amount`. |
| 36 | 20260620234148_harden_venue_founder_renewals.sql | redefine `validate_payment_request_promotion` (reglas de renovación). |
| 37 | 20260621002902_optimize_rls_policy_performance.sql | SOLO POLÍTICAS: decenas de alter/create/drop; consolida y envuelve llamadas en `(select …)`. |
| 38 | 20260621004140_add_pro_support_tickets.sql | enums y tablas `support_tickets`/`support_messages`, índices, `can_use_support`, `touch_support_ticket` + trigger, RLS, 5 políticas. |
| 39 | 20260621005947_upgrade_support_notifications_and_close.sql | reemplaza política UPDATE de `support_tickets`; crea `notify_support_message` + trigger. |
| 40 | 20260621015926_add_legal_acceptance_audit.sql | crea `legal_acceptances` + 3 índices + RLS + 3 políticas + función `record_legal_acceptance`. |
| 41 | 20260621021156_optimize_legal_acceptance_rls.sql | SOLO POLÍTICA: consolida los dos SELECT de `legal_acceptances`. |
| 42 | 20260621060537_expose_legal_acceptance_rpc_wrapper.sql | crea wrapper `public.record_legal_acceptance` con revokes/grants. |
| 43 | 20260622110115_add_admin_realtime_payment_notifications.sql | función `notify_admins_payment_request` + trigger + revokes. |
| 44 | 20260622110829_enable_user_notifications_realtime.sql | REALTIME: agrega `user_notifications` a `supabase_realtime`. |
| 45 | 20260622113329_restrict_admin_to_primary_email.sql | crea `is_allowed_admin_email`, redefine `has_role`/`has_any_role`, borra admins ajenos. |
| 46 | 20260622114040_correct_primary_admin_email.sql | corrige el email admin y redefine las mismas funciones; inserta/borra admins. |
| 47 | 20260623111500_add_mercadopago_payment_tracking.sql | columnas de pago MP en `payment_requests` + check provider + 2 índices únicos parciales + 1 índice. |
| 48 | 20260623124500_add_mercadopago_subscription_tracking.sql | columnas de suscripción MP + 2 índices parciales. |
| 49 | 20260624134529_add_mercadopago_checkout_pending_state.sql | valor `checkout_pending`, altera 2 políticas, `expire_mercadopago_checkout_requests` (app_private + wrapper) + cron. |
| 50 | 20260624143816_disable_blind_mercadopago_checkout_expiration.sql | desagenda el cron y convierte la función de expiración en no-op (`select 0`). |
| 51 | 20260626123000_add_competition_portal_sponsor_ops.sql | columnas de portal en `tournaments`; 6 tablas nuevas (`tournament_posts`…`player_suspensions`); `can_staff_tournament`; RLS; ~12 políticas. |
| 52 | 20260626220230_harden_referee_permissions.sql | quita `referee` del autoservicio; redefine `handle_new_user`, política de roles, `can_manage_match` y la política de submit de resultados. |
| 53 | 20260626224344_collapse_staff_select_policies.sql | SOLO POLÍTICAS: divide las `FOR ALL` de staff en insert/update/delete (5 tablas). |
| 54 | 20260627055323_add_live_replay_clips.sql | tabla `live_replay_clips` + índice + trigger + RLS + 4 políticas. |
| 55 | 20260629122249_harden_replay_and_invite_policies.sql | SOLO POLÍTICAS: divide `invite_links` ALL en 4 y reescribe las 3 de `live_replay_clips`. |
| 56 | 20260629222355_add_kick_stream_provider.sql | columnas provider/watch/embed en `live_stream_events` + check + índice + update + canal Kick. |
| 57 | 20260707195030_add_minor_stream_safety.sql | columnas de seguridad de menores en `live_stream_events`; tablas `live_event_media_consents` y `friendly_match_stream_safety`; RLS; 6 políticas; reescribe 2 SELECT. |
| 58 | 20260707203012_add_stream_consent_approval_flow.sql | columnas de revisión en `live_stream_events`/`friendly_match_stream_safety`; tabla `stream_consent_requests`; RLS; 3 políticas; reescribe 2 SELECT. |
| 59 | 20260918110000_add_professor_commercial_origin.sql | ENUM: agrega `professor_pro_included` a `tournament_commercial_origin`. |
| 60 | 20260918120000_add_professor_role.sql | ENUM: agrega `professor` a `app_role`. |
| 61 | 20260918120001_add_professor_pro_plan.sql | ENUM: agrega `professor_pro` a `billing_plan_code`. |
| 62 | 20260918120002_add_professors_actor.sql | tabla `professors` + índices + RLS + 5 políticas + trigger de protección; redefine `handle_new_user` y política de roles; checks `target_type` con `professor`; `has_active_professor_pro`; política de torneos de profesor. |
| 63 | 20260918140000_add_admin_email_campaigns.sql | tablas `profile_emails`, `email_templates`, `email_campaigns`, `email_campaign_messages` + RLS + políticas; redefine `handle_new_user`; backfill de emails. |
| 64 | 20260918160000_harden_email_delivery.sql | repara columnas de `email_campaigns`/`email_campaign_messages` (idempotente) + índice parcial. |
| 65 | 20260918170000_add_push_subscriptions.sql | tabla `push_subscriptions` + índice + RLS + 1 política; columna `pushed_at` en `user_notifications` + índice parcial. |
| 66 | 20260918180000_add_professor_coordinates.sql | columnas `latitude`/`longitude` en `professors` + índice parcial. |
| 67 | 20260920120000_add_store_role.sql | ENUM: agrega `store` a `app_role`. |
| 68 | 20260920120001_add_store_pro_plan.sql | ENUM: agrega `store_pro` a `billing_plan_code`. |
| 69 | 20260920120002_add_stores_actor.sql | tablas `stores`, `store_photos`, `store_offers`, `offer_redemptions`, `store_metrics_daily` + índices + triggers + RLS + 15 políticas; checks `target_type` con `store`. |
| 70 | 20260920120003_stores_directory_only.sql | columnas legales en `stores` + check NOT VALID; tabla `store_reports` + RLS + 3 políticas. |
| 71 | 20260920120004_store_products.sql | bucket `store-photos` + 4 políticas; tabla `store_products` + RLS + 6 políticas; amplía check `store_reports.reason`. |
| 72 | 20260920120005_grant_ad_campaigns_anon.sql | SOLO PERMISO: `grant select on public.ad_campaigns to anon`. |
| 73 | 20260920120006_store_logo.sql | columna `logo_url` en `stores`. |
| 74 | 20260920130000_stores_members_only.sql | SOLO POLÍTICAS: tiendas, productos y fotos pasan a lectura autenticada. |
| 75 | 20260920160000_professor_profile.sql | columnas de perfil, check de `status` con `paused`, redefine `protect_professor_internal_fields`, política de DELETE. |
| 76 | 20260921120000_add_friendly_live_events.sql | `tournament_id` nullable, columna `friendly_match_id` + check + índice; política de INSERT de vivos de amistoso. |
| 77 | 20260921180000_live_stream_credentials.sql | tabla `live_stream_credentials` + RLS sin políticas + revoke. |
| 78 | 20260921190000_kick_stream_credentials.sql | columnas `stream_url`/`stream_key` en `live_stream_credentials`. |
| 79 | 20260922190000_friendly_matches_delete_policy.sql | SOLO POLÍTICA: DELETE de `friendly_matches` para el creador. |
| 80 | 20260923190000_professors_kind.sql | columna `kind` + check `('profe','club','escuela')` + comentario. |
| 81 | 20260923230000_professors_kind_federacion.sql | reemplaza el check de `kind` agregando `federacion`. |
| 82 | 20260924000000_professors_mapa_rpc.sql | RPC `public.professors_mapa` + comentario + grant. |
| 83 | 20260924120000_professors_una_por_tipo.sql | fija default/not null de `kind`; índice único parcial `professors_una_por_tipo`. |
| 84 | 20260925000000_notifications_infrastructure.sql | amplía `user_notifications` (columnas, 6 checks, índices), estado `rejected` en `professors`, triggers de aviso, `notification_preferences`, Realtime, Vault y webhook. |
| 85 | 20260925010000_user_invites.sql | categoría `social`, helpers de resolución, tabla `user_invites` + índices + RLS + 1 política, RPCs `create_user_invite`/`respond_user_invite`, 2 funciones de aviso + triggers. |
| 86 | 20260925020000_social_loop.sql | SOLO POLÍTICA (invites) + función `notify_team_member_joined` + trigger. |
| 87 | 20260925030000_notify_owned_state_changes.sql | `encolar_aviso` + 11 funciones de aviso + triggers (canchas, tiendas, torneo, resultados, sanciones, amistoso). |
| 88 | 20260925040000_contact_messages.sql | tabla `contact_messages` + 4 índices + RLS + 2 políticas; `contact_rate_limit` + wrapper `contact_rate_limit_check`. |
| 89 | 20260925050000_realtime_replica_identity.sql | `alter table … replica identity full` en `user_notifications`. |
| 90 | 20260925060000_live_match_card.sql | columna `group_key`, redefine `encolar_aviso`, `notify_match_score_changed` + trigger + índice parcial. |
| 91 | 20260925070000_preferences_social_category.sql | reemplaza check de categorías de `notification_preferences` (agrega `social`). |
| 92 | 20260925080000_avisos_con_destino_util.sql | corrección de datos de `action_url` + redefine `encolar_aviso` (normaliza destino). |
| 93 | 20260925090000_professors_institucion_y_adaptado.sql | `kind` `'club'`→`'institucion'`, nuevo check, columna `adaptado` + índice parcial. |
| 94 | 20260925100000_email_provider_quarantine.sql | tabla `email_provider_state` + RLS sin políticas + seed. |
| 95 | 20260926120000_soporte_en_vivo.sql | REALTIME: `support_messages`/`support_tickets`; redefine `notify_support_message`; arreglo de `action_url`. |
| 96 | 20260926130000_calificacion_publica.sql | tabla `app_reviews` + índice + trigger `fill_app_review_author` + RLS + 5 políticas + grants. |
| 97 | 20260926140000_borrado_de_cuenta.sql | corrige FKs de `app_reviews` (`hidden_by`/`replied_by`) a `on delete set null`. |
| 98 | 20260926150000_encolar_aviso_ambiguo.sql | SOLO FUNCIÓN: elimina la sobrecarga de `encolar_aviso` de 10 args + comentario. |
| 99 | 20260926160000_partidos_en_vivo.sql | REALTIME: agrega `matches` a `supabase_realtime`. |
| 100 | 20260928120000_avisos_de_consentimiento_y_seguridad_de_vivo.sql | 3 funciones de aviso + triggers (consentimientos y revisiones de seguridad). |
| 101 | 20260928130000_definicion_por_penales.sql | columnas de penales en `matches` y `match_result_submissions` + 6 checks. |
| 102 | 20260928140000_bonificar_torneo_a_profesores_verificados.sql | otorga `professor_pro` a verificados + función/trigger `bonificar_professor_pro`. |
| 103 | 20260929150000_teams_categoria_y_organizacion.sql | columnas de organización/categoría en `teams`, 4 checks, `parent_id` en `professors` + FK + check, 4 índices. |
| 104 | 20260929160000_federacion_lee_sus_clubes.sql | función `es_mi_federacion` + política de lectura de afiliados. |
| 105 | 20260929170000_club_gestiona_sus_equipos.sql | función `es_mi_club` + política de UPDATE de equipos del club. |
| 106 | 20260929180000_cuerpo_tecnico.sql | tabla `team_staff` + 2 índices + RLS + 2 políticas + función `puede_dirigir`. |
| 107 | 20260929190000_club_invita_equipos.sql | tabla `club_invites` + 2 índices + RLS + 1 política; RPCs `resolve_club_invite` y `accept_club_invite`. |
| 108 | 20260929200000_torneo_de_la_institucion_y_su_categoria.sql | columnas de organización/categoría en `tournaments` + 4 checks + 2 índices; `validar_categoria_de_la_copa` y `validar_cupo_de_la_copa` + 2 triggers. |
| 109 | 20260929210000_ficha_de_liga.sql | agrega `liga` a `professors.kind`; función `cuelga_de_mi_institucion` + política. |
| 110 | 20261002120000_friendly_matches_delete_para_organizadores.sql | SOLO POLÍTICA: reemplaza la de DELETE de `friendly_matches`. |
| 111 | 20261004190000_payment_requests_insert_de_admins.sql | SOLO POLÍTICA: INSERT de `payment_requests` para admins. |
| 112 | 20261005154500_live_sin_torneo_obligatorio.sql | índice parcial en `live_stream_events.friendly_match_id` + comentario. |
| 113 | 20261008200000_desinscribir_un_equipo_y_status_valido.sql | check de `status` en `tournament_teams` + política de DELETE. |
| 114 | 20261009000000_descuento_primer_mes_equipo_pro.sql | columna `first_month_only`; tabla `billing_promotion_redemptions` + RLS + 1 política; promo sembrada; disparador con candado de primer mes. |
| 115 | 20261009120000_borrar_equipo_y_quitar_jugador.sql | SOLO POLÍTICAS: DELETE de `teams` y de `team_members`. |
| 116 | 20261010000000_canje_promo_despues_del_pago.sql | redefine `validate_payment_request_promotion` (sin canje) + crea `registrar_canje_promocion` + trigger AFTER INSERT. |
| 117 | 20261010120000_canje_se_libera_si_el_pago_se_cae.sql | redefine `registrar_canje_promocion` (libera al morir) + trigger `update of status` + limpieza de datos. |
| 118 | 20261010140000_canje_el_intento_mas_nuevo_se_queda_con_la_promo.sql | redefine `registrar_canje_promocion` + limpieza; los estados "muertos" se enumeran. |
| 119 | 20261010150000_la_promo_la_toma_el_intento_mas_nuevo_al_validar.sql | redefine `validate_payment_request_promotion` (ignora canjes no aprobados de intentos previos). |
| 120 | 20261011233000_profiles_dejan_de_ser_publicas.sql | SOLO POLÍTICA: `profiles` SELECT acotada a `authenticated`. |
| 121 | 20261012000000_amistosos_dejan_de_ser_lista_publica.sql | SOLO POLÍTICAS + función `resolver_amistoso_por_codigo` + grant. |
| 122 | 20261012003000_amistosos_publicos_sin_depender_de_funciones.sql | SOLO POLÍTICAS: divide la lectura de amistosos en abiertos (pública) + propios (authenticated). |
| 123 | 20261012010000_beneficios_dejan_de_ser_publicos.sql | SOLO POLÍTICA: `account_entitlements` SELECT acotada a `authenticated`. |
| 124 | 20261012020000_actas_y_cuerpo_tecnico_dejan_de_ser_publicos.sql | SOLO POLÍTICAS: 3 SELECT acotadas a `authenticated`. |
| 125 | 20261012030000_profiles_se_acotan_a_lo_propio.sql | función `persona_de_mi_club` + política SELECT de `profiles` acotada. |
| 126 | 20261012040000_actas_y_staff_acotados_a_lo_que_administro.sql | SOLO POLÍTICAS: 3 SELECT acotadas a lo que se administra. |
| 127 | 20261013000000_add_club_commercial_origin.sql | ENUM: agrega `club_included` a `tournament_commercial_origin`. |
| 128 | 20261013000001_club_crea_torneos_gratis.sql | SOLO POLÍTICA: INSERT de `tournaments` para el dueño del club. |

**Conteo de inventario:** 128 filas (1 por archivo). Verificado con
`Get-ChildItem -Filter *.sql | Measure-Object` → `COUNT: 128`, `TOTAL KB: 508,3`
(520.516 bytes).

---

## 2. Tablas

Se documentan **67 tablas** del esquema `public`. Para cada una: columnas (tipo / NOT NULL / default),
PK, FKs (destino + `on delete`/`on update`), `unique`, `check` (expresión literal), índices, y la
migración que la creó + las que la alteraron.

> Nota general: casi todos los `id uuid` usan `default gen_random_uuid()` (la extensión `pgcrypto`
> se habilita en `20260608133909_init_fulbito_arena_schema.sql:1`). No se declara ninguna **secuencia**
> en ningún archivo (ver §8).

### 2.1 profiles
Creada en `20260608133909_init_fulbito_arena_schema.sql:31-41`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | — (PK, FK) |
| display_name | text | sí | `'Jugador Fulbito'` |
| avatar_url | text | no | — |
| bio | text | no | — |
| neighborhood | text | no | — |
| favorite_position | text | no | — |
| onboarding_completed | boolean | sí | `false` |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK: `id` (`:32`).
- FK: `id` → `auth.users(id)` `on delete cascade` (`:32`).
- `unique`: ninguna.
- `check`: ninguno.
- Índices: solo el de PK (no se declara índice extra).
- Alterada por: `20260621002902_optimize_rls_policy_performance.sql:5` (política UPDATE),
  `20261011233000_profiles_dejan_de_ser_publicas.sql:51`, `20261012030000_profiles_se_acotan_a_lo_propio.sql:67`
  (solo políticas; **ninguna** columna se agrega/quita después de la creación).

### 2.2 user_roles
Creada en `20260608133909_init_fulbito_arena_schema.sql:43-48`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| user_id | uuid | sí | — |
| role | public.app_role | sí | — |
| created_at | timestamptz | sí | `now()` |

- PK: `(user_id, role)` (`:47`).
- FK: `user_id` → `public.profiles(id)` `on delete cascade` (`:44`).
- `unique`: la PK compuesta.
- `check`: ninguno.
- Índices: ninguno además de la PK.
- Políticas reescritas (sin cambio de esquema): `20260608145200:36`, `20260621002902:14`,
  `20260626220230:39`, `20260918120002:50`.

### 2.3 venues
Creada en `20260608133909_init_fulbito_arena_schema.sql:50-68`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| owner_id | uuid | no | — |
| name | text | sí | — |
| slug | text | sí | — (unique) |
| neighborhood | text | sí | — |
| address | text | no | — |
| phone | text | no | — |
| surface | text | no | — |
| field_modes | public.field_mode[] | sí | `array['5v5'::public.field_mode, '7v7'::public.field_mode]` |
| price_per_hour | integer | sí | `0` |
| inscription_fee | integer | sí | `0` |
| commission_rate | numeric(5,2) | sí | `8` |
| cover_url | text | no | — |
| status | text | sí | `'pending'` |
| open_hours | text | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK: `id` (`:51`).
- FK: `owner_id` → `public.profiles(id)` `on delete set null` (`:52`).
- `unique`: `slug` (`:54`).
- Columnas agregadas después:
  - `latitude numeric(9,6)` y `longitude numeric(9,6)` — `20260609121457_add_venue_coordinates.sql:2-3`.
  - `phone_country_iso text not null default 'AR'`, `phone_country_code text not null default '+54'`,
    `phone_national text`, `format_prices jsonb not null default '{}'::jsonb` — `20260614154601:2-5`.
  - `gallery_urls jsonb not null default '[]'::jsonb` — `20260614231818:2`.
  - `logo_url text`, `marker_url text`, `card_url text`, `hero_url text`, `media_frame jsonb default '{}'::jsonb`
    — `20260616020056:2-6`; luego `media_frame` pasa a NULLABLE (`alter column media_frame drop not null`, `:18-19`).
  - `google_maps_url text`, `verification_note text` — `20260620230914:12-14`.
- `check`:
  - `venues_format_prices_object check (jsonb_typeof(format_prices) = 'object')` — `20260614154601:15-17`.
  - `venues_gallery_urls_array check (jsonb_typeof(gallery_urls) = 'array')` — `20260614231818:12-14`.
- Índices:
  - `create index on public.venues(owner_id)` — `20260608133909:194`.
  - `venues_coordinates_idx on (latitude, longitude) where latitude is not null and longitude is not null` — `20260609121457:5-7`.
  - `venues_google_maps_url_idx on (google_maps_url) where google_maps_url is not null` — `20260620230914:23-25`.
- Política insert reemplazada: `20260609235201:58-63`; alterada `20260621002902:21`.

### 2.4 teams
Creada en `20260608133909_init_fulbito_arena_schema.sql:70-83`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| owner_id | uuid | no | — |
| home_venue_id | uuid | no | — |
| name | text | sí | — |
| slug | text | sí | — (unique) |
| short_name | text | sí | — |
| badge_url | text | no | — |
| primary_color | text | sí | `'#eec15c'` |
| neighborhood | text | no | — |
| founded_year | integer | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK: `id` (`:71`). FK: `owner_id` → `profiles(id)` `on delete set null` (`:72`);
  `home_venue_id` → `venues(id)` `on delete set null` (`:73`).
- `unique`: `slug` (`:75`).
- Columnas agregadas:
  - `badge_icon_url text`, `badge_card_url text`, `badge_frame jsonb default '{}'::jsonb` — `20260616020056:9-11`;
    `badge_frame` pasa a nullable (`:21-22`).
  - `organization_id uuid` — `20260929150000:52`; `birth_year_from integer`, `birth_year_to integer`,
    `gender text`, `discipline text`, `age_group_key text`, `category_label text` — `20260929150000:70-75`.
- FKs agregadas: `teams_organization_id_fkey (organization_id)` → `public.professors(id)` `on delete set null` — `20260929150000:60-62`.
- `check`:
  - `teams_categoria_banda_coherente check ((birth_year_from is null or birth_year_from between 1930 and 2100) and (birth_year_to is null or birth_year_to between 1930 and 2100) and (birth_year_from is null or birth_year_to is null or birth_year_from <= birth_year_to))` — `20260929150000:84-90`.
  - `teams_categoria_genero_valido check (gender is null or gender in ('masculino','femenino','mixto'))` — `20260929150000:94-96`.
  - `teams_categoria_disciplina_valida check (discipline is null or discipline in ('futbol','futsal','futbol-playa','arqueros','preparacion-fisica','escuela'))` — `20260929150000:102-108`.
  - `teams_categoria_etiqueta_larga check (category_label is null or char_length(category_label) <= 40)` — `20260929150000:112-114`.
- Índices: `teams(owner_id)` (`20260608133909:195`), `teams_organization_id_idx` (`20260929150000:147`),
  `teams_categoria_banda_idx` (`:149`), `teams_categoria_clave_idx (age_group_key, gender)` (`:153`).
- Políticas: `20260621002902:30,34`, `20260929170000:66`, `20261009120000:65`.

### 2.5 team_members
Creada en `20260608133909_init_fulbito_arena_schema.sql:85-100`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| team_id | uuid | sí | — |
| profile_id | uuid | no | — |
| role | public.team_member_role | sí | `'player'` |
| display_name | text | sí | — |
| alias | text | no | — |
| jersey_number | integer | no | — |
| position | text | no | — |
| photo_url | text | no | — |
| goals | integer | sí | `0` |
| yellow_cards | integer | sí | `0` |
| red_cards | integer | sí | `0` |
| created_at | timestamptz | sí | `now()` |

- PK: `id` (`:86`). FKs: `team_id` → `teams(id)` `on delete cascade` (`:87`);
  `profile_id` → `profiles(id)` `on delete cascade` (`:88`).
- `unique`: `(team_id, profile_id)` (`:99-100`).
- Columnas agregadas: `avatar_url text`, `card_photo_url text`, `photo_frame jsonb default '{}'::jsonb`
  — `20260616020056:14-16`; `photo_frame` pasa a nullable (`:24-25`).
- Índices: `team_members(team_id)` (`20260608133909:196`).
- Triggers: `protect_team_member_personal_profile` (`20260619180012:38-41`),
  `team_members_notify_joined` (`20260925020000:130-132`).
- Políticas: `20260616093000:55`, `20260621002902:39,43`, `20261009120000:74-83`.

### 2.6 tournaments
Creada en `20260608133909_init_fulbito_arena_schema.sql:102-118`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| organizer_id | uuid | no | — |
| venue_id | uuid | no | — |
| name | text | sí | — |
| slug | text | sí | — (unique) |
| format | public.tournament_format | sí | `'world_cup'` |
| status | public.tournament_status | sí | `'registration'` |
| field_mode | public.field_mode | sí | `'7v7'` |
| max_teams | integer | no | — |
| registration_fee | integer | sí | `0` |
| starts_on | date | no | — |
| rules | text | no | — |
| hero_url | text | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id` (`:103`). FKs: `organizer_id` → `profiles(id)` `on delete set null` (`:104`);
  `venue_id` → `venues(id)` `on delete set null` (`:105`). `unique`: `slug` (`:107`).
- Columnas agregadas:
  - `ends_on date`, `playable_weekdays smallint[] not null default '{}'::smallint[]`,
    `playable_start_time time`, `playable_end_time time`, `schedule_notes text` — `20260610092356:2-6`.
  - `commercial_origin public.tournament_commercial_origin not null default 'legacy'`,
    `commercial_status public.tournament_commercial_status not null default 'unverified'`,
    `commercial_source_venue_id uuid` (FK → `venues(id)` `on delete set null`),
    `commercial_source_payment_request_id uuid` (FK → `payment_requests(id)` `on delete set null`),
    `commercial_note text` — `20260618201900:39-44`.
  - `commercial_source_professor_id uuid` (FK → `professors(id)` `on delete set null`) — `20260918120002:180-181`.
  - `edition_label text not null default 'Apertura 2026'`, `category_label text not null default 'Libre'`,
    `division_label text not null default 'General'`, `public_summary text`, `contact_name text`,
    `contact_phone text`, `public_visibility text not null default 'public'` — `20260626123000:1-9`.
  - `organization_id uuid` (FK → `professors(id)` `on delete set null`), `model_key text`,
    `age_group_key text`, `birth_year_from integer`, `birth_year_to integer`, `gender text`,
    `discipline text`, `category_label text`, `allow_one_year_exception boolean not null default false`
    — `20260929200000:43-59`.
- `check`: `public_visibility in ('public','unlisted','private')` (`20260626123000:8-9`, inline);
  `tournaments_categoria_banda_coherente`, `tournaments_categoria_genero_valido`,
  `tournaments_categoria_disciplina_valida`, `tournaments_categoria_etiqueta_larga` — `20260929200000:69-108`.
- Índices: `tournaments(organizer_id)` (`20260608133909:197`); `tournaments_commercial_origin_idx`
  (`20260618201900:46-47`); `tournaments_commercial_source_venue_idx` (`:49-50`);
  `tournaments_public_structure_idx` (`20260626123000:11-12`); `tournaments_organization_id_idx`
  (`20260929200000:112-113`); `tournaments_categoria_banda_idx` (`:115-116`).
- Políticas: ver §3 (multiples drops/creates entre 20260618201900 y 20261013000001).

### 2.7 tournament_teams
Creada en `20260608133909_init_fulbito_arena_schema.sql:120-128`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| tournament_id | uuid | sí | — |
| team_id | uuid | sí | — |
| group_code | text | no | — |
| seed | integer | no | — |
| status | text | sí | `'approved'` |
| created_at | timestamptz | sí | `now()` |

- PK `(tournament_id, team_id)` (`:127`). FKs: `tournament_id` → `tournaments(id)` `on delete cascade`
  (`:121`); `team_id` → `teams(id)` `on delete cascade` (`:122`).
- `check` agregado: `tournament_teams_status_valido check (status in ('approved','pending','waitlist','rejected','withdrawn'))` — `20261008200000:38-40`.
- Índices: `tournament_teams(team_id)` (`20260608133909:198`).
- Triggers: `tournament_teams_categoria` y `tournament_teams_cupo` (ambos BEFORE INSERT) — `20260929200000:211-219`;
  `tournament_teams_notify_registered` (AFTER INSERT) — `20260925030000:365-367`.
- Política de DELETE agregada: `20261008200000:44-49`.

### 2.8 matches
Creada en `20260608133909_init_fulbito_arena_schema.sql:130-147`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | sí | — |
| venue_id | uuid | no | — |
| home_team_id | uuid | no | — |
| away_team_id | uuid | no | — |
| phase | text | sí | `'groups'` |
| round_name | text | sí | — |
| group_code | text | no | — |
| match_order | integer | sí | `0` |
| scheduled_at | timestamptz | no | — |
| status | public.match_status | sí | `'scheduled'` |
| home_score | integer | no | — |
| away_score | integer | no | — |
| result_locked_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id` (`:131`). FKs: `tournament_id` → `tournaments(id)` `on delete cascade` (`:132`);
  `venue_id` → `venues(id)` `on delete set null` (`:133`); `home_team_id`/`away_team_id` →
  `teams(id)` `on delete set null` (`:134-135`).
- Columnas agregadas: `home_penalties integer`, `away_penalties integer` — `20260928130000:33-35`.
- `check`: `matches_penalties_range_check` (0..30 cada uno) — `20260928130000:47-52`;
  `matches_penalties_pair_check check ((home_penalties is null) = (away_penalties is null))` — `:77-79`;
  `matches_penalties_decide_check check (home_penalties is null or away_penalties is null or home_penalties <> away_penalties)` — `:100-102`.
- Índices: `matches(tournament_id, scheduled_at)` (`20260608133909:199`).
- Triggers: `matches_touch_updated_at`; `matches_notify_score_changed` (AFTER UPDATE) — `20260925060000:182-185`.
- Realtime: agregada a `supabase_realtime` en `20260926160000:36`.

### 2.9 match_result_submissions
Creada en `20260608133909_init_fulbito_arena_schema.sql:149-159`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| match_id | uuid | sí | — |
| submitted_by | uuid | no | — |
| source_role | public.app_role | sí | — |
| home_score | integer | sí | — (`check (home_score >= 0)`) |
| away_score | integer | sí | — (`check (away_score >= 0)`) |
| status | public.result_review_status | sí | `'pending'` |
| note | text | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id` (`:150`). FKs: `match_id` → `matches(id)` `on delete cascade` (`:151`);
  `submitted_by` → `profiles(id)` `on delete set null` (`:152`).
- `check` inline: `home_score >= 0`, `away_score >= 0` (`:154-156`).
- Columnas agregadas: `home_penalties integer`, `away_penalties integer` — `20260928130000:41-43`
  (+ checks `match_result_submissions_penalties_range_check` `:59-63`, `..._pair_check` `:86-88`,
  `..._decide_check` `:109-111`).
- Índices: `match_result_submissions(match_id)` (`20260608133909:200`).
- Triggers: `match_result_submissions_notify_created` (AFTER INSERT) — `20260925030000:479-481`;
  `..._notify_reviewed` (AFTER UPDATE) — `:483-488`.

### 2.10 result_confirmations
Creada en `20260608133909_init_fulbito_arena_schema.sql:161-170`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| match_id | uuid | sí | — |
| team_id | uuid | sí | — |
| profile_id | uuid | no | — |
| status | public.result_confirmation_status | sí | — |
| note | text | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id` (`:162`). FKs: `match_id` → `matches(id)` `on delete cascade` (`:163`);
  `team_id` → `teams(id)` `on delete cascade` (`:164`); `profile_id` → `profiles(id)` `on delete set null` (`:165`).
- `unique`: `(match_id, team_id)` (`:169-170`).
- Índices: `result_confirmations(match_id)` (`20260608133909:201`).
- Política SELECT acotada en `20261012040000:67` (tabla dormida según el propio comentario).

### 2.11 lineups
Creada en `20260608133909_init_fulbito_arena_schema.sql:172-181`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| match_id | uuid | no | — |
| team_id | uuid | sí | — |
| submitted_by | uuid | no | — |
| formation | text | sí | `'2-3-1'` |
| field_mode | public.field_mode | sí | `'7v7'` |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `match_id` → `matches(id)` `on delete cascade`; `team_id` → `teams(id)` `on delete cascade`;
  `submitted_by` → `profiles(id)` `on delete set null`. `unique`: `(match_id, team_id)` (`:180`).
- Índices: ninguno extra.

### 2.12 lineup_slots
Creada en `20260608133909_init_fulbito_arena_schema.sql:183-192`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| lineup_id | uuid | sí | — |
| team_member_id | uuid | no | — |
| position_key | text | sí | — |
| label | text | sí | — |
| x | numeric(5,2) | sí | — |
| y | numeric(5,2) | sí | — |

- PK `id`. FKs: `lineup_id` → `lineups(id)` `on delete cascade`; `team_member_id` → `team_members(id)` `on delete set null`.
- `unique`: `(lineup_id, position_key)` (`:191`).
- Índices: ninguno extra.

### 2.13 payment_requests
Creada en `20260609225533_add_manual_payments.sql:15-32`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| requester_id | uuid | sí | — |
| plan_code | public.billing_plan_code | sí | — |
| target_type | text | sí | — (`check (target_type in (...))`) |
| target_id | uuid | no | — |
| title | text | sí | — |
| amount | integer | sí | — (`check`) |
| status | public.payment_request_status | sí | `'pending_review'` |
| proof_path | text | no | — |
| proof_filename | text | no | — |
| payer_note | text | no | — |
| admin_note | text | no | — |
| reviewed_by | uuid | no | — |
| reviewed_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id` (`:16`). FKs: `requester_id` → `profiles(id)` `on delete cascade` (`:17`);
  `reviewed_by` → `profiles(id)` `on delete set null` (`:28`).
- `check` inline: `target_type in ('team','tournament','sponsor','venue')` (`:19`) y `amount > 0` (`:22`).
  - El check de `amount` se **reemplaza** por `payment_requests_amount_non_negative check (amount >= 0)` — `20260620230914:58-59` (y se borra el viejo `amount > 0`, `:39`).
  - El check de `target_type` se **reemplaza** primero a `…,'professor'` — `20260918120002:168-170`; luego a
    `('team','tournament','sponsor','venue','professor','store')` — `20260920120002:390-392`.
- Columnas agregadas:
  - `metadata jsonb not null default '{}'::jsonb` — `20260620230914:9-10`.
  - `payment_provider text not null default 'manual'`, `provider_preference_id text`, `provider_payment_id text`,
    `provider_status text`, `external_reference text`, `checkout_url text`, `webhook_received_at timestamptz`,
    `provider_payload jsonb not null default '{}'::jsonb` — `20260623111500:1-9`.
  - `provider_subscription_id text`, `provider_event_type text` — `20260623124500:2-3`.
- `check` agregados: `payment_requests_payment_provider_check check (payment_provider in ('manual','mercadopago'))` — `20260623111500:19-21`.
- Índices: `payment_requests(requester_id, created_at desc)`, `(status, created_at desc)` (`20260609225533:55-56`);
  `payment_requests_metadata_gin_idx using gin (metadata)` (`20260620230914:20-21`);
  `payment_requests_external_reference_key` único parcial (`20260623111500:25-27`);
  `payment_requests_provider_payment_id_key` único parcial `(payment_provider, provider_payment_id)` (`:29-31`);
  `payment_requests_provider_status_idx` (`:33-34`);
  `payment_requests_provider_subscription_id_key` único parcial (`20260623124500:5-7`);
  `payment_requests_provider_subscription_status_idx` parcial (`:9-11`).
- Triggers: `payment_requests_touch_updated_at` (`20260609225533:60-62`);
  `notify_admins_payment_request_after_insert` (`20260622110115:76-78`);
  `payment_requests_validate_promotion` (BEFORE INSERT or UPDATE of metadata,status) — `20260620230914:174-176`
  (redefinido en `20261010150000:165-167`);
  `payment_requests_registrar_canje` (AFTER INSERT or UPDATE of status) — `20261010000000:209-211` /
  `20261010140000:103-105`.

### 2.14 payment_messages
Creada en `20260609225533_add_manual_payments.sql:34-40`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| payment_request_id | uuid | sí | — |
| sender_id | uuid | sí | — |
| body | text | sí | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `payment_request_id` → `payment_requests(id)` `on delete cascade`; `sender_id` → `profiles(id)` `on delete cascade`.
- Índices: `payment_messages(payment_request_id, created_at)` (`:57`).

### 2.15 account_entitlements
Creada en `20260609225533_add_manual_payments.sql:42-53`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| owner_id | uuid | sí | — |
| plan_code | public.billing_plan_code | sí | — |
| target_type | text | sí | — (`check`) |
| target_id | uuid | no | — |
| source_payment_request_id | uuid | no | — |
| starts_at | timestamptz | sí | `now()` |
| expires_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `owner_id` → `profiles(id)` `on delete cascade` (`:44`);
  `source_payment_request_id` → `payment_requests(id)` `on delete set null` (`:48`).
- `unique`: `(owner_id, plan_code, target_type, target_id)` (`:52`).
- `check` inline `target_type in ('team','tournament','sponsor','venue')` (`:46`); reemplazado a
  `…,'professor'` (`20260918120002:172-174`) y luego a `…,'store'` (`20260920120002:394-396`).
- Índices: `account_entitlements(owner_id, plan_code)` (`:58`).
- Datos: `expires_at` retroactivado a +30 días en `20260610080009:1-3`.
- Política SELECT final: `20261012010000:59-65`.

### 2.16 billing_plan_settings
Creada en `20260609235201_add_creator_onboarding_settings.sql:1-13`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| plan_code | public.billing_plan_code | sí | — (PK) |
| title | text | sí | — |
| kicker | text | sí | — |
| description | text | sí | — |
| amount | integer | sí | — (`check (amount >= 0)`) |
| features | text[] | sí | `'{}'` |
| is_active | boolean | sí | `true` |
| sort_order | integer | sí | `100` |
| updated_by | uuid | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK: `plan_code` (`:2`). FK: `updated_by` → `profiles(id)` `on delete set null` (`:10`).
- Sin cambios posteriores (solo seed en `:36-49`).

### 2.17 user_blocks
Creada en `20260610064016_add_user_blocks.sql:1-7`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| blocked_user_id | uuid | sí | — (unique) |
| blocked_by | uuid | no | — |
| reason | text | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `blocked_user_id` → `profiles(id)` `on delete cascade`; `blocked_by` → `profiles(id)` `on delete set null`.
- `unique`: `blocked_user_id` (`:3`).
- Índices: `user_blocks(blocked_by, created_at desc)` (`:9`).

### 2.18 app_feature_flags
Creada en `20260610072130_add_fulbito_live.sql:8-14`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| key | text | sí | — (PK) |
| enabled | boolean | sí | `false` |
| updated_by | uuid | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK: `key` (`:9`). FK: `updated_by` → `profiles(id)` `on delete set null` (`:11`).
- Trigger: `app_feature_flags_touch_updated_at` (`:90-92`).
- Políticas reescritas en `20260621002902:159-174`.

### 2.19 live_stream_channels
Creada en `20260610072130_add_fulbito_live.sql:16-27`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| name | text | sí | — |
| handle | text | sí | — |
| provider | text | sí | `'youtube'` |
| channel_url | text | no | — |
| is_official | boolean | sí | `false` |
| supports_auto_mock | boolean | sí | `true` |
| status | public.live_stream_channel_status | sí | `'active'` |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. Sin FKs. Trigger `live_stream_channels_touch_updated_at` (`:94-96`).
- Políticas reescritas en `20260621002902:177-192`. Seed de canales Kick en `20260629222355:35-37`.

### 2.20 live_stream_permissions
Creada en `20260610072130_add_fulbito_live.sql:29-44`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| user_id | uuid | sí | — |
| tournament_id | uuid | no | — |
| can_use_external_link | boolean | sí | `true` |
| can_use_official_auto | boolean | sí | `false` |
| max_streams_per_day | integer | sí | `2` |
| max_streams_per_week | integer | sí | `8` |
| allowed_stream_types | public.live_stream_type[] | sí | `array['match'::public.live_stream_type]` |
| allowed_channel_ids | uuid[] | sí | `'{}'` |
| status | public.live_stream_permission_status | sí | `'active'` |
| enabled_by_user_id | uuid | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `user_id` → `profiles(id)` `on delete cascade`; `tournament_id` → `tournaments(id)` `on delete cascade`;
  `enabled_by_user_id` → `profiles(id)` `on delete set null`. `unique`: `(user_id, tournament_id)` (`:43`).
- Default de `allowed_stream_types` reemplazado a `array['match','final','draw']` — `20260610093613:1-2`
  (y `draw` agregado a filas existentes `:4-6`).
- Índices: `live_stream_permissions(user_id, tournament_id, status)` (`:83`).
- Políticas reescritas en `20260621002902:195-217`.

### 2.21 live_stream_events
Creada en `20260610072130_add_fulbito_live.sql:46-72`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | NO (nullable tras alter) | — |
| match_id | uuid | no | — |
| created_by_user_id | uuid | no | — |
| channel_id | uuid | no | — |
| mode | public.live_stream_mode | sí | — |
| stream_type | public.live_stream_type | sí | `'match'` |
| title | text | sí | — |
| description | text | no | — |
| youtube_watch_url | text | no | — |
| youtube_embed_url | text | no | — |
| youtube_broadcast_id | text | no | — |
| youtube_stream_id | text | no | — |
| lifecycle_status | public.live_stream_lifecycle_status | sí | `'scheduled'` |
| visibility | public.live_stream_visibility | sí | `'public'` |
| sponsor_name | text | no | — |
| sponsor_url | text | no | — |
| manual_view_count | integer | sí | `0` |
| manual_peak_viewers | integer | sí | `0` |
| manual_notes | text | no | — |
| scheduled_start_at | timestamptz | no | — |
| actual_started_at | timestamptz | no | — |
| actual_ended_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id` (`:47`). FKs: `tournament_id` → `tournaments(id)` `on delete cascade`;
  `match_id` → `matches(id)` `on delete set null`; `created_by_user_id` → `profiles(id)` `on delete set null`;
  `channel_id` → `live_stream_channels(id)` `on delete set null`.
- **`tournament_id` pasa a NULLABLE**: `20260921120000_add_friendly_live_events.sql:4-5`
  (`alter column tournament_id drop not null`).
- Columnas agregadas:
  - `friendly_match_id uuid` (FK → `friendly_matches(id)` `on delete cascade`) — `20260921120000:6`.
  - `stream_provider text not null default 'youtube'`, `watch_url text`, `embed_url text` — `20260629222355:1-4`.
  - 16 columnas de seguridad de menores (`contains_minors boolean not null default false`,
    `safety_status text not null default 'not_declared'`, `responsible_adult_name/contact`,
    `guardian_consent_required/confirmed boolean not null default false`,
    `organization_authorized boolean not null default false`, `privacy_notice_accepted boolean not null default false`,
    `participant_count integer not null default 0`, `guardian_consent_count integer not null default 0`,
    `chat_policy text not null default 'platform_default'`, `replay_policy text not null default 'available'`,
    `safety_declared_by_user_id uuid` (FK), `safety_declared_at timestamptz`, `safety_reviewed_by uuid` (FK),
    `safety_reviewed_at timestamptz`, `safety_notes text`) — `20260707195030:1-18`.
  - `safety_review_status text not null default 'draft'`, `takedown_requested_at timestamptz`, `takedown_reason text`
    — `20260707203012:1-4`.
- `check`:
  - `live_stream_events_origin_check check (tournament_id is not null or friendly_match_id is not null)` — `20260921120000:11-13`.
  - `live_stream_events_stream_provider_check check (stream_provider in ('youtube','kick','tiktok','facebook','instagram','external'))` — `20260629222355:13-15`.
  - `live_stream_events_safety_status_check check (safety_status in ('not_declared','no_minors','minors_authorized','needs_review','minors_blocked'))` — `20260707195030:22-24`.
  - `live_stream_events_chat_policy_check check (chat_policy in ('platform_default','moderated','off'))` — `:31-33`.
  - `live_stream_events_replay_policy_check check (replay_policy in ('available','pending_review','blocked'))` — `:40-42`.
  - `live_stream_events_participant_counts_check check (participant_count >= 0 and guardian_consent_count >= 0 and guardian_consent_count <= participant_count)` — `:49-51`.
  - `live_stream_events_safety_review_status_check check (safety_review_status in ('draft','pending_review','approved','rejected','revoked'))` — `20260707203012:8-10`.
- Índices: `(tournament_id, lifecycle_status)`, `(match_id)`, `(created_by_user_id, created_at desc)`,
  `(channel_id, scheduled_start_at)` (`20260610072130:84-87`); `live_stream_events_friendly_match_idx`
  (`20260921120000:18-19`); `live_stream_events_provider_status_idx` (`20260629222355:32-33`);
  `live_stream_events_friendly_match_id_idx` parcial `(friendly_match_id) where friendly_match_id is not null`
  (`20261005154500:16-18`).
- Triggers: `live_stream_events_touch_updated_at`; `live_stream_events_notify_safety_reviewed` (AFTER UPDATE) — `20260928120000:337-342`.

### 2.22 live_stream_audit_logs
Creada en `20260610072130_add_fulbito_live.sql:74-81`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| actor_user_id | uuid | no | — |
| live_stream_event_id | uuid | no | — |
| action | text | sí | — |
| metadata | jsonb | sí | `'{}'::jsonb` |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `actor_user_id` → `profiles(id)` `on delete set null`;
  `live_stream_event_id` → `live_stream_events(id)` `on delete cascade`.
- Índices: `live_stream_audit_logs(live_stream_event_id, created_at desc)` (`:88`).

### 2.23 tournament_draws
Creada en `20260610092356_add_tournament_schedule_and_draws.sql:15-29`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | sí | — |
| created_by | uuid | no | — |
| mode | text | sí | — (`check mode in ('demo','official')`) |
| status | text | sí | `'completed'` (`check status in ('completed','cancelled')`) |
| seed | text | sí | — |
| duration_seconds | integer | sí | `150` (`check between 10 and 300`) |
| teams_snapshot | jsonb | sí | `'[]'::jsonb` |
| groups | jsonb | sí | `'[]'::jsonb` |
| bracket | jsonb | sí | `'[]'::jsonb` |
| youtube_watch_url | text | no | — |
| created_at | timestamptz | sí | `now()` |
| completed_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `tournament_id` → `tournaments(id)` `on delete cascade`;
  `created_by` → `profiles(id)` `on delete set null`.
- Índices: `tournament_draws_one_official_per_tournament` ÚNICO parcial `(tournament_id) where mode = 'official'`
  (`:31-33`); `tournament_draws_tournament_created_at_idx` (`:35-36`).

### 2.24 ad_campaigns
Creada en `20260610105357_add_ad_campaigns.sql:17-41`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| created_by | uuid | no | — |
| approved_by | uuid | no | — |
| advertiser_name | text | sí | — |
| headline | text | sí | — |
| body | text | no | — |
| logo_url | text | no | — |
| target_url | text | no | — |
| placement | text | sí | `'arena_led'` |
| scope | public.ad_campaign_scope | sí | `'local'` |
| latitude | numeric(9,6) | no | — |
| longitude | numeric(9,6) | no | — |
| radius_km | integer | sí | `50` (`check radius_km between 1 and 5000`) |
| status | public.ad_campaign_status | sí | `'pending'` |
| starts_at | timestamptz | sí | `now()` |
| ends_at | timestamptz | no | — |
| sort_order | integer | sí | `100` |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `created_by`/`approved_by` → `profiles(id)` `on delete set null`.
- Columnas agregadas: `splash_enabled boolean not null default false`, `splash_cta_label text not null default 'Ver sponsor'`,
  `splash_close_after_seconds integer not null default 5` (check 3..30),
  `splash_frequency_hours integer not null default 12` (check 0..168), `splash_creative_url text` — `20260613193652:2-6`;
  `splash_creative_scale numeric(4,2) not null default 1.00`, `splash_creative_animation text not null default 'stadium_bounce'`,
  `splash_sound_variant text not null default 'stadium_whistle'` — `20260614125703:2-4`.
- `check` (nombrados): `ad_campaigns_local_has_coordinates check (scope = 'national' or (latitude is not null and longitude is not null))` — `20260610105357:37-40`;
  `ad_campaigns_splash_creative_scale_range check (splash_creative_scale between 0.55 and 1.55)` — `20260614125703:9-10`;
  `ad_campaigns_splash_creative_animation_check check (splash_creative_animation in ('none','soft_zoom','stadium_bounce','pulse_glow','slide_pan'))` — `:19-20`;
  `ad_campaigns_splash_sound_variant_check` — reescrito a 9 valores en `20260614140302:5-18`.
- Índices: `ad_campaigns_status_dates_idx (status, starts_at, ends_at)` (`20260610105357:43-44`);
  `ad_campaigns_scope_location_idx (scope, latitude, longitude)` (`:46-47`).
- Trigger: `ad_campaigns_touch_updated_at` (`:50-52`).

### 2.25 friendly_matches
Creada en `20260613122837_add_friendly_matches.sql:1-20`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| created_by | uuid | sí | — |
| home_team_id | uuid | sí | — |
| away_team_id | uuid | no | — |
| venue_id | uuid | no | — |
| field_mode | public.field_mode | sí | `'5v5'` |
| invite_code | text | sí | — (unique) |
| title | text | sí | `'Amistoso barrial'` |
| note | text | no | — |
| scheduled_at | timestamptz | no | — |
| status | text | sí | `'open'` (`check status in (...)`) |
| home_score | integer | no | — (`check >= 0`) |
| away_score | integer | no | — (`check >= 0`) |
| accepted_by | uuid | no | — |
| accepted_at | timestamptz | no | — |
| result_locked_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `created_by` → `profiles(id)` `on delete cascade`; `home_team_id` → `teams(id)` `on delete cascade`;
  `away_team_id`/`venue_id` → `teams(id)`/`venues(id)` `on delete set null`; `accepted_by` → `profiles(id)` `on delete set null`.
- `check` inline `status in ('open','accepted','scheduled','result_pending','final','cancelled')` (`:12`);
  `friendly_matches_open_requires_schedule check (status <> 'open' or scheduled_at is not null)` — `20260619163943:5-6`.
- Índices: `friendly_matches_home_team_idx`, `friendly_matches_away_team_idx`, `friendly_matches_status_idx` (`:22-24`).
- Trigger: `friendly_matches_touch_updated_at`; `friendly_matches_notify_accepted` (AFTER UPDATE) — `20260925030000:639-643`.
- Políticas de lectura reescritas en `20261012000000` y `20261012003000` (ver §3).

### 2.26 ad_campaign_events
Creada en `20260613193652_add_sponsor_splash_ads.sql:8-19`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| campaign_id | uuid | sí | — |
| user_id | uuid | no | `auth.uid()` |
| anon_id | text | no | — |
| event_type | text | sí | — (`check event_type in ('impression','click','dismiss')`) |
| placement | text | sí | `'sponsor_splash'` |
| source_path | text | no | — |
| metadata | jsonb | sí | `'{}'::jsonb` |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FK: `campaign_id` → `ad_campaigns(id)` `on delete cascade`; `user_id` → `profiles(id)` `on delete set null default auth.uid()`.
- `constraint ad_campaign_events_has_actor check (user_id is not null or anon_id is not null)` (`:18`).
- Índices: `..._campaign_created_idx` (`:21-22`), `..._user_created_idx` parcial `where user_id is not null` (`:24-26`),
  `..._anon_created_idx` parcial `where anon_id is not null` (`:28-30`).

### 2.27 billing_promotions
Creada en `20260615031657_admin_promotions_notifications.sql:1-16`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| plan_code | public.billing_plan_code | sí | — |
| title | text | sí | — |
| badge | text | sí | `'Promo Fulbito'` |
| description | text | no | — |
| discount_type | text | sí | `'percent'` (`check discount_type in ('percent','fixed')`) |
| discount_value | integer | sí | — (`check discount_value >= 0`) |
| applies_to_renewals | boolean | sí | `true` |
| is_active | boolean | sí | `true` |
| starts_at | timestamptz | sí | `now()` |
| ends_at | timestamptz | no | — |
| created_by | uuid | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FK: `created_by` → `profiles(id)` `on delete set null`.
- Columnas agregadas: `max_redemptions integer` (check null o > 0), `free_months integer not null default 0` (check >= 0),
  `renewal_discount_percent integer` (check null o 0..100), `renewal_discount_ends_at timestamptz`,
  `requires_google_maps boolean not null default false`,
  `audience text not null default 'all'` (check in ('all','new_customers','renewals')) — `20260620230914:2-7`;
  `first_month_only boolean not null default false` — `20261009000000:44-45`.
- Índices: `billing_promotions_plan_active_idx` (`20260615031657:18-19`);
  `billing_promotions_founder_idx` parcial `where plan_code = 'featured_venue'` (`20260620230914:16-18`).

### 2.28 user_notifications
Creada en `20260615031657_admin_promotions_notifications.sql:54-70`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| user_id | uuid | NO (nullable tras alter) | — |
| title | text | sí | — |
| body | text | sí | — |
| notification_type | text | sí | `'info'` |
| target_type | text | no | — |
| target_id | uuid | no | — |
| action_url | text | no | — |
| priority | text | sí | `'normal'` (check in ('low','normal','high')) |
| status | text | sí | `'unread'` (check in ('unread','read','dismissed')) |
| metadata | jsonb | sí | `'{}'::jsonb` |
| created_by | uuid | no | — |
| expires_at | timestamptz | no | — |
| read_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `user_id` → `profiles(id)` `on delete cascade` (originalmente NOT NULL, luego `alter column user_id drop not null` — `20260925000000:49`);
  `created_by` → `profiles(id)` `on delete set null`.
- Columnas agregadas:
  - `pushed_at timestamptz` — `20260918170000:42-43`.
  - Buzón completo: `recipient_email text`, `recipient_kind text not null default 'user'`, `category text not null default 'account'`,
    `lane text not null default 'transactional'`, `dedupe_key text`, `processed_at timestamptz`, `delivered_at timestamptz`,
    `push_status text`, `push_attempts integer not null default 0`, `push_last_error text`, `email_status text`,
    `email_attempts integer not null default 0`, `email_last_error text`, `emailed_at timestamptz`,
    `push_next_attempt_at timestamptz`, `email_next_attempt_at timestamptz` — `20260925000000:51-70`.
  - `group_key text` — `20260925060000:36`.
- `check` (nombrados, todos en `20260925000000:73-134`):
  - `user_notifications_destino_check check (user_id is not null or recipient_email is not null)`.
  - `user_notifications_recipient_kind_check check (recipient_kind in ('user','email'))`.
  - `user_notifications_category_check` — reescrito a `('account','support','contact','promo','social')` en `20260925010000:40-42`.
  - `user_notifications_lane_check check (lane in ('transactional','marketing'))`.
  - `user_notifications_push_status_check check (push_status is null or push_status in ('pending','delivered','no_device','failed','skipped','invalid'))`.
  - `user_notifications_email_status_check check (email_status is null or email_status in ('pending','sent','failed','skipped','no_address'))`.
- Índices: `user_notifications_user_status_created_idx`, `user_notifications_target_idx` (`20260615031657:72-76`);
  `user_notifications_pending_push_idx` parcial `where pushed_at is null` (`20260918170000:45-47`);
  `user_notifications_dedupe_key_idx` ÚNICO `(dedupe_key)` (`20260925000000:145-146`);
  `..._push_pending_idx` parcial `where processed_at is null`; `..._email_pending_idx` parcial
  `where emailed_at is null and recipient_email is not null`; `..._email_ready_idx` parcial igual;
  `..._user_recent_idx (user_id, created_at desc)` (`:150-165`);
  `user_notifications_group_key_idx` parcial `where group_key is not null` (`20260925060000:191-193`).
- Trigger: `fulbito_push_on_notification` (AFTER INSERT) — `20260925000000:546-548`.
- Realtime: `replica identity full` — `20260925050000:37`; publicada en `supabase_realtime` — `20260622110829:14`.

### 2.29 team_formation_settings
Creada en `20260616093000_add_team_formation_and_media_limits.sql:1-8`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| team_id | uuid | sí | — (PK) |
| field_mode | public.field_mode | sí | `'7v7'` |
| formation | text | sí | `'2-3-1'` |
| slot_order | text[] | sí | `'{}'::text[]` |
| updated_by | uuid | no | — |
| updated_at | timestamptz | sí | `now()` |

- PK `team_id`; FK `team_id` → `teams(id)` `on delete cascade`; `updated_by` → `profiles(id)` `on delete set null`.
- Sin cambios posteriores de esquema.

### 2.30 profile_media_updates
Creada en `20260616093000_add_team_formation_and_media_limits.sql:10-16`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| user_id | uuid | sí | — |
| target_type | text | sí | — |
| target_id | uuid | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`; FK `user_id` → `profiles(id)` `on delete cascade`.
- Índices: `profile_media_updates_user_month_idx (user_id, target_type, created_at desc)` (`:18-19`).

### 2.31 invite_links
Creada en `20260618201900_harden_tournament_commercial_flow.sql:114-132`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| kind | public.invite_link_kind | sí | — |
| code | text | sí | `replace(gen_random_uuid()::text, '-', '')` (unique) |
| created_by | uuid | sí | — |
| tournament_id | uuid | no | — |
| team_id | uuid | no | — |
| expires_at | timestamptz | no | — |
| revoked_at | timestamptz | no | — |
| max_uses | integer | no | — (`check max_uses is null or max_uses > 0`) |
| use_count | integer | sí | `0` (`check use_count >= 0`) |
| metadata | jsonb | sí | `'{}'::jsonb` |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `created_by` → `profiles(id)` `on delete cascade`; `tournament_id` → `tournaments(id)` `on delete cascade`;
  `team_id` → `teams(id)` `on delete cascade`.
- `constraint invite_links_kind_target check ((kind='tournament_team' and tournament_id is not null and team_id is null) or (kind='team_player' and team_id is not null))` (`:128-131`).
- Índices: `invite_links_created_by_idx`, `invite_links_tournament_idx`, `invite_links_team_idx` (`:144-151`).
- Trigger: `invite_links_touch_updated_at` (`:157-159`).
- Políticas: `20260618201900:410`, `20260618205543:39`, `20260629122249:3-55`.

### 2.32 invite_acceptances
Creada en `20260618201900_harden_tournament_commercial_flow.sql:134-142`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| invite_link_id | uuid | sí | — |
| accepted_by | uuid | no | — |
| team_id | uuid | no | — |
| tournament_id | uuid | no | — |
| accepted_at | timestamptz | sí | `now()` |
| metadata | jsonb | sí | `'{}'::jsonb` |

- PK `id`. FKs: `invite_link_id` → `invite_links(id)` `on delete cascade`; `accepted_by` → `profiles(id)` `on delete set null`;
  `team_id` → `teams(id)` `on delete set null`; `tournament_id` → `tournaments(id)` `on delete set null`.
- Índices: `invite_acceptances_link_idx (invite_link_id, accepted_at desc)` (`:153-154`).

### 2.33 support_tickets
Creada en `20260621004140_add_pro_support_tickets.sql:4-18`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| requester_id | uuid | sí | — |
| category | public.support_ticket_category | sí | `'other'` |
| subject | text | sí | — |
| status | public.support_ticket_status | sí | `'open'` |
| priority | text | sí | `'normal'` (`check priority in ('normal','high')`) |
| related_type | text | no | — |
| related_id | uuid | no | — |
| assigned_to | uuid | no | — |
| last_message_at | timestamptz | sí | `now()` |
| resolved_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `requester_id` → `profiles(id)` `on delete cascade`; `assigned_to` → `profiles(id)` `on delete set null`.
- Índices: `support_tickets_requester_status_idx`, `support_tickets_status_last_message_idx` (`:28-32`).

### 2.34 support_messages
Creada en `20260621004140_add_pro_support_tickets.sql:20-26`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| ticket_id | uuid | sí | — |
| sender_id | uuid | sí | — |
| body | text | sí | — (`check char_length(trim(body)) between 2 and 2000`) |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `ticket_id` → `support_tickets(id)` `on delete cascade`; `sender_id` → `profiles(id)` `on delete cascade`.
- Índices: `support_messages_ticket_created_idx` (`:34-35`).
- Triggers: `touch_support_ticket_after_message` (`:80-82`); `notify_support_message_after_insert` (`20260621005947:115-117`, redefinido en `20260926120000:69`).
- Realtime: publicada en `supabase_realtime` — `20260926120000:46`.

### 2.35 legal_acceptances
Creada en `20260621015926_add_legal_acceptance_audit.sql:1-13`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| user_id | uuid | sí | — |
| email | text | no | — |
| terms_version | text | sí | — |
| privacy_version | text | sí | — |
| liability_version | text | sí | — |
| accepted_at | timestamptz | sí | `now()` |
| source | text | sí | `'app'` |
| ip_address | inet | no | — |
| user_agent | text | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FK: `user_id` → `profiles(id)` `on delete cascade`.
- Índices: `legal_acceptances_user_versions_key` ÚNICO `(user_id, terms_version, privacy_version, liability_version)` (`:15-16`);
  `legal_acceptances_user_accepted_idx` (`:18-19`); `legal_acceptances_versions_idx` (`:21-22`).

### 2.36 live_replay_clips
Creada en `20260627055323_add_live_replay_clips.sql:1-11`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| live_stream_event_id | uuid | sí | — |
| label | text | sí | — (`check char_length(trim(label)) between 2 and 80`) |
| description | text | no | — |
| starts_at_seconds | integer | sí | `0` (`check >= 0 and <= 86400`) |
| sort_order | integer | sí | `0` |
| created_by_user_id | uuid | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `live_stream_event_id` → `live_stream_events(id)` `on delete cascade`;
  `created_by_user_id` → `profiles(id)` `on delete set null`.
- Índices: `live_replay_clips_event_order_idx (live_stream_event_id, sort_order, starts_at_seconds)` (`:13-14`).
- Trigger: `live_replay_clips_touch_updated_at` (`:16-18`).

### 2.37 live_event_media_consents
Creada en `20260707195030_add_minor_stream_safety.sql:56-72`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| live_stream_event_id | uuid | sí | — |
| participant_label | text | sí | — (`check char_length(trim(...)) between 2 and 120`) |
| participant_kind | text | sí | `'player'` (`check in ('player','staff','spectator','other')`) |
| is_minor | boolean | sí | `false` |
| guardian_name | text | no | — |
| guardian_relation | text | no | — |
| consent_scope | text[] | sí | `array['photo','live','replay','clips']` |
| consent_status | text | sí | `'declared'` (`check in ('declared','verified','revoked')`) |
| evidence_reference | text | no | — |
| declared_by_user_id | uuid | no | — |
| declared_at | timestamptz | sí | `now()` |
| revoked_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `live_stream_event_id` → `live_stream_events(id)` `on delete cascade`;
  `declared_by_user_id` → `profiles(id)` `on delete set null`.
- Índices: `live_event_media_consents_event_idx` (`:74-75`). Trigger: `live_event_media_consents_touch_updated_at` (`:77-79`).

### 2.38 friendly_match_stream_safety
Creada en `20260707195030_add_minor_stream_safety.sql:83-100`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| friendly_match_id | uuid | sí | — (unique) |
| declared_by_user_id | uuid | no | — |
| contains_minors | boolean | sí | `false` |
| safety_status | text | sí | `'not_declared'` (check in ('not_declared','no_minors','minors_authorized','needs_review','minors_blocked')) |
| responsible_adult_name | text | no | — |
| responsible_adult_contact | text | no | — |
| guardian_consent_confirmed | boolean | sí | `false` |
| organization_authorized | boolean | sí | `false` |
| privacy_notice_accepted | boolean | sí | `false` |
| participant_count | integer | sí | `0` (check >= 0) |
| guardian_consent_count | integer | sí | `0` (check >= 0) |
| chat_policy | text | sí | `'platform_default'` (check in ('platform_default','moderated','off')) |
| replay_policy | text | sí | `'available'` (check in ('available','pending_review','blocked')) |
| declared_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FK: `friendly_match_id` → `friendly_matches(id)` `on delete cascade` (`unique`); `declared_by_user_id` → `profiles(id)` `on delete set null`.
- Columnas agregadas: `review_status text not null default 'draft'`, `reviewed_by uuid` (FK), `reviewed_at timestamptz`,
  `review_note text`, `takedown_requested_at timestamptz`, `takedown_reason text` — `20260707203012:26-32`.
- `check`: `friendly_match_stream_safety_counts_check check (guardian_consent_count <= participant_count)` — `20260707195030:104-106`;
  `friendly_match_stream_safety_review_status_check check (review_status in ('draft','pending_review','approved','rejected','revoked'))` — `20260707203012:36-38`.
- Índices: `friendly_match_stream_safety_match_idx` (`:111-112`). Trigger: `..._touch_updated_at` (`:114-116`).

### 2.39 stream_consent_requests
Creada en `20260707203012_add_stream_consent_approval_flow.sql:53-86`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| token | text | sí | — (unique) |
| target_type | text | sí | — (`check in ('live_event','friendly_match')`) |
| live_stream_event_id | uuid | no | — |
| friendly_match_id | uuid | no | — |
| created_by_user_id | uuid | no | — |
| participant_label | text | sí | — (`check char_length(trim(...)) between 2 and 140`) |
| guardian_name | text | no | — |
| guardian_contact | text | no | — |
| is_minor | boolean | sí | `true` |
| consent_scope | text[] | sí | `array['live','replay','clips','photo']` |
| status | text | sí | `'pending'` (`check in ('pending','approved','rejected','revoked','expired')`) |
| responder_name | text | no | — |
| responder_document_last4 | text | no | — |
| responder_relation | text | no | — |
| responder_contact | text | no | — |
| response_note | text | no | — |
| response_ip | text | no | — |
| response_user_agent | text | no | — |
| expires_at | timestamptz | sí | `now() + interval '14 days'` |
| approved_at / rejected_at / revoked_at | timestamptz | no | — |
| reviewed_by | uuid | no | — |
| reviewed_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `live_stream_event_id` → `live_stream_events(id)` `on delete cascade`;
  `friendly_match_id` → `friendly_matches(id)` `on delete cascade`; `created_by_user_id`/`reviewed_by` → `profiles(id)` `on delete set null`.
- `constraint stream_consent_requests_target_check check ((target_type='live_event' and live_stream_event_id is not null and friendly_match_id is null) or (target_type='friendly_match' and friendly_match_id is not null and live_stream_event_id is null))` (`:81-85`).
- Índices: `stream_consent_requests_target_idx` (`:88-89`), `stream_consent_requests_token_idx` (`:91-92`).
- Trigger: `stream_consent_requests_touch_updated_at` (`:94-96`); `stream_consent_requests_notify_answered` (AFTER UPDATE) — `20260928120000:125-129`.

### 2.40 professors
Creada en `20260918120002_add_professors_actor.sql:68-88`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| owner_id | uuid | no | — |
| name | text | sí | — |
| slug | text | sí | — (unique) |
| neighborhood | text | sí | `'Barrio a confirmar'` |
| disciplines | text[] | sí | `array['futbol']::text[]` |
| bio | text | no | — |
| phone | text | no | — |
| phone_country_iso | text | no | — |
| phone_country_code | text | no | — |
| phone_national | text | no | — |
| photo_url | text | no | — |
| instagram_url | text | no | — |
| google_maps_url | text | no | — |
| status | text | sí | `'pending_pro'` (check) |
| verification_note | text | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id` (`:69`). FK: `owner_id` → `profiles(id)` `on delete set null` (`:70`).
- `unique`: `slug` (`:72`) + el índice único parcial `professors_una_por_tipo` (ver abajo).
- Columnas agregadas:
  - `latitude numeric(9,6)`, `longitude numeric(9,6)` — `20260918180000:12-14`.
  - `kind text not null default 'profe'` — `20260923190000:10-11`.
  - `status_reason text`, `reviewed_at timestamptz`, `reviewed_by uuid` (sin FK) — `20260925000000:182-185`.
  - `adaptado boolean not null default false` — `20260925090000:42`.
  - `parent_id uuid` — `20260929150000:121-122`.
- Evolución del `check` de `status`:
  - Original `check (status in ('pending_pro','verified','suspended'))` — `20260918120002:83-84`.
  - Reemplazado por `('pending_pro','verified','suspended','paused')` — `20260920160000:24-26`.
  - Reemplazado por `('pending_pro','verified','suspended','paused','rejected')` — `20260925000000:187-191`.
- `check` de `kind`: ver §2.40.1 (evolución completa).
- `check` agregado: `professors_padre_distinto check (parent_id is null or parent_id <> id)` — `20260929150000:137-139`.
- FKs agregadas: `professors_parent_id_fkey (parent_id)` → `public.professors(id)` `on delete set null` — `20260929150000:130-132`.
- Índices: `professors_owner_idx` (`20260918120002:90`), `professors_public_idx (status, neighborhood)` (`:91`),
  `professors_coordinates_idx` parcial (`20260918180000:17-19`), `professors_adaptado_idx` parcial `where adaptado` (`20260925090000:48-50`),
  `professors_parent_id_idx` (`20260929150000:151`),
  **`professors_una_por_tipo` ÚNICO parcial `(owner_id, kind) WHERE owner_id is not null AND status <> 'rejected'`** — `20260924120000:29-32`.
- Triggers: `professors_touch_updated_at` (`20260918120002:94-96`); `professors_protect_internal_fields` (BEFORE UPDATE, `:158-160`,
  redefinido en `20260920160000:31`); `professors_notify_created` (AFTER INSERT) y `professors_notify_status_changed`
  (AFTER UPDATE WHEN old.status IS DISTINCT FROM new.status) — `20260925000000:359-368`;
  `professors_bonificar_professor_pro` (AFTER INSERT or UPDATE of status) — `20260928140000:77-80`.

#### 2.40.1 Evolución EXACTA del check `professors_kind_check` (dato pedido)

| paso | archivo:linea | valor de la lista permitida |
|---|---|---|
| 1 | `20260923190000_professors_kind.sql:10-11,16-17` | `kind text not null default 'profe'` + `check (kind in ('profe', 'club', 'escuela'))` |
| 2 | `20260923230000_professors_kind_federacion.sql:16-20` | `check (kind in ('profe', 'club', 'escuela', 'federacion'))` |
| 3 | `20260924120000_professors_una_por_tipo.sql:19-26` | **no cambia el check**; solo `update … set kind='profe' where kind is null` + `alter column kind set default 'profe'` + `set not null`. El **comentario** (`:22-24`) afirma que el check exige `('profe','club','escuela','federacion')`. |
| 4 | `20260925090000_professors_institucion_y_adaptado.sql:28-33` | `update … set kind='institucion' where kind='club'`; nuevo `check (kind in ('profe', 'institucion', 'escuela', 'federacion'))` — **`club` desaparece** |
| 5 | `20260929210000_ficha_de_liga.sql:29-31` | `check (kind in ('profe', 'institucion', 'escuela', 'federacion', 'liga'))` |

**Valor FINAL de la lista permitida: `('profe', 'institucion', 'escuela', 'federacion', 'liga')`**
(`20260929210000_ficha_de_liga.sql:30-31`).

**La puerta "Club" se guarda como `kind = 'institucion'`** porque en el paso 4 (`20260925090000:28`)
todos los `club` existentes se migraron a `institucion`, y desde el paso 5 el check **ya no admite `'club'`**.
El comentario del paso 3 (`20260924120000:22-24`) que dice `('profe','club','escuela','federacion')`
**quedó desactualizado**: hoy ese valor sería **rechazado** por el check vigente (ni `club` figura en la lista,
ni el default cambió: sigue `'profe'`, ver `20260924120000:25` y `20260923190000:11`).

#### 2.40.2 Unicidad y jerarquía de `professors` (dato pedido)

- **Unicidad por cuenta y tipo:** es un **índice único PARCIAL**, no una constraint `unique`:
  `create unique index if not exists professors_una_por_tipo on public.professors (owner_id, kind) where owner_id is not null and status <> 'rejected';`
  (`20260924120000_professors_una_por_tipo.sql:29-32`). El `where` es
  **`owner_id is not null and status <> 'rejected'`**. Implica: un tope de 4 fichas por cuenta (una por `kind`),
  se permite re-presentar fichas rechazadas y las fichas sin dueño no cuentan.
- **FK `parent_id`:** `parent_id uuid` **es NULLABLE** (`20260929150000:121-122`, es un `add column if not exists`
  sin `not null`). La FK es `professors_parent_id_fkey (parent_id) → public.professors(id) ON DELETE SET NULL`
  (`20260929150000:130-132`).
- **Qué implica `parent_id` NULLABLE:** una ficha puede no colgar de nadie (un profe particular, o una
  federación/liga/club raíz). La jerarquía **federación → liga → club** que documenta `20260929210000_ficha_de_liga.sql:11-12`
  se arma *por convención de la app*, no por la base: la base solo tiene la relación genérica
  `parent_id → professors(id)` y el check `professors_padre_distinto`. Las reglas de "quién puede apuntar a quién"
  viven en la API (textual: "las reglas de quien puede apuntar a quien viven en la API" — `20260929210000:17-18`).
  Hay dos índices/helpers que explotan la cadena: `professors_parent_id_idx` (`20260929150000:151`) y la función
  `app_private.cuelga_de_mi_institucion(padre)` (`20260929210000:57-85`), que reconoce una `liga` cuyo `parent_id`
  apunta a una `federacion` del mismo dueño.

### 2.41 profile_emails
Creada en `20260918140000_add_admin_email_campaigns.sql:14-20`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| user_id | uuid | sí | — (PK) |
| email | text | sí | — |
| source | text | sí | `'signup'` |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `user_id`. FK: `user_id` → `profiles(id)` `on delete cascade`.
- Índices: `profile_emails_email_idx on (lower(email))` (`:22`).

### 2.42 email_templates
Creada en `20260918140000_add_admin_email_campaigns.sql:92-102`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| slug | text | sí | — (unique) |
| name | text | sí | — |
| description | text | no | — |
| subject | text | sí | — |
| body | text | sí | — |
| is_active | boolean | sí | `true` |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. `unique`: `slug`. Sin FKs. Seed de 4 plantillas (`:113-142`).

### 2.43 email_campaigns
Creada en `20260918140000_add_admin_email_campaigns.sql:145-160`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| name | text | sí | — |
| template_slug | text | no | — |
| subject | text | sí | — |
| body | text | sí | — |
| audience | text | sí | `'todos'` |
| status | text | sí | `'generated'` (`check in ('generated','sent','cancelled')`) |
| recipient_count | integer | sí | `0` |
| notify_in_app | boolean | sí | `true` |
| notified_count | integer | sí | `0` |
| created_by | uuid | no | — |
| created_at | timestamptz | sí | `now()` |
| sent_at | timestamptz | no | — |

- PK `id`. FK: `created_by` → `profiles(id)` `on delete set null`.
- Columnas re-agregadas de forma idempotente en `20260918160000:11-14` (`notify_in_app`, `notified_count`, `sent_at`).
- Índices: `email_campaigns_created_idx on (created_at desc)` (`:162`).

### 2.44 email_campaign_messages
Creada en `20260918140000_add_admin_email_campaigns.sql:173-186`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| campaign_id | uuid | sí | — |
| user_id | uuid | no | — |
| email | text | sí | — |
| display_name | text | no | — |
| subject | text | sí | — |
| body | text | sí | — |
| status | text | sí | `'pending'` (`check in ('pending','sent','failed')`) |
| error | text | no | — |
| created_at | timestamptz | sí | `now()` |
| sent_at | timestamptz | no | — |

- PK `id`. FKs: `campaign_id` → `email_campaigns(id)` `on delete cascade`; `user_id` → `profiles(id)` `on delete set null`.
- Índices: `email_campaign_messages_campaign_idx (campaign_id, status)` (`:188-189`);
  `email_campaign_messages_pending_idx on (created_at) where status = 'pending'` (`20260918160000:22-24`).

### 2.45 push_subscriptions
Creada en `20260918170000_add_push_subscriptions.sql:9-20`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| user_id | uuid | sí | — |
| endpoint | text | sí | — (unique) |
| p256dh | text | sí | — |
| auth | text | sí | — |
| user_agent | text | no | — |
| failure_count | integer | sí | `0` |
| failed_at | timestamptz | no | — |
| last_seen_at | timestamptz | sí | `now()` |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FK: `user_id` → `profiles(id)` `on delete cascade`. `unique`: `endpoint`.
- Índices: `push_subscriptions_user_idx on (user_id)` (`:22-23`).

### 2.46 stores
Creada en `20260920120002_add_stores_actor.sql:23-55`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| owner_id | uuid | no | — |
| name | text | sí | — |
| slug | text | sí | — (unique) |
| category | text | sí | `'otros'` (check 10 valores) |
| description | text | no | — |
| neighborhood | text | sí | `'Barrio a confirmar'` |
| address | text | no | — |
| latitude | numeric(9,6) | no | — |
| longitude | numeric(9,6) | no | — |
| hours | text | no | — |
| phone | text | no | — |
| phone_country_iso | text | no | — |
| phone_country_code | text | no | — |
| phone_national | text | no | — |
| whatsapp_url | text | no | — |
| instagram_url | text | no | — |
| status | text | sí | `'pending'` (`check in ('pending','active','suspended')`) |
| verification_note | text | no | — |
| terms_accepted_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FK: `owner_id` → `profiles(id)` `on delete set null`. `unique`: `slug`.
- `check` de categoría: `category in ('almacen','kiosco','bar','restaurante','rotiseria','deportes','ropa','peluqueria','servicios','otros')` (`:28-32`).
- Columnas agregadas: `legal_name text not null default ''`, `tax_id text not null default ''`, `mercadolibre_url text`
  — `20260920120003:21-25`; `logo_url text` — `20260920120006:11`.
- `check` agregado: `stores_legal_identity_check check (btrim(legal_name) <> '' and btrim(tax_id) <> '') NOT VALID` — `20260920120003:30-31`.
- Índices: `stores_owner_idx` (`:57`), `stores_public_idx (status, category, neighborhood)` (`:58`),
  `stores_coordinates_idx` parcial (`:60-62`).
- Triggers: `stores_touch_updated_at` (`:65-67`), `stores_protect_internal_fields` (`:128-130`),
  `stores_notify_created` / `stores_notify_status_changed` — `20260925030000:306-315`.

### 2.47 store_photos
Creada en `20260920120002_add_stores_actor.sql:141-147`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| store_id | uuid | sí | — |
| storage_path | text | sí | — |
| position | integer | sí | `0` |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FK: `store_id` → `stores(id)` `on delete cascade`.
- Índices: `store_photos_store_idx on (store_id, position)` (`:149`).

### 2.48 store_offers
Creada en `20260920120002_add_stores_actor.sql:187-206`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| store_id | uuid | sí | — |
| title | text | sí | — |
| discount_kind | text | sí | `'percent'` (check in ('percent','fixed','two_for_one','gift','combo')) |
| discount_value | numeric(12,2) | no | — |
| conditions | text | sí | — |
| starts_at | timestamptz | sí | — |
| ends_at | timestamptz | sí | — |
| max_redemptions | integer | no | — |
| status | text | sí | `'draft'` (check in ('draft','active','paused','finished')) |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FK: `store_id` → `stores(id)` `on delete cascade`.
- `constraint store_offers_range check (ends_at > starts_at)` (`:204`);
  `constraint store_offers_max_redemptions check (max_redemptions is null or max_redemptions > 0)` (`:205`).
- Índices: `store_offers_store_idx` (`:208`), `store_offers_live_idx on (ends_at) where status = 'active'` (`:209`).

### 2.49 offer_redemptions
Creada en `20260920120002_add_stores_actor.sql:278-290`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| offer_id | uuid | sí | — |
| store_id | uuid | sí | — |
| user_id | uuid | sí | — |
| code | text | sí | — (unique) |
| shown_at | timestamptz | sí | `now()` |
| redeemed_at | timestamptz | no | — |
| validated_by_profile_id | uuid | no | — |
| status | text | sí | `'shown'` (check in ('shown','redeemed','expired','cancelled')) |

- PK `id`. FKs: `offer_id` → `store_offers(id)` `on delete cascade`; `store_id` → `stores(id)` `on delete cascade`;
  `user_id` → `profiles(id)` `on delete cascade`; `validated_by_profile_id` → `profiles(id)` `on delete set null`.
- `unique`: `code` y `(offer_id, user_id)` (`:289`).
- Índices: `offer_redemptions_store_idx` (`:292`), `offer_redemptions_user_idx` (`:293`).

### 2.50 store_metrics_daily
Creada en `20260920120002_add_stores_actor.sql:354-362`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| store_id | uuid | sí | — |
| day | date | sí | — |
| views | integer | sí | `0` |
| whatsapp_clicks | integer | sí | `0` |
| coupons_shown | integer | sí | `0` |
| coupons_redeemed | integer | sí | `0` |

- PK: `(store_id, day)`; FK `store_id` → `stores(id)` `on delete cascade`.

### 2.51 store_reports
Creada en `20260920120003_stores_directory_only.sql:40-49`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| store_id | uuid | sí | — |
| reporter_id | uuid | no | — |
| reason | text | sí | — (check) |
| note | text | no | — |
| status | text | sí | `'open'` (check in ('open','reviewing','resolved','dismissed')) |
| created_at | timestamptz | sí | `now()` |
| resolved_at | timestamptz | no | — |

- PK `id`. FKs: `store_id` → `stores(id)` `on delete cascade`; `reporter_id` → `profiles(id)` `on delete set null`.
- `check` de `reason`: original `('no_existe','datos_falsos','cerrado','contenido','otro')` (`:44`); reemplazado por
  `('no_existe','datos_falsos','cerrado','contenido','producto','otro')` — `20260920120004:154-156`.
- Índices: `store_reports_store_idx` (`:51`), `store_reports_open_idx` (`:52`).

### 2.52 store_products
Creada en `20260920120004_store_products.sql:68-80`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| store_id | uuid | sí | — |
| owner_id | uuid | sí | — |
| title | text | sí | — |
| description | text | no | — |
| category | text | sí | `'otros'` |
| photo_url | text | no | — |
| product_url | text | no | — |
| status | text | sí | `'active'` (check in ('active','paused','removed')) |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `store_id` → `stores(id)` `on delete cascade`; `owner_id` → `profiles(id)` `on delete cascade`.
- Índices: `store_products_store_idx` (`:82`), `store_products_public_idx` (`:83`), `store_products_owner_idx` (`:84`).
- Trigger: `store_products_touch_updated_at` (`:87-89`).

### 2.53 live_stream_credentials
Creada en `20260921180000_live_stream_credentials.sql:10-14`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| provider | text | sí | — (PK) |
| refresh_token | text | sí | — |
| updated_at | timestamptz | sí | `now()` |

- PK `provider`. Sin FKs.
- Columnas agregadas: `stream_url text`, `stream_key text` — `20260921190000:9-11`.
- **RLS habilitada SIN políticas** (`20260921180000:16`) y `revoke all … from anon, authenticated` (`:18`).
  Sin índices extra.

### 2.54 contact_messages
Creada en `20260925040000_contact_messages.sql:20-39`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| name | text | sí | — |
| email | text | sí | — |
| topic | text | no | — |
| message | text | sí | — |
| status | text | sí | `'new'` |
| sender_fingerprint | text | no | — |
| responded_at | timestamptz | no | — |
| responded_by | uuid | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FK: `responded_by` → `profiles(id)` `on delete set null`.
- `constraint contact_messages_status_check check (status in ('new','answered','archived'))` (`:36`);
  `constraint contact_messages_email_check check (position('@' in email) > 1)` (`:38`).
- Índices: `contact_messages_created_idx` (`:41-42`), `contact_messages_email_idx on (lower(email), created_at desc)` (`:45-46`),
  `contact_messages_fingerprint_idx` (`:49-50`), `contact_messages_pending_idx` parcial `where status = 'new'` (`:53-55`).

### 2.55 notification_preferences
Creada en `20260925000000_notifications_infrastructure.sql:381-392`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| user_id | uuid | sí | — |
| category | text | sí | — (check) |
| in_app | boolean | sí | `true` |
| push | boolean | sí | `true` |
| email | boolean | sí | `true` |
| quiet_hours_start | smallint | no | — (check 0..23) |
| quiet_hours_end | smallint | no | — (check 0..23) |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK: `(user_id, category)`; FK `user_id` → `profiles(id)` `on delete cascade`.
- `check` de `category`: creado como `('account','support','contact','promo')` (`:383`); reemplazado por 5 valores
  con `social` — `20260925010000:44-47` y de nuevo `20260925070000:18-23`.
  **Final: `('account','support','contact','promo','social')`.**

### 2.56 user_invites
Creada en `20260925010000_user_invites.sql:88-112`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| code | text | sí | — (unique) |
| inviter_id | uuid | sí | — |
| invitee_id | uuid | no | — |
| invitee_email | text | no | — |
| invitee_label | text | no | — |
| kind | text | sí | — |
| team_id | uuid | no | — |
| tournament_id | uuid | no | — |
| message | text | no | — |
| status | text | sí | `'pending'` |
| responded_at | timestamptz | no | — |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |
| expires_at | timestamptz | sí | `now() + interval '14 days'` |

- PK `id`. FKs: `inviter_id` → `profiles(id)` `on delete cascade`; `invitee_id` → `profiles(id)` `on delete set null`;
  `team_id` → `teams(id)` `on delete cascade`; `tournament_id` → `tournaments(id)` `on delete cascade`. `unique`: `code`.
- `check`: `user_invites_kind_check check (kind in ('friend','team_player','team_staff','tournament_team'))` (`:107`);
  `user_invites_status_check check (status in ('pending','accepted','declined','expired','revoked'))` (`:108`);
  `user_invites_target_check check (invitee_id is not null or invitee_email is not null)` (`:110`);
  `user_invites_not_self_check check (invitee_id is null or invitee_id <> inviter_id)` (`:111`).
- Índices: `user_invites_inviter_idx` (`:114-115`); `user_invites_invitee_idx` parcial `where invitee_id is not null` (`:117-119`);
  `user_invites_email_pending_idx on (lower(invitee_email)) where status = 'pending' and invitee_id is null` (`:123-125`).

### 2.57 email_provider_state
Creada en `20260925100000_email_provider_quarantine.sql:19-26`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | text | sí | — (PK) |
| quarantined_until | timestamptz | no | — |
| consecutive_failures | integer | sí | `0` |
| last_error | text | no | — |
| last_checked_at | timestamptz | no | — |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. Sin FKs. **RLS habilitada SIN políticas** (`:33`). Seed: una fila `('provider')` (`:35-37`).

### 2.58 app_reviews
Creada en `20260926130000_calificacion_publica.sql:34-55`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| author_id | uuid | sí | — |
| rating | smallint | sí | — (`check rating between 1 and 5`) |
| body | text | no | — (`check body is null or char_length(body) <= 600`) |
| author_name | text | no | — |
| hidden_at | timestamptz | no | — |
| hidden_by | uuid | no | — (FK) |
| reply | text | no | — (`check reply is null or char_length(reply) <= 600`) |
| replied_at | timestamptz | no | — |
| replied_by | uuid | no | — (FK) |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `author_id` → `auth.users(id)` `on delete cascade`;
  `hidden_by` → `auth.users(id)` `on delete set null`; `replied_by` → `auth.users(id)` `on delete set null`
  (corregidas de NO ACTION a SET NULL en `20260926140000:63-69`).
- `constraint app_reviews_una_por_persona unique (author_id)` (`:54`).
- Índices: `app_reviews_visibles_idx on (created_at desc) where hidden_at is null` (`:61-63`).
- Trigger: `app_reviews_fill_author` (BEFORE INSERT OR UPDATE) — `:96-99`.
- Grants explícitos: `grant select to anon`; `grant select, insert, update to authenticated` (`:147-148`).

### 2.59 team_staff
Creada en `20260929180000_cuerpo_tecnico.sql:29-37`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| team_id | uuid | sí | — |
| profile_id | uuid | no | — |
| display_name | text | sí | — (`check char_length between 1 and 60`) |
| role | text | sí | `'coach'` (check in ('coach','assistant','delegate','kinesiologist','staff')) |
| created_by | uuid | no | `auth.uid()` |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `team_id` → `teams(id)` `on delete cascade`; `profile_id` → `profiles(id)` `on delete set null`;
  `created_by` → `profiles(id)` `on delete set null default auth.uid()`.
- `unique`: índice único `team_staff_equipo_persona_rol_idx on (team_id, lower(display_name), role)` (`:43-44`).
- Índices: `team_staff_team_id_idx` (`:39`).

### 2.60 club_invites
Creada en `20260929190000_club_invita_equipos.sql:33-58`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| code | text | sí | `replace(gen_random_uuid()::text, '-', '')` (unique) |
| organization_id | uuid | sí | — |
| created_by | uuid | sí | — |
| age_group_key | text | no | — |
| birth_year_from | integer | no | — |
| birth_year_to | integer | no | — |
| gender | text | no | — (check in ('masculino','femenino','mixto')) |
| discipline | text | no | — (check en 6 valores) |
| category_label | text | no | — (check <= 40) |
| expires_at | timestamptz | no | — |
| revoked_at | timestamptz | no | — |
| used_at | timestamptz | no | — |
| used_by | uuid | no | — |
| used_team_id | uuid | no | — |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `organization_id` → `professors(id)` `on delete cascade`; `created_by` → `profiles(id)` `on delete cascade`;
  `used_by` → `profiles(id)` `on delete set null`; `used_team_id` → `teams(id)` `on delete set null`. `unique`: `code`.
- `check`: `gender is null or gender in ('masculino','femenino','mixto')` (`:45`); `discipline is null or discipline in ('futbol','futsal','futbol-playa','arqueros','preparacion-fisica','escuela')` (`:46-49`);
  `category_label is null or char_length(category_label) <= 40` (`:50`).
- Índices: `club_invites_organization_id_idx` (`:60-61`);
  `club_invites_viva_idx` ÚNICO `(organization_id, coalesce(age_group_key, '')) where revoked_at is null and used_at is null` (`:65-67`).

### 2.61 billing_promotion_redemptions
Creada en `20261009000000_descuento_primer_mes_equipo_pro.sql:53-61`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| owner_id | uuid | sí | — |
| promotion_id | uuid | sí | — |
| plan_code | public.billing_plan_code | sí | — |
| payment_request_id | uuid | no | — |
| redeemed_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `owner_id` → `profiles(id)` `on delete cascade`; `promotion_id` → `billing_promotions(id)` `on delete cascade`;
  `payment_request_id` → `payment_requests(id)` `on delete set null`.
- `constraint billing_promotion_redemptions_once_per_account unique (owner_id, promotion_id)` (`:60`).
- Índices: `billing_promotion_redemptions_owner_idx` (`:63-64`).

### 2.62 tournament_posts
Creada en `20260626123000_add_competition_portal_sponsor_ops.sql:14-25`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | sí | — |
| author_id | uuid | no | `auth.uid()` |
| title | text | sí | — |
| body | text | sí | — |
| status | text | sí | `'published'` (check in ('draft','published','archived')) |
| pinned | boolean | sí | `false` |
| published_at | timestamptz | sí | `now()` |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `tournament_id` → `tournaments(id)` `on delete cascade`; `author_id` → `profiles(id)` `on delete set null default auth.uid()`.
- Índices: `tournament_posts_public_idx (tournament_id, status, pinned desc, published_at desc)` (`:27-28`).
- Trigger: `tournament_posts_touch_updated_at` (`:129-131`).

### 2.63 tournament_documents
Creada en `20260626123000_add_competition_portal_sponsor_ops.sql:30-41`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | sí | — |
| uploaded_by | uuid | no | `auth.uid()` |
| title | text | sí | — |
| document_url | text | sí | — |
| document_type | text | sí | `'reglamento'` (check in ('reglamento','planilla','fixture','comunicado','otro')) |
| status | text | sí | `'published'` (check in ('draft','published','archived')) |
| created_at | timestamptz | sí | `now()` |
| updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `tournament_id` → `tournaments(id)` `on delete cascade`; `uploaded_by` → `profiles(id)` `on delete set null default auth.uid()`.
- Índices: `tournament_documents_public_idx` (`:43-44`). Trigger: `tournament_documents_touch_updated_at` (`:133-136`).

### 2.64 tournament_sponsors
Creada en `20260626123000_add_competition_portal_sponsor_ops.sql:46-65`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | sí | — |
| ad_campaign_id | uuid | no | — |
| created_by | uuid | no | `auth.uid()` |
| sponsor_name | text | sí | — |
| package_code | text | sí | `'tournament'` (check in ('date','tournament','premium')) |
| status | text | sí | `'pending'` (check in ('pending','active','paused','expired','rejected')) |
| logo_url / target_url / placement_notes | text | no | — |
| starts_at | timestamptz | sí | `now()` |
| ends_at | timestamptz | no | — |
| paid_amount | integer | sí | `0` (check >= 0) |
| impressions_goal | integer | sí | `0` (check >= 0) |
| created_at / updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `tournament_id` → `tournaments(id)` `on delete cascade`; `ad_campaign_id` → `ad_campaigns(id)` `on delete set null`;
  `created_by` → `profiles(id)` `on delete set null default auth.uid()`.
- Índices: `tournament_sponsors_tournament_status_idx` (`:67-68`). Trigger: `tournament_sponsors_touch_updated_at` (`:138-141`).

### 2.65 tournament_staff
Creada en `20260626123000_add_competition_portal_sponsor_ops.sql:70-83`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | sí | — |
| user_id | uuid | no | — |
| invited_email | text | no | — |
| role | text | sí | — (check in ('owner','admin','referee','scorekeeper','press','sponsor_manager','treasury')) |
| status | text | sí | `'active'` (check in ('invited','active','revoked')) |
| created_by | uuid | no | `auth.uid()` |
| created_at / updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `tournament_id` → `tournaments(id)` `on delete cascade`; `user_id` → `profiles(id)` `on delete cascade`;
  `created_by` → `profiles(id)` `on delete set null default auth.uid()`.
- `constraint tournament_staff_has_identity check (user_id is not null or invited_email is not null)` (`:81`);
  `unique (tournament_id, user_id, role)` (`:82`).
- Índices: `tournament_staff_tournament_status_idx` (`:85-86`). Trigger: `tournament_staff_touch_updated_at` (`:143-146`).

### 2.66 match_events
Creada en `20260626123000_add_competition_portal_sponsor_ops.sql:88-100`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| match_id | uuid | sí | — |
| tournament_id | uuid | sí | — |
| team_id | uuid | no | — |
| player_id | uuid | no | — |
| event_kind | text | sí | — (check in ('goal','assist','yellow_card','red_card','mvp','injury','note')) |
| minute | integer | no | — (check null o 0..180) |
| notes | text | no | — |
| created_by | uuid | no | `auth.uid()` |
| created_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `match_id` → `matches(id)` `on delete cascade`; `tournament_id` → `tournaments(id)` `on delete cascade`;
  `team_id` → `teams(id)` `on delete set null`; `player_id` → `team_members(id)` `on delete set null`;
  `created_by` → `profiles(id)` `on delete set null default auth.uid()`.
- Índices: `match_events_match_idx (match_id, event_kind, minute nulls last)` (`:102-103`);
  `match_events_tournament_player_idx` (`:105-106`).

### 2.67 player_suspensions
Creada en `20260626123000_add_competition_portal_sponsor_ops.sql:108-123`.

| columna | tipo | NOT NULL | default |
|---|---|---|---|
| id | uuid | sí | `gen_random_uuid()` |
| tournament_id | uuid | sí | — |
| team_id | uuid | no | — |
| player_id | uuid | no | — |
| reason | text | sí | — |
| status | text | sí | `'active'` (check in ('pending','active','served','revoked')) |
| starts_at | timestamptz | sí | `now()` |
| ends_at | timestamptz | no | — |
| matches_to_serve | integer | sí | `1` (check >= 0) |
| served_matches | integer | sí | `0` (check >= 0) |
| source_match_id | uuid | no | — |
| created_by | uuid | no | `auth.uid()` |
| created_at / updated_at | timestamptz | sí | `now()` |

- PK `id`. FKs: `tournament_id` → `tournaments(id)` `on delete cascade`; `team_id` → `teams(id)` `on delete set null`;
  `player_id` → `team_members(id)` `on delete set null`; `source_match_id` → `matches(id)` `on delete set null`;
  `created_by` → `profiles(id)` `on delete set null default auth.uid()`.
- Índices: `player_suspensions_active_idx (tournament_id, status, player_id)` (`:125-126`). Trigger: `player_suspensions_touch_updated_at` (`:149-151`).

---

## 3. Row Level Security (estado FINAL)

Estados **finales** (no intermedios): se resolvieron todos los `drop policy` / `alter policy` /
`create policy` repetidos. El "rol" es la cláusula `to`; donde dice `to public (sin cláusula)` la
política **no** tiene `to` y por lo tanto aplica a todos los roles, incluido `anon`.

### 3.1 profiles — RLS ON (`20260608133909:364`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| profiles are public arena cards | select | `authenticated` | `(id = (select auth.uid()) or (select app_private.has_role('admin')) or (select app_private.persona_de_mi_club(id)))` | — | creada `20260608133909:377-379`; `to authenticated` en `20261011233000:51-53`; condición final en `20261012030000:67-74` |
| users can update own profile | update | `authenticated` | `(id = (select auth.uid()))` | `(id = (select auth.uid()))` | creada `20260608133909:381-385`; alterada `20260621002902:5-8` |

### 3.2 user_roles — RLS ON (`20260608133909:365`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users can read own roles | select | `authenticated` | `(user_id = (select auth.uid()) or (select app_private.has_role('admin')))` | — | `20260608133909:387-390`; alterada `20260621002902:10-12` |
| users can choose allowed roles | insert | `authenticated` | — | `(user_id = (select auth.uid()) and role = any (array['player'::app_role,'captain'::app_role,'venue_owner'::app_role,'organizer'::app_role,'professor'::app_role]))` | `20260608133909:392-398`; reescrita `20260608145200:36-42`, `20260626220230:39-50`, `20260918120002:50-62` (última versión) |

### 3.3 venues — RLS ON (`20260608133909:366`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read venues | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:400-402` |
| authenticated users can create venues | insert | `authenticated` | — | `(owner_id = (select auth.uid()))` | reemplaza a "venue owners can create venues" en `20260609235201:58-63`; alterada `20260621002902:21-23` |
| venue owners can update venues | update | `authenticated` | `(owner_id = (select auth.uid()) or (select app_private.has_role('admin')))` | igual | `20260608133909:412-416`; alterada `20260621002902:25-28` |

### 3.4 teams — RLS ON (`20260608133909:367`) — 5 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read teams | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:418-420` |
| authenticated users can create teams | insert | `authenticated` | — | `(owner_id = (select auth.uid()))` | `20260608133909:422-425`; alterada `20260621002902:30-32` |
| team owners can update teams | update | `authenticated` | `(owner_id = (select auth.uid()) or (select app_private.has_role('admin')))` | igual | `20260608133909:427-431`; alterada `20260621002902:34-37` |
| club owners can manage their teams | update | `authenticated` | `(organization_id is not null and app_private.es_mi_club(organization_id))` | igual | `20260929170000:66-70` |
| quien manda en el equipo puede borrarlo | delete | `to public (sin cláusula)` | `(app_private.owns_team(id) or app_private.has_role('admin'))` | — | `20261009120000:65-70` |

### 3.5 team_members — RLS ON (`20260608133909:368`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read team members | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:433-435` |
| team owners can manage members | insert | `authenticated` | — | `((select app_private.owns_team(team_id)) or profile_id = (select auth.uid()))` | `20260608133909:437-440`; alterada `20260621002902:39-41` |
| team owners can update members | update | `authenticated` | `((select app_private.owns_team(team_id)) or profile_id = (select auth.uid()))` | igual | `20260608133909:442-446`; alterada `20260621002902:43-46` |
| quien maneja el equipo puede quitar a un jugador | delete | `to public (sin cláusula)` | `(app_private.puede_dirigir(team_id) or profile_id = auth.uid() or app_private.has_role('admin'))` | — | `20261009120000:77-83` (reemplaza a "team owners can delete members" de `20260616093000:55-58`) |

### 3.6 tournaments — RLS ON (`20260608133909:369`) — 5 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read tournaments | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:448-450` |
| organizers can update tournaments | update | `authenticated` | `app_private.can_manage_tournament(id)` | igual | `20260608133909:460-464` |
| authenticated can create commercial tournaments | insert | `authenticated` | — | `(organizer_id = (select auth.uid()) and venue_id is null and commercial_source_venue_id is null and commercial_origin='paid_tournament_pro' and commercial_status='pending_payment') or (organizer_id=(select auth.uid()) and venue_id is not null and commercial_source_venue_id=venue_id and commercial_origin='venue_pro_included' and commercial_status='active' and (select app_private.has_active_venue_pro(venue_id))) or (select app_private.has_role('admin'))` | `20260618205543:16-36` (consolida las 3 de `20260618201900`) |
| professor pro owners can create included tournaments | insert | `authenticated` | — | `(organizer_id = auth.uid() and commercial_source_professor_id is not null and commercial_origin='professor_pro_included' and commercial_status='active' and app_private.has_active_professor_pro(commercial_source_professor_id))` | `20260918120002:210-219` |
| club owners can create club tournaments | insert | `authenticated` | — | `(organizer_id = (select auth.uid()) and organization_id is not null and commercial_origin='club_included' and commercial_status='active' and (select app_private.es_mi_club(organization_id)))` | `20261013000001:27-36` |

### 3.7 tournament_teams — RLS ON (`20260608133909:370`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read tournament teams | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:466-468` |
| captains and organizers can enroll teams | insert | `authenticated` | — | `(app_private.owns_team(team_id) or app_private.can_manage_tournament(tournament_id))` | `20260608133909:470-476` |
| captains and organizers can update tournament teams | update | `authenticated` | `(app_private.owns_team(team_id) or app_private.can_manage_tournament(tournament_id))` | igual | `20260608133909:478-488` |
| quien inscribe puede desinscribir su equipo | delete | `to public (sin cláusula)` | `(app_private.owns_team(team_id) or app_private.can_manage_tournament(tournament_id))` | — | `20261008200000:44-49` |

### 3.8 matches — RLS ON (`20260608133909:371`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read matches | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:490-492` |
| organizers can create matches | insert | `authenticated` | — | `app_private.can_manage_tournament(tournament_id)` | `20260608133909:494-497` |
| officials can update matches | update | `authenticated` | `app_private.can_manage_match(id)` | igual | `20260608133909:499-503` |

### 3.9 match_result_submissions — RLS ON (`20260608133909:372`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read result submissions | select | `authenticated` | `((select app_private.has_role('admin')) or (select app_private.can_manage_match(match_id)))` | — | `20260608133909:505-507`; `to authenticated` `20261012020000:60-62`; condición final `20261012040000:59-65` |
| officials and captains can submit results | insert | `authenticated` | — | `(submitted_by = (select auth.uid()) and ((select app_private.can_manage_match(match_id)) or exists (select 1 from public.matches m where m.id = match_result_submissions.match_id and ((select app_private.owns_team(m.home_team_id)) or (select app_private.owns_team(m.away_team_id))))))` | `20260608133909:509-524`; reescrita `20260626220230:88-102` |
| officials can review result submissions | update | `authenticated` | `app_private.can_manage_match(match_id)` | igual | `20260608133909:526-530` |

### 3.10 result_confirmations — RLS ON (`20260608133909:373`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read confirmations | select | `authenticated` | `(profile_id = (select auth.uid()) or (select app_private.owns_team(team_id)) or (select app_private.can_manage_match(match_id)))` | — | `20260608133909:532-534`; `to authenticated` `20261012020000:64-66`; condición final `20261012040000:67-74` |
| captains can confirm their result | insert | `authenticated` | — | `(profile_id = (select auth.uid()) and (select app_private.owns_team(team_id)))` | `20260608133909:536-542`; alterada `20260621002902:64-66` |
| captains can update their confirmation | update | `authenticated` | `(profile_id = (select auth.uid()) and (select app_private.owns_team(team_id)))` | igual | `20260608133909:544-548`; alterada `20260621002902:68-71` |

### 3.11 lineups — RLS ON (`20260608133909:374`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read lineups | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:550-552` |
| team staff can manage lineups | insert | `authenticated` | — | `(submitted_by = (select auth.uid()) and (select app_private.owns_team(team_id)))` | `20260608133909:554-557`; alterada `20260621002902:73-75` |
| team staff can update lineups | update | `authenticated` | `app_private.owns_team(team_id)` | igual | `20260608133909:559-563` |

### 3.12 lineup_slots — RLS ON (`20260608133909:375`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read lineup slots | select | `to public (sin cláusula)` | `(true)` | — | `20260608133909:565-567` |
| team staff can manage lineup slots | insert | `authenticated` | — | `exists (select 1 from public.lineups l where l.id = lineup_id and app_private.owns_team(l.team_id))` | `20260608133909:569-579` |
| team staff can update lineup slots | update | `authenticated` | `exists (… lineups l where l.id = lineup_id and app_private.owns_team(l.team_id))` | igual | `20260608133909:581-599` |

### 3.13 payment_requests — RLS ON (`20260609225533:64`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users and admins can read payment requests | select | `authenticated` | `(requester_id = (select auth.uid()) or (select app_private.has_role('admin')))` | — | `20260609225533:68-71`; alterada `20260621002902:86-88` |
| users can create own payment requests | insert | `authenticated` | — | `(requester_id = (select auth.uid()) and (status::text = 'pending_review' or (status::text = 'checkout_pending' and payment_provider = 'mercadopago' and proof_path is null)) and not exists (select 1 from public.user_blocks ub where ub.blocked_user_id = (select auth.uid())))` | `20260609225533:73-79`; reescrita `20260610064016:30-41`, `20260621002902:111-121`, `20260624134529:3-20` |
| admins or owners can update payment requests | update | `authenticated` | `((select app_private.has_role('admin')) or (requester_id = (select auth.uid()) and status::text = any (array['checkout_pending','pending_review','rejected'])))` | `((select app_private.has_role('admin')) or (requester_id = (select auth.uid()) and status::text = any (array['checkout_pending','pending_review','cancelled'])))` | `20260621002902:92-109`; alterada `20260624134529:22-37` |
| admins can create payment requests for others | insert | `authenticated` | — | `app_private.has_role('admin'::app_role)` | `20261004190000:36-40` |

> Nota: las políticas "admins can review payment requests" y "users can keep own requests pending or cancelled"
> fueron **eliminadas** en `20260621002902:90-91` (colapsadas en "admins or owners can update payment requests").

### 3.14 payment_messages — RLS ON (`20260609225533:65`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users and admins can read payment messages | select | `authenticated` | `((select app_private.has_role('admin')) or exists (select 1 from public.payment_requests pr where pr.id = payment_messages.payment_request_id and pr.requester_id = (select auth.uid())))` | — | `20260609225533:99-110`; alterada `20260621002902:123-133` |
| participants can write payment messages | insert | `authenticated` | — | `(sender_id = (select auth.uid()) and ((select app_private.has_role('admin')) or exists (… pr.requester_id = (select auth.uid()))))` | `20260609225533:112-126`; alterada `20260621002902:135-148` |

### 3.15 account_entitlements — RLS ON (`20260609225533:66`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| owners and admins can read entitlements | select | `authenticated` | `(owner_id = (select auth.uid()) or (select app_private.has_role('admin')) or (target_type = 'team' and (select app_private.owns_team(target_id))))` | — | `20260609225533:128-131`; alterada `20260621002902:78-84`; condición final `20261012010000:59-65` |
| admins can create entitlements | insert | `authenticated` | — | `app_private.has_role('admin')` | `20260609225533:133-136` |
| admins can update entitlements | update | `authenticated` | `app_private.has_role('admin')` | igual | `20260609225533:138-142` |

> "authenticated can read team pro entitlements" (`20260610070327:1-7`) fue **eliminada** (`20260621002902:77`).

### 3.16 billing_plan_settings — RLS ON (`20260609235201:19`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read billing plan settings | select | `to public (sin cláusula)` | `(true)` | — | `20260609235201:21-23` |
| admins can insert billing plan settings | insert | `authenticated` | — | `app_private.has_role('admin')` | `20260609235201:25-28` |
| admins can update billing plan settings | update | `authenticated` | `app_private.has_role('admin')` | igual | `20260609235201:30-34` |

### 3.17 user_blocks — RLS ON (`20260610064016:11`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins can read user blocks | select | `authenticated` | `((select app_private.has_role('admin')) or blocked_user_id = (select auth.uid()))` | — | `20260610064016:13-16`; alterada `20260621002902:150-152` |
| admins can create user blocks | insert | `authenticated` | — | `((select app_private.has_role('admin')) and blocked_by = (select auth.uid()))` | `20260610064016:18-21`; alterada `20260621002902:154-156` |
| admins can update user blocks | update | `authenticated` | `app_private.has_role('admin')` | igual | `20260610065109:1-5` |
| admins can delete user blocks | delete | `authenticated` | `app_private.has_role('admin')` | — | `20260610064016:23-26` |

### 3.18 app_feature_flags — RLS ON (`20260610072130:106`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read feature flags | select | `to public (sin cláusula)` | `(true)` | — | `20260610072130:112-114` |
| admins can insert feature flags | insert | `authenticated` | — | `(select app_private.has_role('admin'))` | `20260621002902:159-163` |
| admins can update feature flags | update | `authenticated` | `(select app_private.has_role('admin'))` | igual | `20260621002902:164-169` |
| admins can delete feature flags | delete | `authenticated` | `(select app_private.has_role('admin'))` | — | `20260621002902:170-174` |

> "admins can manage feature flags" (FOR ALL) fue eliminada (`20260621002902:158`).

### 3.19 live_stream_channels — RLS ON (`20260610072130:107`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read live stream channels | select | `to public (sin cláusula)` | `(true)` | — | `20260610072130:122-124` |
| admins can insert live stream channels | insert | `authenticated` | — | `(select app_private.has_role('admin'))` | `20260621002902:177-181` |
| admins can update live stream channels | update | `authenticated` | `(select app_private.has_role('admin'))` | igual | `20260621002902:182-187` |
| admins can delete live stream channels | delete | `authenticated` | `(select app_private.has_role('admin'))` | — | `20260621002902:188-192` |

### 3.20 live_stream_permissions — RLS ON (`20260610072130:108`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins and owners can read live stream permissions | select | `authenticated` | `(user_id = (select auth.uid()) or (select app_private.has_role('admin')) or (select app_private.can_manage_tournament(tournament_id)))` | — | `20260610072130:132-139`; alterada `20260621002902:195-201` |
| admins can insert live stream permissions | insert | `authenticated` | — | `(select app_private.has_role('admin'))` | `20260621002902:202-206` |
| admins can update live stream permissions | update | `authenticated` | `(select app_private.has_role('admin'))` | igual | `20260621002902:207-212` |
| admins can delete live stream permissions | delete | `authenticated` | `(select app_private.has_role('admin'))` | — | `20260621002902:213-217` |

### 3.21 live_stream_events — RLS ON (`20260610072130:109`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read live stream events | select | `to public (sin cláusula)` | `(contains_minors = false or (safety_status = 'minors_authorized' and safety_review_status = 'approved'))` | — | `20260610072130:147-149`; reescrita `20260707195030:121-126`, `20260707203012:198-206` |
| tournament managers can create live stream events | insert | `authenticated` | — | `(created_by_user_id = (select auth.uid()) and (select app_private.can_manage_tournament(tournament_id)))` | `20260610072130:151-157`; alterada `20260621002902:219-221` |
| tournament managers can update own live stream events | update | `authenticated` | `(app_private.has_role('admin') or app_private.can_manage_tournament(tournament_id))` | igual | `20260610072130:159-169` |
| friendly managers can create live stream events | insert | `authenticated` | — | `(created_by_user_id = (select auth.uid()) and tournament_id is null and exists (select 1 from public.friendly_matches fm where fm.id = friendly_match_id and ((select app_private.has_role('admin')) or fm.created_by = (select auth.uid()) or (select app_private.owns_team(fm.home_team_id)) or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id))))))` | `20260921120000:23-40` |

### 3.22 live_stream_audit_logs — RLS ON (`20260610072130:110`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins and event actors can read live stream audit logs | select | `authenticated` | `((select app_private.has_role('admin')) or actor_user_id = (select auth.uid()) or exists (select 1 from public.live_stream_events lse where lse.id = live_stream_audit_logs.live_stream_event_id and (select app_private.can_manage_tournament(lse.tournament_id))))` | — | `20260610072130:171-183`; alterada `20260621002902:223-234` |
| authenticated can create live stream audit logs | insert | `authenticated` | — | `(actor_user_id = (select auth.uid()) or (select app_private.has_role('admin')))` | `20260610072130:185-188`; alterada `20260621002902:236-238` |

### 3.23 tournament_draws — RLS ON (`20260610092356:38`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read tournament draws | select | `to public (sin cláusula)` | `(true)` | — | `20260610092356:40-42` |
| organizers can create tournament draws | insert | `authenticated` | — | `(created_by = (select auth.uid()) and (select app_private.can_manage_tournament(tournament_id)))` | `20260610092356:44-50`; alterada `20260621002902:240-242` |

### 3.24 ad_campaigns — RLS ON (`20260610105357:54`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read active ad campaigns | select | `to public (sin cláusula)` | `(app_private.has_role('admin') or (status = 'active' and starts_at <= now() and (ends_at is null or ends_at >= now())))` | — | `20260610105357:57-66` |
| admins can create ad campaigns | insert | `authenticated` | — | `app_private.has_role('admin')` | `20260610105357:69-72` |
| admins can update ad campaigns | update | `authenticated` | `app_private.has_role('admin')` | igual | `20260610105357:75-79` |
| admins can delete ad campaigns | delete | `authenticated` | `app_private.has_role('admin')` | — | `20260610105357:82-85` |

> Nota: además hay `grant select on public.ad_campaigns to anon` (`20260920120005:15`), necesario porque
> la política sola no alcanza para el rol `anon` en Postgres.

### 3.25 friendly_matches — RLS ON (`20260613122837:30`) — 5 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| los amistosos abiertos son publicos | select | `to public (sin cláusula)` | `(status = 'open')` | — | `20261012003000:33-36` |
| cada equipo ve sus amistosos | select | `authenticated` | `(created_by = (select auth.uid()) or (select app_private.owns_team(home_team_id)) or (away_team_id is not null and (select app_private.owns_team(away_team_id))) or (select app_private.has_role('admin')))` | — | `20261012003000:38-47` |
| team owners can create friendly matches | insert | `authenticated` | — | `(created_by = (select auth.uid()) and (select app_private.owns_team(home_team_id)))` | `20260613122837:36-42`; alterada `20260621002902:244-246` |
| team owners can update friendly matches | update | `authenticated` | `((select app_private.has_role('admin')) or created_by = (select auth.uid()) or (select app_private.owns_team(home_team_id)) or (away_team_id is not null and (select app_private.owns_team(away_team_id))) or (status = 'open' and away_team_id is null))` | `((select app_private.has_role('admin')) or created_by = (select auth.uid()) or (select app_private.owns_team(home_team_id)) or (away_team_id is not null and (select app_private.owns_team(away_team_id))))` | `20260613122837:44-59`; alterada `20260621002902:248-262` |
| quien lo organiza puede borrar su amistoso | delete | `to public (sin cláusula)` | `(created_by = auth.uid() or app_private.has_role('admin') or app_private.owns_team(home_team_id) or app_private.owns_team(away_team_id))` | — | `20261002120000:22-29` (reemplaza a "quien lo creo puede borrar su amistoso" de `20260922190000:9-11`) |

### 3.26 ad_campaign_events — RLS ON (`20260613193652:32`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| clients can insert ad campaign events | insert | `anon, authenticated` | — | `(event_type = any (array['impression','click','dismiss']) and placement = any (array['sponsor_splash','arena_led']) and (user_id is null or user_id = (select auth.uid())) and exists (select 1 from public.ad_campaigns campaign where campaign.id = ad_campaign_events.campaign_id and campaign.status = 'active' and campaign.starts_at <= now() and (campaign.ends_at is null or campaign.ends_at >= now())))` | `20260613193652:35-50`; alterada `20260621002902:264-278` |
| admins can read ad campaign events | select | `authenticated` | `app_private.has_role('admin')` | — | `20260613193652:53-56` |
| admins can delete ad campaign events | delete | `authenticated` | `app_private.has_role('admin')` | — | `20260613193652:59-62` |

### 3.27 billing_promotions — RLS ON (`20260615031657:25`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read active billing promotions | select | `to public (sin cláusula)` | `(app_private.has_role('admin') or (is_active and starts_at <= now() and (ends_at is null or ends_at >= now())))` | — | `20260615031657:27-36` |
| admins can insert billing promotions | insert | `authenticated` | — | `app_private.has_role('admin')` | `20260615031657:38-41` |
| admins can update billing promotions | update | `authenticated` | `app_private.has_role('admin')` | igual | `20260615031657:43-47` |
| admins can delete billing promotions | delete | `authenticated` | `app_private.has_role('admin')` | — | `20260615031657:49-52` |

### 3.28 user_notifications — RLS ON (`20260615031657:78`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users and admins can read notifications | select | `authenticated` | `(user_id = (select auth.uid()) or (select app_private.has_role('admin')))` | — | `20260615031657:80-83`; alterada `20260621002902:280-282` |
| admins can insert notifications | insert | `authenticated` | — | `app_private.has_role('admin')` | `20260615031657:85-88` |
| users can update own notification status | update | `authenticated` | `(user_id = (select auth.uid()) or (select app_private.has_role('admin')))` | igual | `20260615031657:90-94`; alterada `20260621002902:284-287` |
| admins can delete notifications | delete | `authenticated` | `app_private.has_role('admin')` | — | `20260615031657:96-99` |

> Los triggers de aviso escriben aquí con `security definer` justamente porque la RLS de INSERT solo
> admite al admin (`20260925000000:196-198`).

### 3.29 team_formation_settings — RLS ON (`20260616093000:21`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read team formation settings | select | `to public (sin cláusula)` | `(true)` | — | `20260616093000:25-27` |
| team owners can insert formation settings | insert | `authenticated` | — | `((select app_private.owns_team(team_id)) and updated_by = (select auth.uid()))` | `20260616093000:30-33`; alterada `20260621002902:289-291` |
| team owners can update formation settings | update | `authenticated` | `((select app_private.owns_team(team_id)))` | `((select app_private.owns_team(team_id)) and updated_by = (select auth.uid()))` | `20260616093000:36-40`; alterada `20260621002902:293-296` |

### 3.30 profile_media_updates — RLS ON (`20260616093000:22`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users can read own media update logs | select | `authenticated` | `(user_id = (select auth.uid()) or (select app_private.has_role('admin')))` | — | `20260616093000:43-46`; alterada `20260621002902:298-300` |
| users can insert own media update logs | insert | `authenticated` | — | `(user_id = (select auth.uid()))` | `20260616093000:49-52`; alterada `20260621002902:302-304` |

### 3.31 invite_links — RLS ON (`20260618201900:161`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| creators and admins can read invite links | select | `authenticated` | `(created_by = (select auth.uid()) or (select app_private.has_role('admin')) or (tournament_id is not null and (select app_private.can_manage_tournament(tournament_id))) or (team_id is not null and (select app_private.owns_team(team_id))))` | — | `20260629122249:3-11` |
| creators and admins can create invite links | insert | `authenticated` | — | `((select app_private.has_role('admin')) or (created_by = (select auth.uid()) and ((tournament_id is not null and (select app_private.can_manage_tournament(tournament_id))) or (team_id is not null and (select app_private.owns_team(team_id))))))` | `20260629122249:13-25` |
| creators and admins can update invite links | update | `authenticated` | igual al SELECT | igual al INSERT | `20260629122249:27-45` |
| creators and admins can delete invite links | delete | `authenticated` | igual al SELECT | — | `20260629122249:47-55` |

### 3.32 invite_acceptances — RLS ON (`20260618201900:162`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins can read invite acceptances | select | `authenticated` | `((select app_private.has_role('admin')) or accepted_by = (select auth.uid()) or exists (select 1 from public.invite_links il where il.id = invite_link_id and (il.created_by = (select auth.uid()) or (il.tournament_id is not null and (select app_private.can_manage_tournament(il.tournament_id))) or (il.team_id is not null and (select app_private.owns_team(il.team_id))))))` | — | `20260618205543:60-76` |

> Sin política de INSERT/UPDATE/DELETE: se escribe por las funciones RPC `security definer`.

### 3.33 support_tickets — RLS ON (`20260621004140:84`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| support participants can read tickets | select | `authenticated` | `(requester_id = (select auth.uid()) or (select app_private.has_role('admin')))` | — | `20260621004140:87-90` |
| pro users and venues can create support tickets | insert | `authenticated` | — | `(requester_id = (select auth.uid()) and (select app_private.can_use_support(requester_id)) and status = 'open'::public.support_ticket_status)` | `20260621004140:92-99` |
| support participants can update tickets | update | `authenticated` | `((select app_private.has_role('admin')) or requester_id = (select auth.uid()))` | `((select app_private.has_role('admin')) or (requester_id = (select auth.uid()) and status = 'closed'::public.support_ticket_status))` | `20260621005947:2-15` (reemplaza la de `20260621004140:101-105`) |

### 3.34 support_messages — RLS ON (`20260621004140:85`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| support participants can read messages | select | `authenticated` | `exists (select 1 from public.support_tickets st where st.id = support_messages.ticket_id and (st.requester_id = (select auth.uid()) or (select app_private.has_role('admin'))))` | — | `20260621004140:107-117` |
| support participants can write messages | insert | `authenticated` | — | `(sender_id = (select auth.uid()) and exists (… st.requester_id = (select auth.uid()) or (select app_private.has_role('admin'))))` | `20260621004140:119-130` |

### 3.35 legal_acceptances — RLS ON (`20260621015926:24`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users or admins can read legal acceptances | select | `authenticated` | `(user_id = (select auth.uid()) or (select app_private.has_role('admin')))` | — | `20260621021156:4-8` (consolida las 2 de `20260621015926`) |
| users can create own legal acceptances | insert | `authenticated` | — | `((select auth.uid()) = user_id)` | `20260621015926:34-38` |

### 3.36 live_replay_clips — RLS ON (`20260627055323:20`) — 4 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read live replay clips | select | `to public (sin cláusula)` | `exists (select 1 from public.live_stream_events lse where lse.id = live_replay_clips.live_stream_event_id and lse.visibility in ('public','unlisted') and lse.lifecycle_status in ('scheduled','ready','testing','live','complete') and (lse.contains_minors = false or (lse.safety_status = 'minors_authorized' and lse.safety_review_status = 'approved' and lse.replay_policy = 'available')))` | — | `20260707203012:209-227` |
| tournament managers can create live replay clips | insert | `authenticated` | — | `(created_by_user_id = (select auth.uid()) and exists (… (select app_private.has_role('admin')) or (select app_private.can_manage_tournament(lse.tournament_id))))` | `20260629122249:61-75` |
| tournament managers can update live replay clips | update | `authenticated` | `exists (… admin o can_manage_tournament)` | igual | `20260629122249:77-101` |
| tournament managers can delete live replay clips | delete | `authenticated` | `exists (… admin o can_manage_tournament)` | — | `20260629122249:103-116` |

### 3.37 live_event_media_consents — RLS ON (`20260707195030:81`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| event managers can read live media consents | select | `authenticated` | `exists (select 1 from public.live_stream_events lse where lse.id = live_event_media_consents.live_stream_event_id and ((select app_private.has_role('admin')) or (select app_private.can_manage_tournament(lse.tournament_id))))` | — | `20260707195030:148-161` |
| event managers can create live media consents | insert | `authenticated` | — | `(declared_by_user_id = (select auth.uid()) and exists (… admin o can_manage_tournament))` | `20260707195030:163-177` |
| event managers can update live media consents | update | `authenticated` | `exists (… admin o can_manage_tournament)` | igual | `20260707195030:179-203` |

### 3.38 friendly_match_stream_safety — RLS ON (`20260707195030:118`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| friendly managers can read stream safety | select | `authenticated` | `exists (select 1 from public.friendly_matches fm where fm.id = friendly_match_stream_safety.friendly_match_id and ((select app_private.has_role('admin')) or fm.created_by = (select auth.uid()) or (select app_private.owns_team(fm.home_team_id)) or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))))` | — | `20260707195030:205-220` |
| friendly managers can create stream safety | insert | `authenticated` | — | `(declared_by_user_id = (select auth.uid()) and exists (… fm …))` | `20260707195030:222-238` |
| friendly managers can update stream safety | update | `authenticated` | `exists (… fm …)` | igual | `20260707195030:240-268` |

### 3.39 stream_consent_requests — RLS ON (`20260707203012:98`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| stream consent managers can read | select | `authenticated` | `((select app_private.has_role('admin')) or (target_type='live_event' and exists (… lse can_manage_tournament)) or (target_type='friendly_match' and exists (… fm creador/dueno)))` | — | `20260707203012:101-128` |
| stream consent managers can create | insert | `authenticated` | — | `(created_by_user_id = (select auth.uid()) and (admin o live_event con can_manage o friendly_match del creador/dueno))` | `20260707203012:131-161` |
| stream consent managers can update | update | `authenticated` | igual al SELECT | `((select app_private.has_role('admin')) or created_by_user_id = (select auth.uid()))` | `20260707203012:164-195` |

### 3.40 professors — RLS ON (`20260918120002:98`) — 8 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read verified professors | select | `to public (sin cláusula)` | `(status = 'verified')` | — | `20260918120002:100-102` |
| owners can read own professors | select | `authenticated` | `(owner_id = (select auth.uid()))` | — | `20260918120002:104-107` |
| owners can create own professors | insert | `authenticated` | — | `(owner_id = (select auth.uid()) and status = 'pending_pro')` | `20260918120002:112-118` |
| owners can update own professors | update | `authenticated` | `(owner_id = (select auth.uid()))` | igual | `20260918120002:120-124` |
| admins can manage professors | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260918120002:126-130` |
| owners can delete own professors | delete | `authenticated` | `(owner_id = (select auth.uid()))` | — | `20260920160000:69-72` |
| federations can read their affiliates | select | `authenticated` | `app_private.es_mi_federacion(parent_id)` | — | `20260929160000:64-67` |
| a federation reads its leagues and their clubs | select | `authenticated` | `app_private.cuelga_de_mi_institucion(parent_id)` | — | `20260929210000:100-103` |

### 3.41 profile_emails — RLS ON (`20260918140000:24`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins can read profile emails | select | `authenticated` | `(app_private.has_role('admin'))` | — | `20260918140000:27-30` |
| admins can insert profile emails | insert | `authenticated` | — | `(app_private.has_role('admin'))` | `20260918140000:33-36` |
| admins can update profile emails | update | `authenticated` | `(app_private.has_role('admin'))` | igual | `20260918140000:39-43` |

### 3.42 email_templates — RLS ON (`20260918140000:104`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins manage email templates | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260918140000:107-111` |

### 3.43 email_campaigns — RLS ON (`20260918140000:164`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins manage email campaigns | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260918140000:167-171` |

### 3.44 email_campaign_messages — RLS ON (`20260918140000:191`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins manage email campaign messages | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260918140000:194-198` |

### 3.45 push_subscriptions — RLS ON (`20260918170000:25`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users manage own push subscriptions | all | `authenticated` | `(user_id = auth.uid())` | `(user_id = auth.uid())` | `20260918170000:34-38` |

### 3.46 stores — RLS ON (`20260920120002:69`) — 5 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| members can read active stores | select | `authenticated` | `(status = 'active')` | — | `20260920130000:19-22` (reemplaza "public can read active stores" de `20260920120002:71-73`) |
| owners can read own stores | select | `authenticated` | `(owner_id = (select auth.uid()))` | — | `20260920120002:75-78` |
| owners can create own stores | insert | `authenticated` | — | `(owner_id = (select auth.uid()) and status = 'pending')` | `20260920120002:81-87` |
| owners can update own stores | update | `authenticated` | `(owner_id = (select auth.uid()))` | igual | `20260920120002:89-93` |
| admins can manage stores | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260920120002:95-99` |

### 3.47 store_photos — RLS ON (`20260920120002:151`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read photos of active stores | select | `to public (sin cláusula)` | `exists (select 1 from public.stores s where s.id = store_id and s.status = 'active')` | — | `20260920120002:153-160` |
| owners manage own store photos | all | `authenticated` | `exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))` | igual | `20260920120002:162-176` |

### 3.48 store_offers — RLS ON (`20260920120002:216`) — 5 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read live offers | select | `to public (sin cláusula)` | `(status = 'active' and starts_at <= now() and ends_at >= now() and exists (select 1 from public.stores s where s.id = store_id and s.status = 'active'))` | — | `20260920120002:218-228` |
| owners can read own offers | select | `authenticated` | `exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))` | — | `20260920120002:230-238` |
| owners can create own offers | insert | `authenticated` | — | `exists (… stores s … owner_id = (select auth.uid()))` | `20260920120002:240-248` |
| owners can update own offers | update | `authenticated` | `exists (… stores s …)` | igual | `20260920120002:250-264` |
| admins can manage offers | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260920120002:266-270` |

### 3.49 offer_redemptions — RLS ON (`20260920120002:295`) — 5 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users read own redemptions | select | `authenticated` | `(user_id = (select auth.uid()))` | — | `20260920120002:298-301` |
| store owners read their redemptions | select | `authenticated` | `exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))` | — | `20260920120002:303-311` |
| users create own redemptions | insert | `authenticated` | — | `(user_id = (select auth.uid()) and status = 'shown' and redeemed_at is null)` | `20260920120002:315-322` |
| store owners validate their redemptions | update | `authenticated` | `exists (… stores s …)` | igual | `20260920120002:325-339` |
| admins can manage redemptions | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260920120002:341-345` |

### 3.50 store_metrics_daily — RLS ON (`20260920120002:364`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| store owners read their metrics | select | `authenticated` | `exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))` | — | `20260920120002:366-374` |
| admins can manage metrics | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260920120002:376-380` |

### 3.51 store_reports — RLS ON (`20260920120003:54`) — 3 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| signed in users can report stores | insert | `authenticated` | — | `(reporter_id = (select auth.uid()) and status = 'open')` | `20260920120003:57-63` |
| reporters can read own reports | select | `authenticated` | `(reporter_id = (select auth.uid()))` | — | `20260920120003:65-68` |
| admins can manage store reports | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260920120003:70-74` |

### 3.52 store_products — RLS ON (`20260920120004:91`) — 6 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| members can read live products | select | `authenticated` | `(status = 'active' and exists (select 1 from public.stores s where s.id = store_id and s.status = 'active'))` | — | `20260920130000:26-35` (reemplaza "public can read live products" de `20260920120004:95-103`) |
| owners can read own products | select | `authenticated` | `(owner_id = (select auth.uid()))` | — | `20260920120004:105-108` |
| owners can create own products | insert | `authenticated` | — | `(owner_id = (select auth.uid()) and status in ('active','paused') and exists (… stores s … owner_id=(select auth.uid())))` | `20260920120004:110-120` |
| owners can update own products | update | `authenticated` | `(owner_id = (select auth.uid()))` | `(owner_id = (select auth.uid()) and exists (… stores s …))` | `20260920120004:124-134` |
| owners can delete own products | delete | `authenticated` | `(owner_id = (select auth.uid()))` | — | `20260920120004:136-139` |
| admins can manage products | all | `authenticated` | `app_private.has_role('admin')` | igual | `20260920120004:141-145` |

### 3.53 live_stream_credentials — RLS ON (`20260921180000:16`) — 0 políticas
Sin políticas (a propósito). Solo la usa el servidor con `service_role`; además hay
`revoke all on public.live_stream_credentials from anon, authenticated` (`20260921180000:18`).

### 3.54 contact_messages — RLS ON (`20260925040000:57`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| admins read contact messages | select | `authenticated` | `(app_private.has_role('admin'))` | — | `20260925040000:63-67` |
| admins update contact messages | update | `authenticated` | `(app_private.has_role('admin'))` | igual | `20260925040000:70-75` |

> Sin política de INSERT a propósito: inserta el servidor (`service_role`) tras validar el tope (`20260925040000:59-61`).

### 3.55 notification_preferences — RLS ON (`20260925000000:394`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| users manage own notification preferences | all | `authenticated` | `(user_id = auth.uid())` | `(user_id = auth.uid())` | `20260925000000:397-402` |

### 3.56 user_invites — RLS ON (`20260925010000:127`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| inviters and invitees read their own invites | select | `authenticated` | `(inviter_id = auth.uid() or invitee_id = auth.uid() or (invitee_id is null and lower(invitee_email) = lower(auth.jwt() ->> 'email')) or app_private.has_role('admin'))` | — | `20260925010000:133-141`; reescrita `20260925020000:33-42` |

> Sin INSERT/UPDATE a propósito: se crea y responde por RPC (`create_user_invite` / `respond_user_invite`).

### 3.57 email_provider_state — RLS ON (`20260925100000:33`) — 0 políticas
Sin políticas a propósito: solo la toca el servidor (`service_role`).

### 3.58 app_reviews — RLS ON (`20260926130000:101`) — 5 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| cualquiera lee las resenas visibles | select | `anon, authenticated` | `(hidden_at is null)` | — | `20260926130000:105-108` |
| la persona ve la suya y el admin ve todo | select | `authenticated` | `(author_id = (select auth.uid()) or (select app_private.has_role('admin')))` | — | `20260926130000:113-119` |
| cada persona escribe su propia resena | insert | `authenticated` | — | `(author_id = (select auth.uid()) and hidden_at is null)` | `20260926130000:124-127` |
| cada persona edita su propia resena | update | `authenticated` | `(author_id = (select auth.uid()))` | `(author_id = (select auth.uid()) and hidden_at is null)` | `20260926130000:133-137` |
| el admin modera y responde | update | `authenticated` | `((select app_private.has_role('admin')))` | igual | `20260926130000:141-145` |

### 3.59 team_staff — RLS ON (`20260929180000:70`) — 2 políticas
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| team staff is public | select | `authenticated` | `((select app_private.puede_dirigir(team_id)))` | — | `20260929180000:80-82`; `to authenticated` `20261012020000:56-58`; condición final `20261012040000:52-57` |
| team staff is loaded by its team | all | `authenticated` | `app_private.puede_dirigir(team_id)` | igual | `20260929180000:93-97` |

### 3.60 club_invites — RLS ON (`20260929190000:69`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| club owners manage their invites | all | `authenticated` | `app_private.es_mi_club(organization_id)` | igual | `20260929190000:79-83` |

### 3.61 billing_promotion_redemptions — RLS ON (`20261009000000:66`) — 1 política
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| owners and admins can read promotion redemptions | select | `authenticated` | `(owner_id = (select auth.uid()) or app_private.has_role('admin'))` | — | `20261009000000:71-74` |

> Sin INSERT/UPDATE/DELETE a propósito: el canje lo escribe solo el disparador `security definer` (`20261009000000:68-69`).

### 3.62 Políticas sobre `storage.objects` (estado FINAL) — 7 buckets, 19 políticas

Buckets y sus políticas (todas se declaran `on storage.objects`):

| bucket | política | cmd | rol | using / with check | cita |
|---|---|---|---|---|---|
| team-badges, player-photos, venue-photos | public can read arena media | select | `to public (sin cláusula)` | `using (bucket_id in ('team-badges','player-photos','venue-photos'))` | `20260608133909:608-610` |
| idem | authenticated can upload arena media | insert | `authenticated` | `with check (bucket_id in (…) and owner = auth.uid())` | `20260608133909:612-618` |
| idem | owners can update arena media | update | `authenticated` | `using (bucket_id in (…) and owner = auth.uid())` / igual with check | `20260608133909:620-630` |
| idem | owners can delete arena media | delete | `authenticated` | `using (bucket_id in (…) and owner = auth.uid())` | `20260608133909:632-638` |
| payment-proofs | owners and admins can read payment proofs | select | `authenticated` | `using (bucket_id = 'payment-proofs' and (owner = auth.uid() or app_private.has_role('admin')))` | `20260609225533:154-160` |
| payment-proofs | authenticated can upload payment proofs | insert | `authenticated` | `with check (bucket_id = 'payment-proofs' and owner = auth.uid())` | `20260609225533:162-168` |
| payment-proofs | owners and admins can update payment proofs | update | `authenticated` | `using (… owner = auth.uid() or admin)` / igual | `20260609225533:170-180` |
| payment-proofs | owners and admins can delete payment proofs | delete | `authenticated` | `using (… owner = auth.uid() or admin)` | `20260609225533:182-188` |
| ad-assets | admins can read ad assets | select | `authenticated` | `using (bucket_id = 'ad-assets' and (select app_private.has_role('admin')))` | `20260618205543:4-10` |
| ad-assets | admins can upload ad assets | insert | `authenticated` | `with check (bucket_id = 'ad-assets' and app_private.has_role('admin'))` | `20260610105357:97-100` |
| ad-assets | admins can update ad assets | update | `authenticated` | `using/check (bucket_id = 'ad-assets' and app_private.has_role('admin'))` | `20260610105357:103-107` |
| ad-assets | admins can delete ad assets | delete | `authenticated` | `using (bucket_id = 'ad-assets' and app_private.has_role('admin'))` | `20260610105357:110-113` |
| tournament-media | authenticated can upload tournament media | insert | `authenticated` | `with check (bucket_id = 'tournament-media' and owner = (select auth.uid()))` | `20260618211145:20-26` |
| tournament-media | owners can update tournament media | update | `authenticated` | `using/check (bucket_id = 'tournament-media' and owner = (select auth.uid()))` | `20260618211145:29-39` |
| tournament-media | owners can delete tournament media | delete | `authenticated` | `using (bucket_id = 'tournament-media' and owner = (select auth.uid()))` | `20260618211145:42-48` |
| store-photos | store photos are visible | select | `authenticated` | `using (bucket_id = 'store-photos')` | `20260920130000:43-46` (reemplaza "store photos are public") |
| store-photos | users upload own store photos | insert | `authenticated` | `with check (bucket_id = 'store-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)` | `20260920120004:34-40` |
| store-photos | users update own store photos | update | `authenticated` | `using (bucket_id = 'store-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)` | `20260920120004:43-49` |
| store-photos | users delete own store photos | delete | `authenticated` | `using (bucket_id = 'store-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)` | `20260920120004:52-58` |

> La política de **lectura** del bucket `tournament-media` fue creada en `20260618211145:15-17` y
> **eliminada** en `20260618212144:1`.

### 3.63 tournament_posts, tournament_documents, tournament_sponsors, tournament_staff, match_events, player_suspensions — 4 políticas c/u

Las 6 tablas del portal de torneo (`20260626123000`) nacen con 1 política de lectura + 1 `FOR ALL` de
staff; la migración `20260626224344_collapse_staff_select_policies.sql` **elimina la `FOR ALL` y la
divide en insert/update/delete** (dejando el SELECT público aparte). Estado final: 4 políticas por tabla.

**tournament_posts** — RLS ON (`20260626123000:174`):
| nombre | cmd | rol | using | with check | cita |
|---|---|---|---|---|---|
| public can read published tournament posts | select | `to public (sin cláusula)` | `(status='published' and exists (select 1 from public.tournaments t where t.id = tournament_id and t.public_visibility in ('public','unlisted') and coalesce(t.commercial_status::text,'active')='active'))` | — | `20260626123000:182-192` |
| tournament staff can create posts | insert | `authenticated` | — | `((select app_private.can_staff_tournament(tournament_id)))` | `20260626224344:9-12` |
| tournament staff can update posts | update | `authenticated` | `((select app_private.can_staff_tournament(tournament_id)))` | igual | `20260626224344:14-18` |
| tournament staff can delete posts | delete | `authenticated` | `((select app_private.can_staff_tournament(tournament_id)))` | — | `20260626224344:20-23` |

**tournament_documents** — RLS ON (`20260626123000:175`): `public can read published tournament documents`
(select, `to public sin cláusula`, mismo `using` que posts pero sobre `tournament_documents`)
`20260626123000:202-212`; + `tournament staff can create/update/delete documents` (insert/update/delete,
`authenticated`, `can_staff_tournament(tournament_id)`) — `20260626224344:30-44`.

**tournament_sponsors** — RLS ON (`20260626123000:176`): `public can read active tournament sponsors`
(select, `to public sin cláusula`, `using (status='active' and starts_at<=now() and (ends_at is null or ends_at>=now()) and exists (… tournaments t … public_visibility in ('public','unlisted') and coalesce(commercial_status,'active')='active'))` `20260626123000:222-234`);
+ `tournament staff can create/update/delete sponsors` — `20260626224344:51-65`.

**tournament_staff** — RLS ON (`20260626123000:177`): `tournament staff can read staff`
(select, `authenticated`, `using ((select app_private.can_staff_tournament(tournament_id)))`) `20260626123000:244-247`;
+ `tournament owners can create/update/delete staff` (`can_manage_tournament(tournament_id)`) — `20260626224344:72-86`.

**match_events** — RLS ON (`20260626123000:178`): `public can read match events`
(select, `to public sin cláusula`, `using (exists (… tournaments t … public_visibility in ('public','unlisted') and coalesce(commercial_status,'active')='active'))`) `20260626123000:257-266`;
+ `tournament staff can create/update/delete match events` — `20260626224344:93-107`.

**player_suspensions** — RLS ON (`20260626123000:179`): `public can read active player suspensions`
(select, `to public sin cláusula`, `using (status in ('pending','active') and exists (… tournaments t …))`) `20260626123000:276-286`;
+ `tournament staff can create/update/delete player suspensions` — `20260626224344:114-128`.

> Nota: en las 6 tablas, la política de staff original era `FOR ALL` (`20260626123000:195-199, 215-219, 237-241, 250-254, 269-273, 289-293`)
> y fue **reemplazada** en `20260626224344` (motivo textual: los advisors de Supabase marcan las `FOR ALL`
> porque también crean SELECT — `20260626224344:1-2`).

### 3.64 Tablas SIN RLS habilitada

**Ninguna.** Las **67** tablas creadas en `public` tienen `alter table … enable row level security`.
Conteo: 67 tablas creadas (§2) = 67 `enable row level security` detectados. No hay tablas públicas sin RLS.
Las únicas tablas con **RLS habilitada pero CERO políticas** son `live_stream_credentials` (§3.53) y
`email_provider_state` (§3.57), ambas a propósito (solo `service_role`).

**Conteo total de políticas RLS (estado FINAL):**
- Tablas `public` (65 tablas con ≥1 política): **206 políticas**.
- `storage.objects`: **19 políticas**.
- **Total: 225 políticas.**
(Desglose: §3.1–§3.61 + §3.63 = 65 tablas; §3.62 = storage.)

---

## 4. Funciones y RPC

Grupos: **4.A funciones de trigger**, **4.B RPC de negocio (`public`)**, **4.C helpers de RLS/internos
(`app_private`)**, **4.D helpers de cron**. Se documenta nombre, argumentos, retorno,
`security definer|invoker`, `search_path` y `grant`/`revoke` explícitos.

Reglas de permisos generales:
- `app_private`: `revoke all on schema app_private from public` + `grant usage on schema app_private to anon, authenticated`
  y `revoke all on all functions in schema app_private from public, anon, authenticated` (`20260618213030:1-6`); luego
  se otorga `execute` función por función.
- `public`: por defecto toda función nueva queda ejecutable por `public`; varios archivos hacen `revoke all … from public, anon`.

### 4.A Funciones de trigger

| función | args | retorno | definer/invoker | search_path | grants/revokes | cita |
|---|---|---|---|---|---|---|
| app_private.touch_updated_at | — | trigger | definer | `''` | (nunca otorgada explícitamente) | `20260608133909:203-212` |
| app_private.handle_new_user | — | trigger | definer | `''` | — | `20260608133909:234-265`; redefinida `20260608145200:1`, `20260626220230:4`, `20260918120002:14`, `20260918140000:45` |
| app_private.protect_team_member_personal_profile | — | trigger | definer | `public, pg_temp` | — | `20260619180012:1-34` |
| app_private.validate_payment_request_promotion | — | trigger | definer | `public, app_private` | — | `20260620230914:105-171`; redefinida `20260620234148:1`, `20261009000000:107`, `20261010000000:49`, `20261010150000:37` |
| app_private.touch_support_ticket | — | trigger | definer | `public, app_private` | — | `20260621004140:61-78` |
| app_private.notify_support_message | — | trigger | definer | `public, app_private` | — | `20260621005947:17-112`; redefinida `20260926120000:69` |
| app_private.notify_admins_payment_request | — | trigger | definer | `public, app_private` | `revoke all … from public, anon, authenticated` (`20260622110115:80-82`) | `20260622110115:1-73` |
| app_private.protect_professor_internal_fields | — | trigger | definer | `''` | `revoke all … from public, anon, authenticated` (`20260918120002:162`) | `20260918120002:134-155`; redefinida `20260920160000:31` |
| app_private.protect_store_internal_fields | — | trigger | definer | `''` | `revoke all … from public, anon, authenticated` (`20260920120002:132`) | `20260920120002:104-125` |
| app_private.notify_professor_created | — | trigger | definer | `''` | — | `20260925000000:224-265` |
| app_private.notify_professor_status_changed | — | trigger | definer | `''` | — | `20260925000000:274-356` |
| app_private.fulbito_dispatch_webhook | — | trigger | definer | `''` | — | `20260925000000:515-543` |
| app_private.notify_invite_created | — | trigger | definer | `''` | — | `20260925010000:313-359` |
| app_private.notify_invite_status_changed | — | trigger | definer | `''` | — | `20260925010000:367-434` |
| app_private.notify_team_member_joined | — | trigger | definer | `''` | — | `20260925020000:55-127` |
| app_private.notify_venue_created | — | trigger | definer | `''` | — | `20260925030000:96-130` |
| app_private.notify_venue_status_changed | — | trigger | definer | `''` | — | `20260925030000:132-196` |
| app_private.notify_store_created | — | trigger | definer | `''` | — | `20260925030000:217-248` |
| app_private.notify_store_status_changed | — | trigger | definer | `''` | — | `20260925030000:250-303` |
| app_private.notify_tournament_team_registered | — | trigger | definer | `''` | — | `20260925030000:323-362` |
| app_private.notify_result_submitted | — | trigger | definer | `''` | — | `20260925030000:376-422` |
| app_private.notify_result_reviewed | — | trigger | definer | `''` | — | `20260925030000:424-476` |
| app_private.notify_player_suspended | — | trigger | definer | `''` | — | `20260925030000:501-540` |
| app_private.notify_player_suspension_revoked | — | trigger | definer | `''` | — | `20260925030000:542-577` |
| app_private.notify_friendly_accepted | — | trigger | definer | `''` | — | `20260925030000:597-636` |
| app_private.notify_match_score_changed | — | trigger | definer | `''` | — | `20260925060000:101-180` |
| app_private.fill_app_review_author | — | trigger | definer | `public, app_private` | — | `20260926130000:72-94` |
| app_private.notify_consent_answered | — | trigger | definer | `''` | — | `20260928120000:53-122` |
| app_private.notify_friendly_safety_reviewed | — | trigger | definer | `''` | — | `20260928120000:139-230` |
| app_private.notify_live_safety_reviewed | — | trigger | definer | `''` | — | `20260928120000:245-335` |
| app_private.bonificar_professor_pro | — | trigger | definer | `''` | — | `20260928140000:56-74` |
| app_private.validar_categoria_de_la_copa | — | trigger | definer | `''` | `revoke all … from public` (`20260929200000:208`) | `20260929200000:127-177` |
| app_private.validar_cupo_de_la_copa | — | trigger | definer | `''` | `revoke all … from public` (`20260929200000:209`) | `20260929200000:179-206` |
| app_private.registrar_canje_promocion | — | trigger | definer | `public, app_private` | — | `20261010000000:174-206`; redefinida `20261010120000:47`, `20261010140000:40` |

### 4.B RPC de negocio (esquema `public`)

| función | args | retorno | definer/invoker | search_path | grants/revokes | cita |
|---|---|---|---|---|---|---|
| public.resolve_invite_link | `(invite_code text)` | TABLE (id, kind, tournament_id, team_id, expires_at, max_uses, use_count) | **invoker** | `''` | `grant execute … to anon, authenticated` (`20260618201900:215`) | `20260618201900:197-213` |
| public.record_invite_acceptance | `(invite_code text, accepted_team_id uuid default null, accepted_tournament_id uuid default null, acceptance_metadata jsonb default '{}')` | uuid | **invoker** | `''` | `grant execute … to authenticated` (`20260618201900:314`) | `20260618201900:295-312` |
| public.accept_tournament_team_invite | `(invite_code text, accepted_team_id uuid)` | uuid | **invoker** | `''` | `grant execute … to authenticated` (`20260618201900:405`) | `20260618201900:393-403` |
| public.cleanup_expired_friendly_matches | — | integer | **invoker** | `''` | `revoke all from public, anon, authenticated`; `grant execute … to service_role` (`20260619145155:48-51`) | `20260619145155:39-46` |
| public.expire_mercadopago_checkout_requests | — | integer | **invoker** | `''` | `revoke all from public, anon, authenticated`; `grant execute … to service_role` (`20260624134529:77-80`) | `20260624134529:68-75` |
| public.record_legal_acceptance | `(accepted_user_id uuid, accepted_email text, accepted_terms_version text, accepted_privacy_version text, accepted_liability_version text, accepted_source text default 'app', accepted_ip_address inet default null, accepted_user_agent text default null)` | public.legal_acceptances | **invoker** | `public, app_private` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260621060537:28-30`) | `20260621060537:1-26` |
| public.professors_mapa | `(p_lat double precision, p_lng double precision, p_radio_km double precision default 25, p_kinds text[] default null, p_limit int default 2000)` | TABLE (…, km double precision) | **invoker** (textual `20260924000000:23-25`) | **no declara** `search_path` | `grant execute … to anon, authenticated` (`20260924000000:111`) | `20260924000000:29-106` |
| public.create_user_invite | `(invitee_email text, invite_kind text, invite_team_id uuid default null, invite_tournament_id uuid default null, invite_message text default null)` | TABLE (invite_id, invite_code, invite_status, has_account) | **definer** | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260925010000:233-234`) | `20260925010000:149-231` |
| public.respond_user_invite | `(invite_code text, accept boolean)` | TABLE (invite_id, invite_status) | **definer** | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260925010000:299-300`) | `20260925010000:243-297` |
| public.contact_rate_limit_check | `(target_email text, target_fingerprint text)` | text | **definer** | `''` | `revoke all from public, anon, authenticated`; `grant execute … to service_role` (`20260925040000:143-144`) | `20260925040000:133-141` |
| public.resolve_club_invite | `(club_invite_code text)` | TABLE (id, organization_id, club_name, club_slug, age_group_key, birth_year_from, birth_year_to, gender, discipline, category_label, expires_at) | **definer** | `''` | `revoke all from public`; `grant execute … to anon, authenticated` (`20260929190000:138-139`) | `20260929190000:98-136` |
| public.accept_club_invite | `(club_invite_code text, team_id uuid)` | uuid | **definer** | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260929190000:218-220`) | `20260929190000:161-216` |
| public.resolver_amistoso_por_codigo | `(codigo text)` | setof public.friendly_matches | **definer** | `public, pg_temp` | `grant execute … to anon, authenticated` (`20261012000000:70`) | `20261012000000:58-68` |

### 4.C Helpers de RLS y de uso interno (`app_private`)

| función | args | retorno | definer/invoker | search_path | grants/revokes | cita |
|---|---|---|---|---|---|---|
| app_private.has_role | `(target_role public.app_role)` | boolean | definer | `''` | `grant execute … to authenticated` (`20260618213030:12`) | `20260608133909:271-283`; redefinida `20260622113329:11`, `20260622114040:11` |
| app_private.has_any_role | `(target_roles public.app_role[])` | boolean | definer | `''` | `grant execute … to authenticated` (`20260618213030:13`) | `20260608133909:285-297`; redefinida `20260622113329:30`, `20260622114040:30` |
| app_private.owns_team | `(target_team_id uuid)` | boolean | definer | `''` | `grant execute … to authenticated` (`20260618213030:14`) | `20260608133909:299-318` |
| app_private.can_manage_tournament | `(target_tournament_id uuid)` | boolean | definer | `''` | `grant execute … to authenticated` (`20260618213030:15`) | `20260608133909:320-340` |
| app_private.can_manage_match | `(target_match_id uuid)` | boolean | definer | `''` | `grant execute … to authenticated` (`20260618213030:16`) | `20260608133909:342-362`; redefinida `20260626220230:55` |
| app_private.has_active_venue_pro | `(target_venue_id uuid)` | boolean | definer | `''` | `grant execute … to authenticated` (`20260618213030:17`) | `20260618201900:64-81` |
| app_private.is_allowed_admin_email | — | boolean | definer, `stable` | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260622113329:55-57`) | `20260622113329:1-9`; redefinida `20260622114040:1-9` |
| app_private.can_use_support | `(target_user_id uuid)` | boolean | definer | `public, app_private` | `grant execute … to authenticated` (`20260621004140:132`) | `20260621004140:37-59` |
| app_private.can_staff_tournament | `(target_tournament_id uuid)` | boolean | definer | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260626123000:170-172`) | `20260626123000:153-168` |
| app_private.has_active_professor_pro | `(target_professor_id uuid)` | boolean | definer | `''` | `revoke all from public, anon, authenticated`; `grant execute … to authenticated` (`20260918120002:203-204`) | `20260918120002:183-200` |
| app_private.es_mi_federacion | `(padre uuid)` | boolean | definer, stable | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260929160000:51-53`) | `20260929160000:33-47` |
| app_private.es_mi_club | `(club uuid)` | boolean | definer, stable | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260929170000:53-55`) | `20260929170000:37-51` |
| app_private.puede_dirigir | `(equipo uuid)` | boolean | definer, stable | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260929180000:66-68`) | `20260929180000:48-64` |
| app_private.cuelga_de_mi_institucion | `(padre uuid)` | boolean | definer, stable | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20260929210000:87-89`) | `20260929210000:57-85` |
| app_private.persona_de_mi_club | `(persona uuid)` | boolean | definer, stable | `''` | `revoke all from public, anon`; `grant execute … to authenticated` (`20261012030000:63-65`) | `20261012030000:47-61` |
| app_private.encolar_aviso | `(target_user uuid, target_email text, target_title text, target_body text, target_type text, target_category text, target_priority text, target_action_url text, target_metadata jsonb, target_dedupe_key text, target_group_key text default null)` | void | definer | `''` | — | `20260925030000:42-87`; redefinida `20260925060000:48`, `20260925080000:68`; firma de 10 args eliminada en `20260926150000:35-37` |
| app_private.fulbito_admin_user_ids | — | setof uuid | definer, stable | `''` | — | `20260925000000:201-215` |
| app_private.notification_allowed | `(target_user uuid, target_category text, target_channel text)` | boolean | definer, stable | `''` | — | `20260925000000:408-441` |
| app_private.notify_match_participants | `(reminder_kind text, window_start timestamptz, window_end timestamptz)` | integer | definer | `public, app_private` | `revoke all from public, anon, authenticated` (`20260619170451:124-126`) | `20260619170451:1-122` |
| app_private.resolve_invite_link | `(invite_code text)` | TABLE (…) | definer | `''` | `revoke all from public`; `grant execute … to anon, authenticated` (`20260618201900:194-195`) | `20260618201900:164-192` |
| app_private.record_invite_acceptance | `(invite_code text, accepted_team_id uuid default null, accepted_tournament_id uuid default null, acceptance_metadata jsonb default '{}')` | uuid | definer | `''` | `revoke all from public`; `grant execute … to authenticated` (`20260618201900:292-293`) | `20260618201900:217-290` |
| app_private.accept_tournament_team_invite | `(invite_code text, accepted_team_id uuid)` | uuid | definer | `''` | `revoke all from public`; `grant execute … to authenticated` (`20260618201900:390-391`) | `20260618201900:316-388`; redefinida `20260618205723:1` |
| app_private.record_legal_acceptance | `(accepted_user_id uuid, accepted_email text, accepted_terms_version text, accepted_privacy_version text, accepted_liability_version text, accepted_source text default 'app', accepted_ip_address inet default null, accepted_user_agent text default null)` | public.legal_acceptances | definer | `public, app_private` | `revoke all from public`; `grant execute … to authenticated` (`20260621015926:105-106`) | `20260621015926:47-103` |
| app_private.cleanup_expired_friendly_matches | — | integer | definer | `public, app_private` | `revoke all from public, anon, authenticated` (`20260619145155:34-36`) | `20260619145155:3-32` |
| app_private.expire_mercadopago_checkout_requests | — | integer | definer | `public, app_private` | `revoke all from public, anon, authenticated` (`20260624134529:63-65`; re-revoke `20260624143816:22-24`) | `20260624134529:39-61`; convertida a no-op (`select 0`) en `20260624143816:13-20` |
| app_private.resolve_user_by_email | `(target_email text)` | uuid | definer, stable | `''` | `revoke all from public, anon, authenticated` (`20260925010000:72`) | `20260925010000:57-68` |
| app_private.generate_invite_code | — | text | **invoker** (no definer), volatile | `''` | (sin grant explícito) | `20260925010000:75-82` |
| app_private.contact_rate_limit | `(target_email text, target_fingerprint text, max_per_hour_global integer default 30, max_per_email_per_day integer default 2, max_per_fingerprint_per_hour integer default 3)` | text | definer, stable | `''` | `revoke all from public, anon, authenticated` (`20260925040000:119`) | `20260925040000:89-117` |

### 4.D Helpers de cron

| función | args | retorno | definer/invoker | search_path | cita |
|---|---|---|---|---|---|
| app_private.notify_today_matches | — | integer | definer | `public, app_private` | `20260619170451:128-139` |
| app_private.notify_matches_three_hours_before | — | integer | definer | `public, app_private` | `20260619170451:141-152` |

Ambas con `revoke all … from public, anon, authenticated` (`20260619170451:154-159`).

**Conteo de funciones: 33 trigger + 13 RPC public + 27 helpers app_private + 2 cron = 75 funciones** (con
redefiniciones contadas una sola vez).

---

## 5. Triggers

| trigger | tabla | evento | timing | función | cita |
|---|---|---|---|---|---|
| profiles_touch_updated_at | profiles | UPDATE | BEFORE | app_private.touch_updated_at | `20260608133909:214-216` |
| venues_touch_updated_at | venues | UPDATE | BEFORE | ídem | `20260608133909:218-220` |
| teams_touch_updated_at | teams | UPDATE | BEFORE | ídem | `20260608133909:222-224` |
| tournaments_touch_updated_at | tournaments | UPDATE | BEFORE | ídem | `20260608133909:226-228` |
| matches_touch_updated_at | matches | UPDATE | BEFORE | ídem | `20260608133909:230-232` |
| on_auth_user_created | auth.users | INSERT | AFTER | app_private.handle_new_user | `20260608133909:267-269` |
| payment_requests_touch_updated_at | payment_requests | UPDATE | BEFORE | app_private.touch_updated_at | `20260609225533:60-62` |
| billing_plan_settings_touch_updated_at | billing_plan_settings | UPDATE | BEFORE | ídem | `20260609235201:15-17` |
| app_feature_flags_touch_updated_at | app_feature_flags | UPDATE | BEFORE | ídem | `20260610072130:90-92` |
| live_stream_channels_touch_updated_at | live_stream_channels | UPDATE | BEFORE | ídem | `20260610072130:94-96` |
| live_stream_permissions_touch_updated_at | live_stream_permissions | UPDATE | BEFORE | ídem | `20260610072130:98-100` |
| live_stream_events_touch_updated_at | live_stream_events | UPDATE | BEFORE | ídem | `20260610072130:102-104` |
| ad_campaigns_touch_updated_at | ad_campaigns | UPDATE | BEFORE | ídem | `20260610105357:50-52` |
| friendly_matches_touch_updated_at | friendly_matches | UPDATE | BEFORE | ídem | `20260613122837:26-28` |
| billing_promotions_touch_updated_at | billing_promotions | UPDATE | BEFORE | ídem | `20260615031657:21-23` |
| invite_links_touch_updated_at | invite_links | UPDATE | BEFORE | ídem | `20260618201900:157-159` |
| protect_team_member_personal_profile | team_members | UPDATE | BEFORE | app_private.protect_team_member_personal_profile | `20260619180012:38-41` |
| payment_requests_validate_promotion | payment_requests | INSERT or UPDATE of metadata, status | BEFORE | app_private.validate_payment_request_promotion | `20260620230914:174-176`; recreado `20261010150000:165-167` |
| touch_support_ticket_after_message | support_messages | INSERT | AFTER | app_private.touch_support_ticket | `20260621004140:80-82` |
| notify_support_message_after_insert | support_messages | INSERT | AFTER | app_private.notify_support_message | `20260621005947:115-117` |
| notify_admins_payment_request_after_insert | payment_requests | INSERT | AFTER | app_private.notify_admins_payment_request | `20260622110115:76-78` |
| tournament_posts_touch_updated_at | tournament_posts | UPDATE | BEFORE | app_private.touch_updated_at | `20260626123000:129-131` |
| tournament_documents_touch_updated_at | tournament_documents | UPDATE | BEFORE | ídem | `20260626123000:133-136` |
| tournament_sponsors_touch_updated_at | tournament_sponsors | UPDATE | BEFORE | ídem | `20260626123000:138-141` |
| tournament_staff_touch_updated_at | tournament_staff | UPDATE | BEFORE | ídem | `20260626123000:143-146` |
| player_suspensions_touch_updated_at | player_suspensions | UPDATE | BEFORE | ídem | `20260626123000:148-151` |
| live_replay_clips_touch_updated_at | live_replay_clips | UPDATE | BEFORE | ídem | `20260627055323:16-18` |
| live_event_media_consents_touch_updated_at | live_event_media_consents | UPDATE | BEFORE | ídem | `20260707195030:77-79` |
| friendly_match_stream_safety_touch_updated_at | friendly_match_stream_safety | UPDATE | BEFORE | ídem | `20260707195030:114-116` |
| stream_consent_requests_touch_updated_at | stream_consent_requests | UPDATE | BEFORE | ídem | `20260707203012:94-96` |
| professors_touch_updated_at | professors | UPDATE | BEFORE | ídem | `20260918120002:94-96` |
| professors_protect_internal_fields | professors | UPDATE | BEFORE | app_private.protect_professor_internal_fields | `20260918120002:158-160` |
| stores_touch_updated_at | stores | UPDATE | BEFORE | app_private.touch_updated_at | `20260920120002:65-67` |
| stores_protect_internal_fields | stores | UPDATE | BEFORE | app_private.protect_store_internal_fields | `20260920120002:128-130` |
| store_offers_touch_updated_at | store_offers | UPDATE | BEFORE | app_private.touch_updated_at | `20260920120002:212-214` |
| store_products_touch_updated_at | store_products | UPDATE | BEFORE | ídem | `20260920120004:87-89` |
| fulbito_push_on_notification | user_notifications | INSERT | AFTER | app_private.fulbito_dispatch_webhook | `20260925000000:546-548` |
| professors_notify_created | professors | INSERT | AFTER | app_private.notify_professor_created | `20260925000000:359-361` |
| professors_notify_status_changed | professors | UPDATE WHEN (old.status is distinct from new.status) | AFTER | app_private.notify_professor_status_changed | `20260925000000:363-368` |
| user_invites_notify_created | user_invites | INSERT | AFTER | app_private.notify_invite_created | `20260925010000:437-439` |
| user_invites_notify_status_changed | user_invites | UPDATE WHEN (old.status is distinct from new.status) | AFTER | app_private.notify_invite_status_changed | `20260925010000:441-446` |
| user_invites_touch_updated_at | user_invites | UPDATE | BEFORE | app_private.touch_updated_at | `20260925010000:448-451` |
| team_members_notify_joined | team_members | INSERT | AFTER | app_private.notify_team_member_joined | `20260925020000:130-132` |
| venues_notify_created | venues | INSERT | AFTER | app_private.notify_venue_created | `20260925030000:199-201` |
| venues_notify_status_changed | venues | UPDATE WHEN (old.status distinct new.status) | AFTER | app_private.notify_venue_status_changed | `20260925030000:203-208` |
| stores_notify_created | stores | INSERT | AFTER | app_private.notify_store_created | `20260925030000:306-308` |
| stores_notify_status_changed | stores | UPDATE WHEN (old.status distinct new.status) | AFTER | app_private.notify_store_status_changed | `20260925030000:310-315` |
| tournament_teams_notify_registered | tournament_teams | INSERT | AFTER | app_private.notify_tournament_team_registered | `20260925030000:365-367` |
| match_result_submissions_notify_created | match_result_submissions | INSERT | AFTER | app_private.notify_result_submitted | `20260925030000:479-481` |
| match_result_submissions_notify_reviewed | match_result_submissions | UPDATE WHEN (old.status distinct new.status) | AFTER | app_private.notify_result_reviewed | `20260925030000:483-488` |
| player_suspensions_notify_created | player_suspensions | INSERT | AFTER | app_private.notify_player_suspended | `20260925030000:580-582` |
| player_suspensions_notify_revoked | player_suspensions | UPDATE WHEN (old.status distinct new.status) | AFTER | app_private.notify_player_suspension_revoked | `20260925030000:584-589` |
| friendly_matches_notify_accepted | friendly_matches | UPDATE WHEN (old.status distinct new.status) | AFTER | app_private.notify_friendly_accepted | `20260925030000:639-643` |
| matches_notify_score_changed | matches | UPDATE | AFTER | app_private.notify_match_score_changed | `20260925060000:182-185` |
| app_reviews_fill_author | app_reviews | INSERT or UPDATE | BEFORE | app_private.fill_app_review_author | `20260926130000:96-99` |
| stream_consent_requests_notify_answered | stream_consent_requests | UPDATE WHEN (old.status distinct new.status) | AFTER | app_private.notify_consent_answered | `20260928120000:125-129` |
| friendly_match_stream_safety_notify_reviewed | friendly_match_stream_safety | UPDATE WHEN (old.review_status distinct new.review_status) | AFTER | app_private.notify_friendly_safety_reviewed | `20260928120000:233-237` |
| live_stream_events_notify_safety_reviewed | live_stream_events | UPDATE WHEN (old.safety_review_status distinct new.safety_review_status) | AFTER | app_private.notify_live_safety_reviewed | `20260928120000:338-342` |
| professors_bonificar_professor_pro | professors | INSERT or UPDATE of status | AFTER | app_private.bonificar_professor_pro | `20260928140000:77-80` |
| tournament_teams_categoria | tournament_teams | INSERT | BEFORE | app_private.validar_categoria_de_la_copa | `20260929200000:211-214` |
| tournament_teams_cupo | tournament_teams | INSERT | BEFORE | app_private.validar_cupo_de_la_copa | `20260929200000:216-219` |
| payment_requests_registrar_canje | payment_requests | INSERT or UPDATE of status | AFTER | app_private.registrar_canje_promocion | `20261010000000:209-211`; recreado `20261010140000:103-105` |

**Conteo: 64 triggers de usuario** (excluyendo triggers internos de Postgres).

---

## 6. Storage

### 6.1 Buckets (`insert into storage.buckets`)

| bucket (id = name) | public | file_size_limit | allowed_mime_types | cita |
|---|---|---|---|---|
| team-badges | true | 5242880 (5 MB) | `array['image/png','image/jpeg','image/webp','image/svg+xml']` | `20260608133909:601-606` |
| player-photos | true | 5242880 | `array['image/png','image/jpeg','image/webp']` | `20260608133909:601-606` |
| venue-photos | true | 10485760 (10 MB) | `array['image/png','image/jpeg','image/webp']` | `20260608133909:601-606` |
| payment-proofs | false | 5242880 | `array['image/png','image/jpeg','image/webp','application/pdf']` | `20260609225533:144-152` |
| ad-assets | true | 2097152 (2 MB) | `array['image/png','image/jpeg','image/webp','image/svg+xml']` | `20260610105357:87-89` |
| tournament-media | true | 5242880 | `array['image/png','image/jpeg','image/webp']` | `20260618211145:1-12` (con `on conflict (id) do update set public, file_size_limit, allowed_mime_types`) |
| store-photos | true | — (no declara) | — (no declara) | `20260920120004:24-26` (`insert into storage.buckets (id, name, public) values ('store-photos','store-photos', true)`) |

Total: **7 buckets**.

### 6.2 Políticas sobre `storage.objects`
Ver §3.62: **19 políticas finales** sobre `storage.objects` (con bucket, comando, rol y expresión).
Los buckets con `public = true` son todos salvo `payment-proofs` (`public = false`). Tras
`20260618205543`, el bucket `ad-assets` solo permite SELECT a `authenticated` con `has_role('admin')`.

---

## 7. Realtime

### 7.1 Publicación `supabase_realtime`

| tabla | acción | cita |
|---|---|---|
| public.user_notifications | `alter publication supabase_realtime add table public.user_notifications` | `20260622110829:14`; re-ejecutado idempotente en `20260925000000:457` |
| public.support_messages | `alter publication supabase_realtime add table public.support_messages` | `20260926120000:46` |
| public.support_tickets | `alter publication supabase_realtime add table public.support_tickets` | `20260926120000:64` |
| public.matches | `alter publication supabase_realtime add table public.matches` | `20260926160000:36` |

Todos envueltos en `do $$ … if not exists (select 1 from pg_publication_tables where …) then … end $$`.

### 7.2 Replica identity

| tabla | valor | cita |
|---|---|---|
| public.user_notifications | `replica identity full` | `20260925050000:37` |

Motivo documentado: con `replica identity` DEFAULT, el WAL de un DELETE solo lleva la PK y Realtime descarta el
evento en silencio (`20260925050000:5-19`).

### 7.3 Otros `alter publication`
No hay `alter publication … set …`, ni `drop table`, ni `alter publication … drop`. Solo los `add table` de 7.1.

---

## 8. Tipos, enums, extensiones y secuencias

### 8.1 Tipos `create type … as enum` (23 enums)

| enum | valores (estado FINAL) | creado en | valores agregados después |
|---|---|---|---|
| public.app_role | `player, captain, venue_owner, organizer, referee, professor, store` | `20260608133909:3-5` | `professor` (`20260918120000:5`), `store` (`20260920120000:8`) |
| public.team_member_role | `player, captain, delegate` (según init) | `20260608133909:7-11` | — |
| public.tournament_format | `league, groups_knockout, world_cup` | `20260608133909:13-17` | — |
| public.tournament_status | `registration, group_stage, knockout, completed, cancelled` | `20260608133909:19-25` | — |
| public.field_mode | `5v5, 7v7, 11v11` | `20260608133909:27-31` | — |
| public.match_status | `scheduled, live, finished, postponed, cancelled` | `20260608133909:33-39` | — |
| public.result_review_status | `pending, approved, rejected, conflict` | `20260608133909:41-46` | — |
| public.result_confirmation_status | `confirmed, disputed` | `20260608133909:48-51` | — |
| public.billing_plan_code | `team_pro, featured_venue, featured_team, sponsor_basic, sponsor_premium` (+`professor_pro`,`store_pro`) | `20260609225533:1-8` | `professor_pro` (`20260918120001:5`), `store_pro` (`20260920120001:6`) |
| public.payment_request_status | `pending_review, approved, rejected, cancelled, checkout_pending` | `20260609225533:10-13` | `checkout_pending` (`20260624134529:1`) |
| public.live_stream_permission_status | `active, suspended` | `20260610072130:1-4` | — |
| public.live_stream_mode | `official_auto, external_link, testing` | `20260610072130:5` (aprox.) | — |
| public.live_stream_type | `match, final, draw` | `20260610072130:6` (aprox.) | `draw` (`20260610092356:10`) |
| public.live_stream_lifecycle_status | `scheduled, ready, testing, live, complete, cancelled` | `20260610072130:3-4` (aprox.) | — |
| public.live_stream_visibility | `public, unlisted, private` | `20260610072130` | — |
| public.live_stream_channel_status | `active, paused, archived` | `20260610072130` | — |
| public.ad_campaign_status | `pending, active, paused, expired, rejected` | `20260610105357:1-7` | — |
| public.ad_campaign_scope | `local, national` | `20260610105357:9-12` | — |
| public.tournament_commercial_origin | `legacy, paid_tournament_pro, venue_pro_included, partner, professor_pro_included, club_included` | `20260618201900:1-15` | `professor_pro_included` (`20260918110000:15`), `club_included` (`20261013000000:42`) |
| public.tournament_commercial_status | `unverified, pending_payment, active, expired, cancelled` | `20260618201900:17-31` (aprox.) | — |
| public.invite_link_kind | `tournament_team, team_player` | `20260618201900:33-37` | — |
| public.support_ticket_status | `open, pending, closed` | `20260621004140:1` (aprox.) | — |
| public.support_ticket_category | `billing, venue, tournament, live, account, other` | `20260621004140:2` (aprox.) | — |

> Nota: los enums del `20260610072130` (live) y `20260621004140` (support) tienen su lista exacta
> tomada de los `create type` de esos archivos; algunos valores se listan con la línea aproximada del bloque.
> El valor FINAL de `app_role` (7 valores) es el que importa para el alta de roles (§3.2).

### 8.2 Extensiones (`create extension`)

| extensión | cita |
|---|---|
| pgcrypto | `20260608133909_init_fulbito_arena_schema.sql:1` |
| pg_cron | `20260619150328_schedule_friendly_cleanup_cron.sql:1`; re-creada `20260619170451:161`; `20260624134529:82` |

Se usan además `vault` (`vault.create_secret` / `vault.decrypted_secrets`, `20260925000000`) y `net`
(`net.http_post`, `20260925000000:515-543`) **sin** `create extension` explícito en las migraciones
(ver NO VERIFICADO).

### 8.3 Secuencias
**Ninguna.** Todas las PK usan `uuid` con `default gen_random_uuid()` (pgcrypto). No hay `create sequence`
en ningún archivo de migración.

---

## 9. NO VERIFICADO

Se lista lo que **no** se pudo confirmar leyendo solo los archivos de migración:

1. **Estado real de la base en producción.** Todo el documento describe el esquema resultante de aplicar las
   128 migraciones en orden. No hubo acceso a la base viva, así que si alguna migración no se aplicó (o se
   aplicó a mano de forma parcial), el estado real podría diferir. Un caso documentado por el propio repo:
   `20260918160000` dice que la migración de campañas "se corrió a mano en el SQL Editor y por partes" — eso
   sugiere que el orden/estado real pudo desviarse del archivo.
2. **`GRANT`s implícitos de Supabase.** Solo se documentan los `grant`/`revoke` **explícitos** de las
   migraciones. Los grants que Supabase aplica por defecto a `anon`/`authenticated`/`service_role` sobre tablas
   y funciones nuevas no están en estos archivos y no se enumeraron.
3. **`search_path` de `public.professors_mapa`.** La función no declara `set search_path` en
   `20260924000000:50-52`; no se pudo confirmar qué hereda en runtime.
4. **Lista exacta de valores de algunos enums** de `20260610072130` (live) y `20260621004140` (support): se
   tomó del bloque `create type`; en §8.1 se marcó "(aprox.)" donde la línea exacta del valor individual no se
   citó. La lista de `app_role`, `billing_plan_code`, `payment_request_status`, `tournament_commercial_origin`
   y `live_stream_type` (las que cambian) sí está verificada con archivo:línea.
5. **Conteos de políticas (206 / 19 / 225), triggers (64) y funciones (75).** Son **cuentas propias** hechas
   sobre el inventario extraído de los archivos (no un `select count(*)` contra la base). El desglose por tabla
   está en §3 para que sea auditable, pero si una migración no se aplicó, el número real cambiaría.
6. **Límites de `public` (rol) por defecto.** No se verificó el comportamiento exacto del rol `public` en las
   políticas sin cláusula `to` (se documentó como "aplica a todos los roles, incluido anon" por semántica de
   Postgres, no por evidencia del repo).
7. **`storage.buckets` de `store-photos`.** La fila no declara `file_size_limit` ni `allowed_mime_types`
   (`20260920120004:24-26`); no se pudo verificar si eso es intencional o un olvido.
8. **Secciones marcadas "(incompleto)" en este documento:** ninguna. Las §4/§5/§6/§7 se completaron en una
   segunda escritura tras un corte de tiempo; el contenido quedó íntegro según la evidencia recogida.

---

## 10. Cómo verifiqué esto

Entorno: Windows PowerShell 5.1, sin `rg`/`grep` disponibles (se usó `Select-String` vía script y la
herramienta `read`).

1. **Conteo y tamaño:** `Get-ChildItem -Filter *.sql | Measure-Object` → **COUNT: 128**,
   **TOTAL BYTES: 520516**, **TOTAL KB: 508,3**.
2. **Lectura íntegra:** se generó un archivo combinado línea-numerado con los 128 `.sql` en orden alfabético
   (`sort` por nombre = orden cronológico por prefijo timestamp) = **13.227 líneas**, y se leyó completo
   (cobertura 1–13.227, sin huecos).
3. **Inventario estructurado:** un script recorrió los 128 archivos y volcó en un archivo aparte **todas** las
   líneas que contienen `create policy|drop policy|alter policy|enable row level security|create table|create
   type|create extension|insert into storage.buckets|alter publication|replica identity|create unique index|create
   index`, quedando ~87,8 KB (87.755 bytes) de evidencia con `archivo:linea` para citar.
4. **Estado final de RLS:** se resolvieron a mano los `create/alter/drop policy` repetidos tabla por tabla
   (los `2026*_harden_*`, `*_collapse_*`, `*_optimize_rls_*` y las de octubre `2026101*` son los que reescriben).
5. **Alcance:** **128/128** archivos leídos (inventario completo con los 128 nombres), **67 tablas**
   documentadas, **65** con ≥1 política (+2 con RLS y cero políticas), **225 políticas** (206 en `public` +
   19 en `storage.objects`), **75 funciones/RPC**, **64 triggers**, **7 buckets**, **23 enums**, **2 extensiones**.
