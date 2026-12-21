# Contratos: quién manda y quién consume

Generado por `npm run contratos`. **No editar a mano.**

- Base medida: 2026-12-21 · origen: `catalogo.json`
- Tablas: 73 · columnas: 932 · funciones: 95 · políticas: 238

## Tablas

| Tabla | Cols | Filas | RLS | Políticas | Archivos que la tocan |
|---|---:|---:|---|---:|---|
| `account_entitlements` | 9 | 12 | on/no-force | 3 | `app/admin/canchas/page.tsx`<br>`app/admin/emails/page.tsx`<br>`app/admin/page.tsx`<br>+16 |
| `ad_campaign_events` | 9 | 2628 | on/no-force | 3 | `app/admin/page.tsx`<br>`app/admin/publicidad/page.tsx`<br>`components/sponsor-experience.tsx` |
| `ad_campaigns` | 27 | 2 | on/no-force | 4 | `app/admin/page.tsx`<br>`app/admin/publicidad/page.tsx`<br>`components/admin-payments-panel.tsx`<br>+2 |
| `app_events` | 5 | 0 | on/no-force | 0 | `app/admin/usuarios/page.tsx` |
| `app_feature_flags` | 5 | 1 | on/no-force | 4 | `lib/arena-data.ts`<br>`lib/live.ts` |
| `app_reviews` | 12 | 0 | on/no-force | 5 | `app/admin/page.tsx`<br>`app/opiniones/page.tsx`<br>`components/admin-reviews.tsx`<br>+2 |
| `billing_plan_settings` | 11 | 5 | on/no-force | 3 | `app/admin/page.tsx`<br>`app/admin/precios/page.tsx`<br>`app/api/payments/mercadopago/preference/route.ts`<br>+5 |
| `billing_promotion_redemptions` | 6 | 1 | on/no-force | 1 | **nadie** |
| `billing_promotions` | 21 | 2 | on/no-force | 4 | `app/admin/precios/page.tsx`<br>`app/api/payments/mercadopago/preference/route.ts`<br>`app/api/payments/mercadopago/subscription/route.ts`<br>+3 |
| `club_invites` | 16 | 0 | on/no-force | 2 | `app/api/clubes/invitar-equipo/route.ts`<br>`app/club/page.tsx` |
| `contact_messages` | 10 | 1 | on/no-force | 2 | `app/contacto/actions.ts` |
| `email_campaign_messages` | 11 | 93 | on/no-force | 1 | `app/api/admin/emails/send/route.ts`<br>`components/admin-emails-panel.tsx` |
| `email_campaigns` | 13 | 5 | on/no-force | 1 | `app/admin/emails/page.tsx`<br>`app/api/admin/emails/send/route.ts`<br>`components/admin-emails-panel.tsx` |
| `email_provider_state` | 6 | 1 | on/no-force | 0 | `lib/email-provider-state.ts` |
| `email_templates` | 9 | 4 | on/no-force | 1 | `app/admin/emails/page.tsx` |
| `friendly_match_stream_safety` | 22 | 0 | on/no-force | 3 | `app/admin/page.tsx`<br>`app/api/admin/stream-safety/review/route.ts`<br>`app/api/stream-consents/[token]/route.ts`<br>+2 |
| `friendly_matches` | 18 | 3 | on/no-force | 5 | `app/admin/page.tsx`<br>`app/api/live/events/auto-create/route.ts`<br>`app/api/live/kick/ingest/route.ts`<br>+13 |
| `invite_acceptances` | 7 | 0 | on/no-force | 1 | `app/admin/torneos/page.tsx` |
| `invite_links` | 13 | 6 | on/no-force | 4 | `app/admin/torneos/page.tsx`<br>`app/api/invite-links/route.ts`<br>`lib/invite-preview.ts` |
| `legal_acceptances` | 11 | 21 | on/no-force | 2 | `app/admin/page.tsx`<br>`lib/arena-data.ts` |
| `lineup_slots` | 7 | 0 | on/no-force | 3 | **nadie** |
| `lineups` | 7 | 0 | on/no-force | 3 | **nadie** |
| `live_event_media_consents` | 15 | 0 | on/no-force | 3 | `app/api/stream-consents/[token]/route.ts` |
| `live_replay_clips` | 9 | 0 | on/no-force | 4 | `app/api/live/replay-clips/route.ts`<br>`app/obs/[matchId]/page.tsx`<br>`lib/arena-data.ts` |
| `live_stream_audit_logs` | 6 | 0 | on/no-force | 2 | `app/api/admin/stream-safety/review/route.ts`<br>`app/api/live/events/auto-create/route.ts`<br>`components/admin-payments-panel.tsx` |
| `live_stream_channels` | 10 | 3 | on/no-force | 4 | `app/admin/page.tsx`<br>`lib/arena-data.ts`<br>`lib/friendly-watch-server.ts`<br>+1 |
| `live_stream_credentials` | 5 | 1 | on/no-force | 0 | `lib/kick-live.ts` |
| `live_stream_events` | 49 | 1 | on/no-force | 4 | `app/admin/page.tsx`<br>`app/api/admin/stream-safety/review/route.ts`<br>`app/api/live/events/[id]/ingest/route.ts`<br>+14 |
| `live_stream_permissions` | 13 | 0 | on/no-force | 4 | `app/admin/page.tsx`<br>`app/api/admin/grants/reverse/route.ts`<br>`components/admin-payments-panel.tsx`<br>+3 |
| `match_events` | 10 | 0 | on/no-force | 4 | `app/admin/torneos/page.tsx`<br>`app/t/[slug]/operar/page.tsx`<br>`app/t/[slug]/page.tsx`<br>+2 |
| `match_result_submissions` | 11 | 0 | on/no-force | 3 | `app/admin/page.tsx`<br>`app/api/admin/match-results/review/route.ts`<br>`components/arena-actions.tsx` |
| `matches` | 18 | 0 | on/no-force | 3 | `app/admin/page.tsx`<br>`app/admin/torneos/page.tsx`<br>`app/api/admin/match-results/review/route.ts`<br>+15 |
| `notification_preferences` | 9 | 0 | on/no-force | 1 | `components/notification-preferences.tsx`<br>`lib/notifications/dispatch.ts` |
| `offer_redemptions` | 9 | 0 | on/no-force | 5 | **nadie** |
| `organization_capabilities` | 3 | 16 | on/no-force | 2 | **nadie** |
| `payment_messages` | 5 | 16 | on/no-force | 2 | `app/admin/page.tsx`<br>`app/api/admin/users/block/route.ts`<br>`components/admin-payments-panel.tsx`<br>+4 |
| `payment_requests` | 27 | 50 | on/no-force | 4 | `app/admin/canchas/page.tsx`<br>`app/admin/page.tsx`<br>`app/admin/publicidad/page.tsx`<br>+19 |
| `player_suspensions` | 14 | 0 | on/no-force | 4 | `app/admin/torneos/page.tsx`<br>`app/t/[slug]/operar/page.tsx`<br>`app/t/[slug]/page.tsx`<br>+2 |
| `professors` | 26 | 9 | on/no-force | 9 | `app/admin/profesores/page.tsx`<br>`app/api/admin/grants/reverse/route.ts`<br>`app/api/clubes/afiliacion/route.ts`<br>+15 |
| `profile_emails` | 5 | 24 | on/no-force | 3 | `app/admin/emails/page.tsx` |
| `profile_media_updates` | 5 | 23 | on/no-force | 2 | `components/arena-actions.tsx` |
| `profiles` | 12 | 24 | on/no-force | 2 | `app/admin/canchas/page.tsx`<br>`app/admin/emails/page.tsx`<br>`app/admin/page.tsx`<br>+14 |
| `push_subscriptions` | 10 | 2 | on/no-force | 1 | `app/api/push/subscribe/route.ts`<br>`lib/push-server.ts` |
| `respaldo_entitlements_20261026` | 9 | 6 | off/no-force | 0 | **nadie** |
| `respaldo_tournament_pro_20261026` | 9 | 1 | off/no-force | 0 | **nadie** |
| `result_confirmations` | 7 | 0 | on/no-force | 3 | **nadie** |
| `store_metrics_daily` | 6 | 0 | on/no-force | 2 | **nadie** |
| `store_offers` | 12 | 0 | on/no-force | 5 | **nadie** |
| `store_photos` | 5 | 0 | on/no-force | 2 | **nadie** |
| `store_products` | 11 | 0 | on/no-force | 6 | `app/admin/tiendas/page.tsx`<br>`components/store-actions.ts`<br>`components/store-product-actions.ts`<br>+1 |
| `store_reports` | 8 | 0 | on/no-force | 3 | `app/admin/tiendas/page.tsx`<br>`components/admin-stores-panel.tsx`<br>`components/stores-screen.tsx` |
| `stores` | 26 | 0 | on/no-force | 5 | `app/admin/tiendas/page.tsx`<br>`app/transmitir/[id]/page.tsx`<br>`components/admin-stores-panel.tsx`<br>+4 |
| `stream_consent_requests` | 27 | 0 | on/no-force | 3 | `app/admin/page.tsx`<br>`app/api/admin/stream-safety/review/route.ts`<br>`app/api/stream-consents/[token]/route.ts`<br>+2 |
| `support_messages` | 5 | 3 | on/no-force | 2 | `app/admin/page.tsx`<br>`components/account-modals.tsx`<br>`components/admin-payments-panel.tsx`<br>+1 |
| `support_tickets` | 13 | 2 | on/no-force | 3 | `app/admin/page.tsx`<br>`components/account-modals.tsx`<br>`components/admin-payments-panel.tsx`<br>+1 |
| `team_formation_settings` | 6 | 0 | on/no-force | 3 | `components/arena-experience.tsx`<br>`lib/arena-data.ts` |
| `team_members` | 16 | 3 | on/no-force | 4 | `app/admin/page.tsx`<br>`app/admin/torneos/page.tsx`<br>`app/admin/usuarios/page.tsx`<br>+12 |
| `team_staff` | 7 | 0 | on/no-force | 2 | `app/api/clubes/cuerpo-tecnico/route.ts`<br>`app/club/page.tsx` |
| `teams` | 22 | 3 | on/no-force | 6 | `app/admin/page.tsx`<br>`app/admin/torneos/page.tsx`<br>`app/admin/usuarios/page.tsx`<br>+27 |
| `tournament_documents` | 9 | 0 | on/no-force | 4 | `app/admin/torneos/page.tsx`<br>`app/t/[slug]/page.tsx`<br>`lib/arena-data.ts` |
| `tournament_draws` | 13 | 0 | on/no-force | 2 | `app/admin/torneos/page.tsx`<br>`app/api/tournaments/[tournamentId]/draw/route.ts`<br>`app/api/tournaments/route.ts`<br>+1 |
| `tournament_posts` | 10 | 0 | on/no-force | 4 | `app/admin/torneos/page.tsx`<br>`app/t/[slug]/page.tsx`<br>`lib/arena-data.ts` |
| `tournament_sponsors` | 16 | 0 | on/no-force | 4 | `app/admin/torneos/page.tsx`<br>`app/t/[slug]/page.tsx`<br>`lib/arena-data.ts` |
| `tournament_staff` | 9 | 0 | on/no-force | 4 | `app/admin/torneos/page.tsx`<br>`app/api/admin/match-results/review/route.ts`<br>`app/api/tournaments/[tournamentId]/staff/route.ts`<br>+3 |
| `tournament_teams` | 6 | 0 | on/no-force | 4 | `app/admin/page.tsx`<br>`app/admin/torneos/page.tsx`<br>`app/api/admin/notifications/route.ts`<br>+15 |
| `tournaments` | 42 | 2 | on/no-force | 7 | `app/admin/page.tsx`<br>`app/admin/torneos/page.tsx`<br>`app/api/admin/grants/reverse/route.ts`<br>+27 |
| `user_blocks` | 5 | 0 | on/no-force | 4 | `app/admin/page.tsx`<br>`app/api/admin/users/block/route.ts`<br>`components/arena-actions.tsx`<br>+2 |
| `user_invites` | 15 | 0 | on/no-force | 1 | **nadie** |
| `user_notifications` | 33 | 381 | on/no-force | 4 | `app/admin/page.tsx`<br>`app/api/admin/notifications/renewals/route.ts`<br>`app/api/admin/notifications/route.ts`<br>+12 |
| `user_roles` | 3 | 54 | on/no-force | 2 | `app/admin/canchas/page.tsx`<br>`app/admin/emails/page.tsx`<br>`app/admin/layout.tsx`<br>+21 |
| `venue_court_types` | 6 | 1 | on/no-force | 2 | **nadie** |
| `venue_slots` | 14 | 0 | on/no-force | 4 | `app/api/canchas/[id]/horarios/route.ts`<br>`app/turno/[codigo]/page.tsx` |
| `venues` | 36 | 1 | on/no-force | 3 | `app/admin/canchas/page.tsx`<br>`app/admin/publicidad/page.tsx`<br>`app/admin/torneos/page.tsx`<br>+22 |

## Funciones / RPC

| Función | Seguridad | Llamadores en el código |
|---|---|---|
| `accept_club_invite` | DEFINER | `app/api/clubes/sumar-equipo/route.ts` |
| `accept_tournament_team_invite` | invoker | `app/api/tournament-teams/route.ts` |
| `cleanup_expired_friendly_matches` | invoker | — |
| `contact_rate_limit_check` | DEFINER | `app/contacto/actions.ts` |
| `create_user_invite` | DEFINER | — |
| `cupo_de_la_invitacion` | DEFINER | `lib/invite-preview.ts` |
| `equipos_con_pro_del_usuario` | DEFINER | `lib/arena-data.ts` |
| `equipos_con_pro_visibles` | DEFINER | `lib/arena-data.ts` |
| `expire_mercadopago_checkout_requests` | invoker | — |
| `professors_mapa` | invoker | `components/professors-screen.tsx` |
| `record_invite_acceptance` | invoker | `components/arena-actions.tsx` |
| `record_legal_acceptance` | invoker | `app/api/legal/accept/route.ts` |
| `registrar_evento` | DEFINER | `app/auth/callback/route.ts`<br>`lib/eventos.ts` |
| `registrar_mi_actividad` | DEFINER | `app/auth/callback/route.ts` |
| `resolve_club_invite` | DEFINER | `app/c/[code]/page.tsx` |
| `resolve_invite_link` | invoker | `app/api/teams/route.ts`<br>`app/api/tournament-teams/route.ts`<br>`lib/arena-data.ts` |
| `resolver_amistoso_por_codigo` | DEFINER | `lib/arena-data.ts` |
| `respond_user_invite` | DEFINER | — |

## Rutas de API y sus consumidores

| Ruta | Archivo | Consumidores |
|---|---|---|
| `/api/account/delete` | `app/api/account/delete/route.ts` | `components/delete-account-panel.tsx` |
| `/api/admin/emails/send` | `app/api/admin/emails/send/route.ts` | `components/admin-emails-panel.tsx` |
| `/api/admin/escudos` | `app/api/admin/escudos/route.ts` | **nadie** |
| `/api/admin/grants` | `app/api/admin/grants/route.ts` | `components/admin-manual-grant.tsx` |
| `/api/admin/grants/reverse` | `app/api/admin/grants/reverse/route.ts` | `components/admin-manual-grant.tsx` |
| `/api/admin/match-results/review` | `app/api/admin/match-results/review/route.ts` | `components/admin-payments-panel.tsx` |
| `/api/admin/notifications` | `app/api/admin/notifications/route.ts` | `components/admin-pricing-panel.tsx`<br>`components/admin-tournaments-panel.tsx` |
| `/api/admin/notifications/renewals` | `app/api/admin/notifications/renewals/route.ts` | `components/admin-pricing-panel.tsx` |
| `/api/admin/payment-requests/credit` | `app/api/admin/payment-requests/credit/route.ts` | `components/admin-payments-panel.tsx` |
| `/api/admin/payment-requests/reconcile-mercadopago` | `app/api/admin/payment-requests/reconcile-mercadopago/route.ts` | `components/admin-payments-panel.tsx` |
| `/api/admin/payment-requests/review` | `app/api/admin/payment-requests/review/route.ts` | `components/admin-advertising-panel.tsx`<br>`components/admin-payments-panel.tsx`<br>`components/admin-venues-panel.tsx` |
| `/api/admin/stream-safety/review` | `app/api/admin/stream-safety/review/route.ts` | `components/admin-payments-panel.tsx` |
| `/api/admin/tournament-match-sheet` | `app/api/admin/tournament-match-sheet/route.ts` | `components/admin-tournaments-panel.tsx` |
| `/api/admin/users/block` | `app/api/admin/users/block/route.ts` | `components/admin-payments-panel.tsx` |
| `/api/almacenamiento/firma` | `app/api/almacenamiento/firma/route.ts` | `lib/almacenamiento.ts` |
| `/api/canchas-mapa` | `app/api/canchas-mapa/route.ts` | `components/venues-screen.tsx` |
| `/api/canchas/[id]/horarios` | `app/api/canchas/[id]/horarios/route.ts` | **nadie** |
| `/api/clubes/afiliacion` | `app/api/clubes/afiliacion/route.ts` | `components/club-affiliation.tsx` |
| `/api/clubes/cuerpo-tecnico` | `app/api/clubes/cuerpo-tecnico/route.ts` | `components/club-staff-editor.tsx` |
| `/api/clubes/invitar-equipo` | `app/api/clubes/invitar-equipo/route.ts` | `components/club-invite-team.tsx` |
| `/api/clubes/sumar-equipo` | `app/api/clubes/sumar-equipo/route.ts` | `components/invitacion/wizard-de-aceptacion.tsx` |
| `/api/cron/calentar-placas` | `app/api/cron/calentar-placas/route.ts` | `lib/calentar-vista-previa.ts` |
| `/api/cron/push` | `app/api/cron/push/route.ts` | **nadie** |
| `/api/geocodificar` | `app/api/geocodificar/route.ts` | `components/arena-actions.tsx` |
| `/api/invite-links` | `app/api/invite-links/route.ts` | `components/arena-actions.tsx`<br>`components/payment-plan-form-utils.tsx`<br>`components/user-menu.tsx`<br>+2 |
| `/api/legal/accept` | `app/api/legal/accept/route.ts` | `components/arena-experience.tsx` |
| `/api/live/escudo` | `app/api/live/escudo/route.ts` | `components/draw-machine-canvas.tsx`<br>`components/phone-broadcast.tsx` |
| `/api/live/events/[id]/ingest` | `app/api/live/events/[id]/ingest/route.ts` | **nadie** |
| `/api/live/events/auto-create` | `app/api/live/events/auto-create/route.ts` | `components/arena-experience.tsx`<br>`components/friendly-match-detail.tsx` |
| `/api/live/kick/callback` | `app/api/live/kick/callback/route.ts` | **nadie** |
| `/api/live/kick/ingest` | `app/api/live/kick/ingest/route.ts` | `app/api/live/youtube/ingest/route.ts`<br>`components/friendly-match-detail.tsx` |
| `/api/live/kick/oauth/callback` | `app/api/live/kick/oauth/callback/route.ts` | **nadie** |
| `/api/live/kick/oauth/start` | `app/api/live/kick/oauth/start/route.ts` | **nadie** |
| `/api/live/kick/status` | `app/api/live/kick/status/route.ts` | **nadie** |
| `/api/live/oauth/callback` | `app/api/live/oauth/callback/route.ts` | **nadie** |
| `/api/live/oauth/start` | `app/api/live/oauth/start/route.ts` | **nadie** |
| `/api/live/overlay/[id]` | `app/api/live/overlay/[id]/route.ts` | **nadie** |
| `/api/live/puente/whip` | `app/api/live/puente/whip/route.ts` | `components/draw-broadcast.tsx`<br>`components/friendly-match-detail.tsx`<br>`components/phone-broadcast.tsx` |
| `/api/live/replay` | `app/api/live/replay/route.ts` | `components/friendly-replay.tsx`<br>`components/match-replay-panel.tsx` |
| `/api/live/replay-clips` | `app/api/live/replay-clips/route.ts` | `components/match-replay-panel.tsx` |
| `/api/live/score` | `app/api/live/score/route.ts` | `components/live-score-control.tsx`<br>`components/phone-broadcast.tsx` |
| `/api/live/voz` | `app/api/live/voz/route.ts` | `lib/voz-servidor.ts` |
| `/api/live/youtube/ingest` | `app/api/live/youtube/ingest/route.ts` | **nadie** |
| `/api/live/youtube/partido` | `app/api/live/youtube/partido/route.ts` | `components/phone-broadcast.tsx` |
| `/api/live/youtube/sorteo` | `app/api/live/youtube/sorteo/route.ts` | `components/draw-broadcast.tsx` |
| `/api/map-style` | `app/api/map-style/route.ts` | `lib/map-base.ts` |
| `/api/meta/callback` | `app/api/meta/callback/route.ts` | **nadie** |
| `/api/my/venues/[venueId]` | `app/api/my/venues/[venueId]/route.ts` | **nadie** |
| `/api/notifications/dispatch` | `app/api/notifications/dispatch/route.ts` | **nadie** |
| `/api/payments/mercadopago/cancel-checkout` | `app/api/payments/mercadopago/cancel-checkout/route.ts` | `components/payment-plan-form-utils.tsx` |
| `/api/payments/mercadopago/preference` | `app/api/payments/mercadopago/preference/route.ts` | `components/payment-plan-form-utils.tsx` |
| `/api/payments/mercadopago/reconcile-checkouts` | `app/api/payments/mercadopago/reconcile-checkouts/route.ts` | `app/api/admin/payment-requests/reconcile-mercadopago/route.ts` |
| `/api/payments/mercadopago/return` | `app/api/payments/mercadopago/return/route.ts` | **nadie** |
| `/api/payments/mercadopago/subscription` | `app/api/payments/mercadopago/subscription/route.ts` | **nadie** |
| `/api/payments/mercadopago/webhook` | `app/api/payments/mercadopago/webhook/route.ts` | **nadie** |
| `/api/push/dispatch` | `app/api/push/dispatch/route.ts` | **nadie** |
| `/api/push/subscribe` | `app/api/push/subscribe/route.ts` | `components/push-permission-button.tsx`<br>`lib/push-client.ts` |
| `/api/reference-points` | `app/api/reference-points/route.ts` | `components/professor-own-map.tsx`<br>`components/professors-screen.tsx` |
| `/api/reverse-geocode` | `app/api/reverse-geocode/route.ts` | `components/arena-actions.tsx`<br>`components/location-picker.tsx` |
| `/api/stream-consents` | `app/api/stream-consents/route.ts` | `components/admin-payments-panel.tsx`<br>`components/friendly-match-detail.tsx`<br>`components/stream-consent-response-form.tsx` |
| `/api/stream-consents/[token]` | `app/api/stream-consents/[token]/route.ts` | **nadie** |
| `/api/teams` | `app/api/teams/route.ts` | `app/api/teams/route.ts`<br>`app/club/page.tsx`<br>`components/arena-actions.tsx`<br>+5 |
| `/api/teams/categoria` | `app/api/teams/categoria/route.ts` | `app/api/teams/route.ts`<br>`components/club-team-category-editor.tsx` |
| `/api/tournament-teams` | `app/api/tournament-teams/route.ts` | `app/api/teams/route.ts`<br>`components/arena-actions.tsx`<br>`components/arena-experience.tsx`<br>+2 |
| `/api/tournaments` | `app/api/tournaments/route.ts` | `components/draw-broadcast.tsx`<br>`components/payment-plan-forms.tsx`<br>`components/torneo-form.tsx`<br>+4 |
| `/api/tournaments/[tournamentId]` | `app/api/tournaments/[tournamentId]/route.ts` | **nadie** |
| `/api/tournaments/[tournamentId]/draw` | `app/api/tournaments/[tournamentId]/draw/route.ts` | **nadie** |
| `/api/tournaments/[tournamentId]/match-sheet` | `app/api/tournaments/[tournamentId]/match-sheet/route.ts` | **nadie** |
| `/api/tournaments/[tournamentId]/staff` | `app/api/tournaments/[tournamentId]/staff/route.ts` | **nadie** |
| `/api/version` | `app/api/version/route.ts` | `components/app-update-alert.tsx` |