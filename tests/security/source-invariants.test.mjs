import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

function extractRoleArray(source, name) {
  const match = source.match(new RegExp(`const\\s+${name}\\s*:\\s*AppRole\\[\\]\\s*=\\s*\\[([^\\]]+)\\]`));
  assert.ok(match, `No se encontro ${name}`);
  return [...match[1].matchAll(/"([^"]+)"/g)].map(([, role]) => role);
}

describe("self-service role boundaries", () => {
  const publicRoles = ["player", "captain", "venue_owner", "organizer", "professor"];
  const blockedRoles = ["admin", "referee"];

  it("keeps Google callback role assignment limited to public roles", () => {
    const roles = extractRoleArray(read("app/auth/callback/route.ts"), "allowedRoles");
    assert.deepEqual(roles, publicRoles);
    for (const role of blockedRoles) assert.ok(!roles.includes(role), `${role} no puede ser autoasignable`);
  });

  it("keeps server-started Google auth limited to public roles", () => {
    const roles = extractRoleArray(read("app/auth/start/route.ts"), "publicRoles");
    assert.deepEqual(roles, publicRoles);
    for (const role of blockedRoles) assert.ok(!roles.includes(role), `${role} no puede iniciar OAuth publico`);
  });

  it("keeps login and active-role UI limited to public roles", () => {
    const loginRoles = extractRoleArray(read("components/login-panel.tsx"), "loginRoles");
    /*
      La lista se mudo a su propio archivo el 07/10/2026, junto con el bloque del rol. Lo que esta guarda
      cuida no cambio: que lo que se OFRECE en la UI sean solo los roles publicos, nunca `admin` ni
      `referee`. Y quedo mas fuerte que antes, porque desde el mismo cambio la UI ya no ofrece elegir rol:
      el rol se deduce (`lib/rol-predeterminado.ts`), asi que no hay boton que pueda ofrecer de mas.
    */
    const playableRoles = extractRoleArray(read("components/torneo/rol-activo.tsx"), "playableRoles");
    assert.deepEqual(loginRoles, publicRoles);
    assert.deepEqual(playableRoles, publicRoles);
  });

  it("keeps the production migration removing global referee privileges", () => {
    const migration = read("supabase/migrations/20260626220230_harden_referee_permissions.sql");
    assert.match(migration, /delete from public\.user_roles\s+where role = 'referee'::public\.app_role;/);
    assert.match(migration, /join public\.tournament_staff staff on staff\.tournament_id = m\.tournament_id/);

    const allowedInsertPolicy = migration.match(/role = any \(array\[([\s\S]+?)\]\)/);
    assert.ok(allowedInsertPolicy, "No se encontro policy de roles permitidos");
    assert.ok(!allowedInsertPolicy[1].includes("'referee'"), "referee no puede entrar en user_roles por self-service");
    assert.ok(!allowedInsertPolicy[1].includes("'admin'"), "admin no puede entrar en user_roles por self-service");
  });
});

describe("payment and review hardening", () => {
  it("fails Mercado Pago webhook verification closed when the secret is missing", () => {
    const mercadoPago = read("lib/mercadopago.ts");
    assert.match(mercadoPago, /if \(!secret\) return false;/);
    assert.doesNotMatch(mercadoPago, /if \(!secret\) return true;/);
  });

  it("does not accept global referee role for match-result review", () => {
    const reviewRoute = read("app/api/admin/match-results/review/route.ts");
    assert.doesNotMatch(reviewRoute, /roles\.includes\("referee"\)/);
    assert.match(reviewRoute, /\.from\("tournament_staff"\)/);
    assert.match(reviewRoute, /\.in\("role", \["owner", "admin", "referee", "scorekeeper"\]\)/);
  });

  it("keeps sponsor-ops policies split by action instead of FOR ALL", () => {
    const migration = read("supabase/migrations/20260626224344_collapse_staff_select_policies.sql");
    assert.doesNotMatch(migration, /on public\.[\w_]+\s+for all\b/i);
    for (const action of ["for insert", "for update", "for delete"]) {
      assert.match(migration.toLowerCase(), new RegExp(action));
    }
  });

  it("keeps invite and replay policies split and optimized", () => {
    const migration = read("supabase/migrations/20260629122249_harden_replay_and_invite_policies.sql");
    assert.doesNotMatch(migration, /on public\.invite_links\s+for all\b/i);
    assert.match(migration, /on public\.invite_links for select/);
    assert.match(migration, /on public\.invite_links for insert/);
    assert.match(migration, /on public\.invite_links for update/);
    assert.match(migration, /on public\.invite_links for delete/);
    assert.match(migration, /created_by_user_id = \(select auth\.uid\(\)\)/);
    assert.doesNotMatch(migration, /created_by_user_id = auth\.uid\(\)/);
  });
});

describe("venue owner boundaries", () => {
  it("keeps owner venue edits scoped to the authenticated owner", () => {
    const route = read("app/api/my/venues/[venueId]/route.ts");
    assert.match(route, /supabase\.auth\.getUser\(\)/);
    assert.match(route, /\.eq\("id", venueId\)/);
    assert.match(route, /\.eq\("owner_id", authUser\.id\)/);
  });

  it("keeps owner venue edits away from internal admin fields", () => {
    const route = read("app/api/my/venues/[venueId]/route.ts");
    const blockedFields = ["status", "owner_id", "verification_note", "commission_rate", "reviewed_by", "reviewed_at"];
    const updatePayload = route.match(/const updatePayload = \{([\s\S]+?)\n  \};/);
    assert.ok(updatePayload, "No se encontro updatePayload");
    for (const field of blockedFields) {
      assert.doesNotMatch(updatePayload[1], new RegExp(`${field}\\s*:`), `${field} no debe editarse desde /api/my/venues`);
    }
  });
});

describe("session persistence routing", () => {
  it("keeps authenticated refreshes on the session-aware app route", () => {
    const home = read("app/page.tsx");
    const appPage = read("app/app/page.tsx");
    const loader = read("components/arena-experience-loader.tsx");
    const arena = read("components/arena-experience.tsx");
    const proxy = read("proxy.ts");

    assert.match(proxy, /createServerClient/);
    assert.match(proxy, /supabase\.auth\.getUser\(\)/);
    assert.match(proxy, /response\.cookies\.set/);
    // La raiz ya no redirige con sesion (18/10/2026): la sirve `proxy.ts` con un rewrite, que
    // contesta 200 sin cambiar la direccion. Un 307 en la entrada es lo que dejo la app instalada
    // sin abrir -el service worker guardaba la respuesta ya redirigida y Chrome no la acepta en una
    // navegacion-. El caso completo esta en tests/security/arranque-sin-redirecciones.test.mjs.
    assert.match(read("proxy.ts"), /NextResponse\.rewrite\(/);
    // Se mira el codigo, no los comentarios: la explicacion de este mismo arreglo nombra el redirect
    // que se saco, y buscarlo en crudo haria fallar la prueba por el texto que la justifica.
    assert.doesNotMatch(home.replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*$/gm, ""), /redirect\("\/app"\)/);
    /*
     * EL DESVIO POR NAVEGADOR INTERNO YA NO VIVE EN ESTA PANTALLA (18/10/2026, commit `465e6b2`):
     * "la app abre directo desde Facebook e Instagram; el navegador se pide solo al entrar con Google".
     * La app instalada abria con el aviso en la puerta y esa era justamente la pantalla que no dejaba
     * entrar. Lo que se fija ahora es DONDE SI esta el gate: en la portada (`InAppGate`, del lado del
     * navegador) y en el arranque del login con Google, que es el unico paso que necesita un navegador
     * de verdad.
     */
    assert.doesNotMatch(appPage, /detectInAppBrowser/);
    assert.doesNotMatch(appPage, /<ExternalBrowserGate/);
    const inAppGate = read("components/in-app-gate.tsx");
    assert.match(inAppGate, /detectCurrentInAppBrowser/);
    assert.match(inAppGate, /<ExternalBrowserGate/);
    assert.match(read("app/auth/start/route.ts"), /browserInfo\.isInAppBrowser/);
    assert.match(loader, /openFullExperience\(nextUrl = "\/app"\)/);
    assert.match(loader, /onStartGoogleLogin\?\.\("\/app", "player"\)/);
    assert.match(arena, /nextTarget = "\/app"/);
    assert.doesNotMatch(arena, /,\s*""\s*,\s*"\/"\s*\)/);
    assert.doesNotMatch(arena, /setLoginNextTarget\(`\/\?/);
  });

  it("keeps Google OAuth outside Facebook and Instagram WebViews", () => {
    const start = read("app/auth/start/route.ts");
    const callback = read("app/auth/callback/route.ts");
    const openExternal = read("app/open-external/page.tsx");
    const gate = read("components/external-browser-gate.tsx");
    const inApp = read("lib/in-app-browser.ts");
    const safeNext = read("lib/safe-next.ts");
    const externalBrowser = read("lib/external-browser.ts");
    const login = read("components/login-panel.tsx");
    const loader = read("components/arena-experience-loader.tsx");
    const arena = read("components/arena-experience.tsx");

    assert.match(inApp, /FBAN\|FBAV\|FB_IAB\|FB4A\|FBIOS/);
    assert.match(inApp, /Instagram/);
    assert.match(safeNext, /sanitizeInternalNext/);
    assert.match(safeNext, /startsWith\("\/\/"\)/);
    assert.match(safeNext, /javascript:/);
    assert.match(safeNext, /data:/);
    assert.match(openExternal, /sanitizeInternalNext/);
    assert.match(openExternal, /redirect\(nextTarget\)/);
    /*
     * EL TEXTO SE ACORTO A PROPOSITO (22/10/2026, commit `b1b0398`): la tarjeta explicaba el navegador
     * interno, mostraba un sello de "detectado" y aclaraba que Google se completa afuera, y todo eso
     * junto parecia una advertencia de seguridad. Queda un titulo y dos botones. Lo que se fija es lo
     * que la tarjeta tiene que seguir haciendo: abrir en el navegador de verdad -Chrome en Android- y
     * ofrecer el enlace para copiar.
     */
    assert.match(gate, /<h1>Abri Fulbito<\/h1>/);
    assert.match(gate, /const primaryLabel = isAndroid \? "Abrir en Chrome" : "Abrir en el navegador";/);
    assert.match(gate, /Copiar enlace/);
    // El respaldo de /open-external sigue abriendo Chrome. El paquete quedo como argumento al
    // generalizar el constructor, para poder pedir tambien la app de YouTube cuando corresponde.
    assert.match(externalBrowser, /buildAndroidChromeIntentUrl\(targetUrl: string\)[\s\S]{0,90}com\.android\.chrome/);
    assert.match(start, /sanitizeInternalNext/);
    assert.match(callback, /exchangeCodeForSession\(code\)/);
    assert.match(callback, /sanitizeInternalNext/);
    assert.doesNotMatch(`${start}\n${login}\n${loader}\n${arena}`, /prompt:\s*"consent"/);
    assert.doesNotMatch(`${start}\n${login}\n${loader}\n${arena}`, /access_type:\s*"offline"/);
    assert.doesNotMatch(login, /Continuar con Google y/);
  });
});

describe("component maintainability boundaries", () => {
  it("keeps admin venue cards outside the stateful admin panel", () => {
    const panel = read("components/admin-venues-panel.tsx");
    const parts = read("components/admin-venues-panel-parts.tsx");
    assert.match(panel, /AdminVenueCard/);
    assert.match(panel, /AdminVenueRequestCard/);
    assert.doesNotMatch(panel, /function AdminVenueCard/);
    assert.doesNotMatch(panel, /function AdminVenueRequestCard/);
    assert.match(parts, /export function AdminVenueCard/);
    assert.match(parts, /export function AdminVenueRequestCard/);
  });

  it("keeps public venue marketplace UI outside arena-experience", () => {
    const arena = read("components/arena-experience.tsx");
    const screen = read("components/venues-screen.tsx");
    const marketplace = read("components/venues-marketplace.tsx");
    assert.match(arena, /from "@\/components\/venues-screen"/);
    assert.doesNotMatch(arena, /from "@\/components\/venues-marketplace"/);
    assert.doesNotMatch(arena, /function VenueSpotlight/);
    assert.doesNotMatch(arena, /function VenueMapPreview/);
    assert.doesNotMatch(arena, /const VenueMap = dynamic/);
    assert.match(screen, /from "@\/components\/venues-marketplace"/);
    assert.match(screen, /const VenueMap = dynamic/);
    assert.match(marketplace, /export function VenueSpotlight/);
    assert.match(marketplace, /export function VenueMapPreview/);
  });

  it("keeps payment plan cards outside the stateful payment console", () => {
    const console = read("components/payment-console.tsx");
    const forms = read("components/payment-plan-forms.tsx");
    const shell = read("components/payment-plan-card-shell.tsx");
    assert.match(forms, /from "@\/components\/payment-plan-card-shell"/);
    assert.match(forms, /function PaymentPlanFormRouter/);
    assert.match(forms, /PaymentPlanCardShell/);
    assert.doesNotMatch(console, /payment-plan-card__summary/);
    assert.doesNotMatch(console, /from "@\/components\/payment-plan-card-shell"/);
    assert.doesNotMatch(console, /function PaymentPlanFormRouter/);
    assert.doesNotMatch(console, /PaymentPlanCardShell/);
    assert.match(shell, /export const PaymentPlanCardShell/);
    assert.match(shell, /MercadoPagoBrandMark/);
  });

  it("keeps payment plan forms outside the payment console orchestrator", () => {
    const console = read("components/payment-console.tsx");
    const grid = read("components/payment-plan-grid.tsx");
    const forms = read("components/payment-plan-forms.tsx");
    /*
     * LA TARJETA YA NO LA DIBUJA LA CONSOLA, Y ESO APRIETA ESTA GARANTIA EN VEZ DE AFLOJARLA.
     *
     * El 08/10/2026 el alta necesito lugar para una decision nueva -que el formulario vaya arriba de la
     * lista- y el tope de tamano de la consola no lo permitia. La grilla se mudo a
     * `payment-plan-grid.tsx`, asi que las dos marcas de "la tarjeta se dibuja" se mudan con ella.
     * Lo que la prueba cuidaba sigue igual de firme: el encabezado de la seccion y el panel de
     * beneficios viven en la consola, y las implementaciones de los formularios no viven en ninguno de
     * los dos.
     */
    assert.match(console, /from "@\/components\/payment-plan-grid"/);
    assert.match(console, /<PaymentPlanGrid/);
    assert.match(grid, /from "@\/components\/payment-plan-forms"/);
    assert.match(grid, /<CreatorPaymentCard/);
    assert.match(console, /<ActiveBenefitsPanel/);
    assert.doesNotMatch(console, /function TeamProForm/);
    assert.doesNotMatch(console, /function TournamentProForm/);
    assert.doesNotMatch(console, /function SponsorForm/);
    assert.doesNotMatch(console, /function FeaturedVenueForm/);
    assert.doesNotMatch(console, /function PaymentMethodChoice/);
    assert.doesNotMatch(console, /function createMercadoPagoCheckoutRequest/);
    assert.match(forms, /function TeamProForm/);
    assert.match(forms, /function TournamentProForm/);
    assert.match(forms, /function SponsorForm/);
    assert.match(forms, /function FeaturedVenueForm/);
    assert.match(forms, /export function CreatorPaymentCard/);
  });

  it("keeps Mercado Pago return UI outside the arena shell", () => {
    const arena = read("components/arena-experience.tsx");
    const modal = read("components/payment-return-modal.tsx");
    assert.match(arena, /from "@\/components\/payment-return-modal"/);
    assert.match(arena, /<PaymentReturnModal/);
    assert.match(arena, /paymentReturnDetails/);
    assert.doesNotMatch(arena, /function PaymentReturnModal/);
    assert.doesNotMatch(arena, /function paymentReturnDetails/);
    assert.match(modal, /export function PaymentReturnModal/);
    assert.match(modal, /export function paymentReturnDetails/);
    assert.match(modal, /Mercado Pago aprobado/);
  });

  it("keeps tournament hub UI outside the payment console orchestrator", () => {
    const console = read("components/payment-console.tsx");
    const tournaments = read("components/payment-tournaments-panel.tsx");
    assert.match(console, /from "@\/components\/payment-tournaments-panel"/);
    assert.match(console, /<MyTournamentsPanel/);
    assert.doesNotMatch(console, /function MyTournamentsPanel/);
    assert.doesNotMatch(console, /function TournamentScheduleForm/);
    assert.doesNotMatch(console, /function tournamentStatusLabel/);
    assert.match(tournaments, /export function MyTournamentsPanel/);
    assert.match(tournaments, /function TournamentScheduleForm/);
    assert.match(tournaments, /function tournamentStatusLabel/);
  });

  it("keeps share-card canvas renderers outside arena-experience", () => {
    const arena = read("components/arena-experience.tsx");
    const renderers = read("lib/share-card-renderers.ts");
    assert.match(arena, /import\("@\/lib\/share-card-renderers"\)/);
    assert.doesNotMatch(arena, /from "@\/lib\/share-card-renderers"/);
    assert.doesNotMatch(arena, /function roundRectPath/);
    assert.doesNotMatch(arena, /function drawShareBackground/);
    assert.doesNotMatch(arena, /function loadCanvasImage/);
    assert.doesNotMatch(arena, /async function createPlayerCardShareFile/);
    assert.doesNotMatch(arena, /async function createLeagueRoundShareFile/);
    assert.match(renderers, /export async function createPlayerCardShareFile/);
    assert.match(renderers, /export async function createTeamLineupShareFile/);
    assert.match(renderers, /export async function createFriendlyMatchShareFile/);
    assert.match(renderers, /export async function createLeagueRoundShareFile/);
  });

  it("keeps sponsor splash and LED rendering outside arena-experience", () => {
    const arena = read("components/arena-experience.tsx");
    const sponsor = read("components/sponsor-experience.tsx");
    assert.match(arena, /dynamic\(\(\) => import\("@\/components\/sponsor-experience"\)/);
    assert.match(arena, /from "@\/lib\/sponsor-navigation"/);
    assert.match(arena, /<SponsorSplashOverlay/);
    assert.match(arena, /<ArenaAdBoards/);
    assert.doesNotMatch(arena, /function AdBoardItem/);
    assert.doesNotMatch(arena, /function SponsorSplashOverlay/);
    assert.doesNotMatch(arena, /function SponsorShowpiece3D/);
    assert.doesNotMatch(arena, /function sponsorDefaultCta/);
    assert.doesNotMatch(arena, /function playSponsorSound/);
    assert.match(sponsor, /export function ArenaAdBoards/);
    assert.match(sponsor, /export function SponsorSplashOverlay/);
    assert.match(sponsor, /export function SponsorShowpiece3D/);
  });

  it("keeps start, user menu, and audio feedback outside the arena shell", () => {
    const arena = read("components/arena-experience.tsx");
    const startGuide = read("components/start-guide-panel.tsx");
    const publicDemo = read("components/public-interactive-demo.tsx");
    const userMenu = read("components/user-menu.tsx");
    const audio = read("lib/audio-feedback.ts");
    const adminRealtime = read("components/admin-realtime-notifications.tsx");

    assert.match(arena, /from "@\/components\/start-guide-panel"/);
    assert.match(arena, /from "@\/components\/public-interactive-demo"/);
    assert.match(arena, /from "@\/components\/user-menu"/);
    assert.doesNotMatch(arena, /function StartGuidePanel/);
    assert.doesNotMatch(arena, /function PublicInteractiveDemo/);
    assert.doesNotMatch(arena, /function StepButtons/);
    assert.doesNotMatch(arena, /function MiniNeonPlayerCard/);
    assert.doesNotMatch(arena, /function UserMenu/);
    assert.doesNotMatch(arena, /AudioContext|webkitAudioContext|playApprovalWhistle|playAdminPing/);

    assert.match(startGuide, /export function StartGuidePanel/);
    assert.match(startGuide, /start-mobile-priority/);
    assert.match(publicDemo, /export function PublicInteractiveDemo/);
    assert.match(publicDemo, /public-demo-tabs/);
    assert.match(publicDemo, /function MiniNeonPlayerCard/);
    assert.match(userMenu, /export function UserMenu/);
    assert.match(userMenu, /setupFulbitoAudioFeedback/);
    assert.match(userMenu, /playFulbitoCue\("approval"/);
    assert.match(userMenu, /Audio silenciado/);
    assert.doesNotMatch(userMenu, /AudioContext|webkitAudioContext/);

    assert.match(adminRealtime, /setupFulbitoAudioFeedback/);
    assert.match(adminRealtime, /playFulbitoCue/);
    assert.doesNotMatch(adminRealtime, /AudioContext|webkitAudioContext|playAdminPing/);

    assert.match(audio, /fulbito:audio-feedback-muted/);
    assert.match(audio, /export function setupFulbitoAudioFeedback/);
    assert.match(audio, /export function playFulbitoCue/);
    assert.match(audio, /export function setAudioFeedbackMuted/);
  });

  it("keeps large shell files under the current maintainability budget", () => {
    const arena = read("components/arena-experience.tsx");
    const paymentConsole = read("components/payment-console.tsx");
    assert.ok(Buffer.byteLength(arena, "utf8") < 270000, "arena-experience.tsx debe seguir bajando, no volver a crecer");
    assert.ok(Buffer.byteLength(paymentConsole, "utf8") < 20000, "payment-console.tsx debe seguir siendo un orquestador chico");
  });

  it("keeps payment retry copy user-facing instead of checkout-facing", () => {
    const console = read("components/payment-console.tsx");
    const forms = read("components/payment-plan-forms.tsx");
    const utils = read("components/payment-plan-form-utils.tsx");
    const shell = read("components/payment-plan-card-shell.tsx");
    assert.match(utils, /Pago sin terminar/);
    assert.match(utils, /Reintentar pago/);
    assert.match(shell, /Pago sin terminar/);
    assert.doesNotMatch(console, /checkout pendiente/i);
    assert.doesNotMatch(forms, /checkout pendiente/i);
    assert.doesNotMatch(utils, /checkout pendiente/i);
    assert.doesNotMatch(console, /checkout pendiente/i);
    assert.doesNotMatch(shell, /checkout pendiente/i);
    assert.doesNotMatch(shell, />Checkout</i);
  });

  it("keeps Mercado Pago payment endpoints hardened for empty JSON bodies", () => {
    const preference = read("app/api/payments/mercadopago/preference/route.ts");
    const subscription = read("app/api/payments/mercadopago/subscription/route.ts");
    const requestJson = read("lib/request-json.ts");
    assert.match(preference, /readJsonObject\(request\)/);
    assert.match(subscription, /readJsonObject\(request\)/);
    assert.doesNotMatch(preference, /await request\.json\(\)/);
    assert.doesNotMatch(subscription, /await request\.json\(\)/);
    assert.match(requestJson, /Faltan los datos de la solicitud/);
    assert.match(requestJson, /El JSON de la solicitud no es valido/);
  });

  it("keeps mobile fixed layers from covering app controls", () => {
    const css = read("app/globals.css");
    assert.match(css, /Phone-safe final overrides/);
    assert.match(css, /\.arena-ad-boards\s*\{\s*display:\s*none !important;/s);
    assert.match(css, /--fulbito-mobile-nav-clearance/);
    assert.match(css, /\.game-app-shell\s*\{[^}]*padding-bottom:[^}]*!important/s);
    assert.match(css, /\.game-screen\s*\{[^}]*scroll-padding-bottom/s);
  });

  it("keeps the venues menu focused on player and owner actions", () => {
    const arena = read("components/arena-experience.tsx");
    const screen = read("components/venues-screen.tsx");
    const hub = read("components/venues-menu-hub.tsx");
    const pitchHero = read("components/venues-pitch-hero.tsx");
    const marketplace = read("components/venues-marketplace.tsx");
    const registerPanel = read("components/venues-register-panel.tsx");
    const emptyMapPrompt = read("components/venues-empty-map-prompt.tsx");
    assert.match(arena, /from "@\/components\/venues-screen"/);
    assert.doesNotMatch(arena, /from "@\/components\/venues-menu-hub"/);
    assert.doesNotMatch(arena, /from "@\/components\/venues-pitch-hero"/);
    assert.doesNotMatch(arena, /from "@\/components\/venues-empty-map-prompt"/);
    assert.doesNotMatch(arena, /from "@\/components\/venues-register-panel"/);
    assert.match(arena, /<VenuesScreen/);
    assert.match(arena, /useState\(false\)/);
    assert.match(arena, /onShareVenues=\{shareVenuesDirectory\}/);
    assert.match(arena, /setShowFirstRunTutorial\(false\);/);
    assert.match(arena, /if \(active !== "home"\) \{\s*setShowFirstRunTutorial\(false\);\s*return;\s*\}/);
    assert.match(arena, /\}, \[active, inviteMode, paymentReturnStatus\]\);/);
    assert.match(screen, /<VenuesPitchHero \/>/);
    assert.match(screen, /nearbyVenues\.length \? \(/);
    assert.match(screen, /<VenuesEmptyMapPrompt onRegisterVenue=\{onRegisterVenue\} onUseLocation=\{onRequestLocation\} \/>/);
    assert.match(screen, /<VenuesRegisterPanel open=\{showVenueForm\}/);
    assert.match(screen, /className="venue-share-directory"/);
    /*
     * EL MENU DEL DUEÑO SON TRES FILAS DE ACCION, Y CADA COSA UNA SOLA VEZ.
     *
     * Antes el hub repetia los pasos del alta —que el panel de alta ya muestra completos— y las
     * metricas que la consola ya dice. La prueba lo fija al reves: el hub NO los repite, y los pasos
     * siguen existiendo donde se usan.
     */
    assert.match(hub, /title: "Buscar canchas"/);
    assert.match(hub, /title: "Registrar sede"/);
    assert.match(hub, /title: "Gestionar"/);
    assert.match(hub, /venues-menu-row/);
    assert.doesNotMatch(hub, /venues-menu-hub__steps/);
    assert.doesNotMatch(hub, /Compartir canchas/);
    assert.match(registerPanel, /<li><b>1<\/b><span>Nombre y barrio<\/span><\/li>/);
    assert.match(screen, /Compartir canchas/);
    assert.doesNotMatch(screen, /Compartir alta/);
    assert.doesNotMatch(screen, /className="venue-share-registration"/);
    /*
     * EL ENCABEZADO DE CANCHAS, DESPUES DEL REDISEÑO.
     *
     * Antes esta prueba exigia que el encabezado dijera "Buscar canchas", "Mira fotos", "Consulta por
     * WhatsApp" y "Registra tu sede". Las cuatro eran `<span>`: parecian botones y no hacian nada, y
     * eso era lo que ponia cuatro promesas falsas arriba de todo. La intencion de la prueba —que la
     * pantalla le siga hablando al jugador y al dueño, y no sea un catalogo de acciones— se mantiene;
     * lo que cambio es DONDE viven esas cuatro acciones: en el buscador, en cada ficha y en la zona
     * del dueño, que es donde de verdad funcionan.
     */
    assert.match(pitchHero, /<h1>Encontr[aá] dónde jugar<\/h1>/);
    assert.match(pitchHero, /venues-pitch-hero__kicker/);
    assert.doesNotMatch(pitchHero, /venues-pitch-hero__plays/);
    assert.doesNotMatch(pitchHero, /venues-pitch-hero__center/);
    assert.match(screen, /className="venue-filters__submit"/);
    assert.match(marketplace, /venueWhatsappUrl\(venue\.phone\)/);
    assert.match(registerPanel, /Registrar una cancha/);
    assert.match(registerPanel, /venue-register-panel__preview/);
    assert.match(emptyMapPrompt, /El mapa se activa con sedes reales/);
    assert.match(arena, /variant="topbar"/);
  });

  /*
   * EL DEFECTO QUE ESTA PRUEBA CIERRA: DOS DISEÑOS DE LA MISMA PANTALLA, GANANDO EL VIEJO.
   *
   * La interfaz de canchas se rehizo en `venue-ui.css`, importada DESPUES de `globals.css`. Pero
   * importar despues solo decide entre reglas de la MISMA especificidad, y en `globals.css` habia
   * `.venue-row.venue-row--button {...}` (dos clases contra una), `.venues-pitch-hero { background:
   * ... !important }` y `.venues-marketplace > header {...}` —que le pegaba al `<header>` nuevo
   * creyendo que era el viejo—.
   *
   * El sintoma, visto en el telefono: el rediseño estaba en el codigo y la pantalla seguia igual. El
   * encabezado verde gigante, la barra "Lista/Mapa" apilada y una fila vacia abajo de cada tarjeta.
   *
   * Por eso la regla ahora es una sola hoja por pantalla, y esta prueba la fija.
   */
  it("keeps the venues design in a single sheet, and loads it last", () => {
    const globals = read("app/globals.css");
    const venueUi = read("app/venue-ui.css");
    const layout = read("app/app/layout.tsx");

    /*
     * La unica excepcion es `.venues-screen-flow > *`: no define el diseño de la pantalla, es el
     * aplanado de los hijos directos (`position: relative !important`, `top: auto`) que protege a los
     * bloques de quedar flotando. Ese seguro se puede quedar; el diseño, no.
     */
    const prohibidas = [
      { pattern: /\.venue-row/, what: "la tarjeta de cancha" },
      { pattern: /\.venue-stack/, what: "la lista de tarjetas" },
      { pattern: /\.venues-pitch-hero/, what: "el encabezado" },
      { pattern: /\.venues-marketplace/, what: "la seccion del directorio" },
      { pattern: /\.venues-screen-flow(?!\s*>\s*\*)/, what: "el flujo de la pantalla" },
      { pattern: /\.venues-menu-hub|\.venue-menu-hub|\.venues-menu-card/, what: "el menu del dueño" },
      { pattern: /\.venue-discovery-console/, what: "la consola del directorio" },
      { pattern: /\.venue-share-directory/, what: "el boton de compartir" },
      { pattern: /\.venue-founder-public-banner/, what: "el banner de fundadores" }
    ];
    for (const { pattern, what } of prohibidas) {
      assert.ok(
        !pattern.test(globals),
        `globals.css volvio a declarar ${what} (${pattern}). Con las dos hojas definiendo lo mismo, la pantalla queda cosida: la que pierde no se ve, y el que la lee cree que se aplica.`
      );
    }

    for (const selector of [
      ".venue-row",
      ".venue-stack",
      ".venues-pitch-hero",
      ".venues-screen-flow",
      ".venues-marketplace",
      ".venues-menu-hub",
      ".venue-discovery-console",
      ".venue-share-directory",
      ".venue-founder-public-banner"
    ]) {
      assert.ok(venueUi.includes(selector), `venue-ui.css dejo de definir ${selector}`);
    }

    /*
     * Y LA FOTO NO SE REPITE DETRAS DEL TEXTO.
     *
     * La tarjeta tenia un `venue-row__ghost`: la misma foto de la cancha estirada sobre la tarjeta
     * entera al 10% de opacidad. Medido en el telefono: 367x132 px sobre una tarjeta de 368x133, o sea
     * toda la tarjeta, por detras de los chips de formato y de la linea de precio. La foto ya esta en su
     * bloque, a la izquierda. Si alguien lo vuelve a agregar, que sea a proposito y con este comentario
     * delante.
     */
    /* Se miran los archivos SIN comentarios: el comentario que explica por que se saco el fantasma
       nombra la clase, y un chequeo de texto crudo la encontraria en su propia explicacion. (Ya paso en
       este archivo, con el sorteo: ver `tournament-models.test.ts`.) */
    const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(sinComentarios(read("components/venues-marketplace.tsx")), /venue-row__ghost/);
    assert.doesNotMatch(sinComentarios(venueUi), /\.venue-row__ghost\s*\{/);

    assert.ok(
      layout.indexOf("globals.css") < layout.indexOf("venue-ui.css"),
      "venue-ui.css tiene que importarse despues de globals.css"
    );
  });

  /*
   * LA PUERTA AL PANEL DE GESTION, PARA QUIEN YA TIENE UNA CANCHA.
   *
   * El panel `/mis-canchas` existia y el menu de usuario llevaba a el, pero la pantalla de canchas no:
   * el dueño entraba a la pantalla de su propio rubro y no tenia como administrar su sede desde ahi. La
   * pantalla de profesores ya resuelve esto con "Mi perfil" —aparece cuando ya estas anotado, no antes—
   * y esta es la misma regla.
   */
  it("le da al dueño de una cancha su estado real y la puerta a gestionarla", () => {
    const screen = read("components/venues-screen.tsx");
    const venueUi = read("app/venue-ui.css");

    /* Se cuenta por `owner_id`, que es el dato real, no por un contador que pueda venir de otro lado. */
    assert.match(
      screen,
      /const misCanchas = ownerId \? venues\.filter\(\(venue\) => venue\.owner_id === ownerId\) : \[\]/
    );
    /*
      DOS MODOS, NO UNA PANTALLA CON TODO (18/10/2026).

      El panel del dueno y el directorio publico vivian en el mismo scroll: se tocaba "Gestionar mi
      cancha" y se volvia a la misma pantalla, con el buscador todavia abajo. Ahora la pantalla tiene
      modo -"Mis canchas" o "Directorio"- y el directorio entero (buscador, filtros, lista) solo se
      dibuja en su modo. Lo que se custodia es que el panel exista y que el buscador NO este en el
      mismo modo que el panel.
    */
    assert.match(screen, /aria-label="Mis canchas"/);
    assert.match(screen, /Gestionar mi cancha/);
    assert.match(screen, /const modo = modoElegido \?\? \(misCanchas\.length \? "mio" : "directorio"\)/);
    assert.match(screen, /\{modo === "directorio" \? \(\s*<>/);
    /* Cada sede es una fila que lleva al panel de gestion, que es donde se edita todo. */
    assert.match(screen, /className="venue-owner-row"[\s\S]{0,120}onClick=\{onManageVenues\}/);
    /* Va ARRIBA del buscador: el dueño entra a administrar, no a buscar su propia cancha. */
    assert.ok(
      screen.indexOf('aria-label="Mis canchas"') < screen.indexOf('aria-label="Buscar y filtrar canchas"'),
      "el panel del dueno tiene que ir antes del directorio en el archivo"
    );
    /* Y el estado que muestra es el real: si le falta la ubicacion, lo dice, porque es la causa de que su
       cancha no aparezca en el mapa. */
    assert.match(screen, /"falta la ubicación"/);
    /*
     * Y NO HAY NADA QUE SOLICITAR.
     *
     * El cartel decia "Cancha Pro bonificada 3 meses" y pedia solicitar la bonificacion. Dejo de tener
     * sentido cuando la regla del negocio cambio: las canchas SON bonificadas, sin plazo, sin cupo y sin
     * validacion que esperar. Un cartel que pide pedir algo que ya esta dado hace dudar del resto de la
     * pantalla, y era ademas lo primero que veia el dueño.
     */
    assert.doesNotMatch(screen, /Solicitar bonificación/);
    assert.doesNotMatch(screen, /venue-founder-public-banner/);
    assert.match(screen, /venue-owner-free-note/);

    assert.match(venueUi, /\.venue-owner-bar \{/);
    assert.match(venueUi, /\.venue-owner-row \{/);

    /*
     * Y EL CHECKLIST DEL PANEL TIENE QUE MIRAR EL PIN.
     *
     * Faltaba. El unico item que hablaba del mapa era "Google Maps", que mira el LINK, y el mapa de
     * Fulbito no lee el link: lee las coordenadas. Una cancha podia tener ese item en verde y no dibujar
     * un solo pin —que es exactamente lo que pasa hoy con las tres sedes cargadas—.
     *
     * Se lee con el mismo ayudante que usa el directorio para decidir si dibuja el pin, para que el panel
     * y el mapa no puedan decir cosas distintas.
     */
    const health = read("lib/venues/venue-health.ts");
    assert.match(health, /id: "location"/);
    assert.match(health, /done: hasVenueCoordinates\(venue\)/);
    assert.match(health, /import \{ hasVenueCoordinates \} from "@\/lib\/venues\/public-venue"/);
    /* Y la accion ahora SI se puede cumplir: el panel tiene el bloque del pin. Antes decia "pedir que lo
       marquemos" porque no habia donde marcarlo; el texto y la pantalla cambian juntos. */
    assert.match(health, /action: "Marcar en el mapa"/);

    /*
     * EL PIN TIENE QUE PODER GUARDARSE, Y NO BORRARSE SOLO.
     *
     * Tres piezas, y las tres importan: el panel manda las coordenadas, la ruta las acepta y las valida,
     * y —lo mas facil de romper— un guardado que NO habla del pin no lo borra. Ese ultimo caso es el que
     * pasaria sin que nadie lo note: el dueño cambia el precio, y su cancha desaparece del mapa.
     */
    const ruta = read("app/api/my/venues/[venueId]/route.ts");
    const panel = read("components/venues-owner/owner-venues-dashboard.tsx");
    assert.match(ruta, /latitude\?: unknown;/);
    assert.match(ruta, /\.\.\.readCoordinates\(body\.latitude, body\.longitude\)/);
    assert.match(ruta, /function readCoordinates\(/);
    /* Sin cuerpo de pin, la ruta devuelve {}: no toca la ubicacion que ya estaba. */
    assert.match(ruta, /if \(latitude === undefined && longitude === undefined\) return \{\};/);
    /* Y (0,0) se rechaza: es el atlantico, y es lo que sale de un campo vacio convertido a numero. */
    assert.match(ruta, /lat !== 0 \|\| lng !== 0/);
    /* El panel manda el pin SOLO si hay pin. */
    assert.match(
      panel,
      /\.\.\.\(pinLatitud && pinLongitud \? \{ latitude: Number\(pinLatitud\), longitude: Number\(pinLongitud\) \} : \{\}\)/
    );
    assert.match(panel, /function VenuePinField\(/);
    assert.match(panel, /name="latitude"/);
    /* Y la hoja de canchas se carga en el panel, que es donde vive el estilo del pin. */
    assert.match(read("app/mis-canchas/layout.tsx"), /import "\.\.\/venue-ui\.css";/);
  });

  /*
   * UNA SOLA REGLA DE PAGINADO PARA LOS DOS DIRECTORIOS.
   *
   * `professors-screen.tsx` tenia su propia copia de `paginasVisibles` y el directorio de canchas
   * necesito la misma regla, asi que se escribio una segunda. Dos copias de la misma cuenta se separan
   * en cuanto alguien cambia una: la misma lista se pagina distinto segun la pantalla y nadie lo nota
   * hasta que alguien cuenta las hojas a mano. Ahora hay una sola, en `lib/pagination.ts`.
   */
  it("pagina los dos directorios con la misma regla", () => {
    const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const professors = read("components/professors-screen.tsx");
    const venues = read("components/venues-screen.tsx");
    const pagination = read("lib/pagination.ts");

    assert.match(pagination, /export function paginasVisibles\(/);
    for (const [nombre, archivo] of [
      ["profesores", professors],
      ["canchas", venues]
    ]) {
      assert.ok(
        /import \{ paginasVisibles \} from "@\/lib\/pagination"/.test(archivo),
        `${nombre} no usa el paginado compartido`
      );
      assert.ok(
        !/function paginasVisibles\(/.test(sinComentarios(archivo)),
        `${nombre} volvio a escribir su propia copia del paginado`
      );
    }
  });

  /*
   * LOS FILTROS DICEN A QUE LLEVAN, Y LAS SUGERENCIAS PROponen SOLO LO QUE EXISTE.
   *
   * Es la misma logica que el directorio de profesores, que es el que la resolvio primero: la fila de
   * filtros es el catalogo (los tres formatos, siempre) y el numero aparece unicamente donde hay algo.
   * Un "11 vs 11  0" desanima antes de que el estado vacio pueda explicar que todavia se puede sumar
   * una cancha. Y las sugerencias se sacan del directorio real, no de una lista de probabilidades: cada
   * una lleva a algun lado.
   */
  /*
   * LA LISTA ES POR CERCANIA, Y LA PANTALLA LO DICE.
   *
   * Los datos ya venian ordenados por distancia —`canchasPorCercania` filtra hasta el radio y ordena—,
   * pero la pantalla no lo decia: el orden inicial era "relevancia", asi que el control mostraba "Más
   * cerca" apagado y "Más barata" tambien. El usuario leia una lista ordenada sin poder saber por que.
   *
   * Y la ubicacion se pedia en la consola del dueño, al final de la pantalla, despues de la lista: la
   * funcion que ordena la lista se pedia en el ultimo lugar donde alguien que viene a buscar la va a ver.
   */
  it("ordena por cercania desde el arranque y pide la ubicacion arriba", () => {
    const venues = read("components/venues-screen.tsx");
    const publicVenue = read("lib/venues/public-venue.ts");
    const venueUi = read("app/venue-ui.css");

    /* El radio vive en un solo lugar y la pantalla lo usa para decir su promesa. */
    assert.match(publicVenue, /export const RADIO_CERCANIA_KM = 50;/);
    assert.match(venues, /RADIO_CERCANIA_KM/);
    assert.match(venues, /a menos de \$\{RADIO_CERCANIA_KM\} km, de la más cercana a la más lejana/);

    /* El orden por defecto es la cercania cuando sabemos donde esta el usuario... */
    assert.match(venues, /venueLocation \? "distancia" : "relevancia"/);
    /* ...y si la ubicacion llega despues (que es lo normal: el permiso se concede con la pantalla
       abierta), el orden se acomoda solo en vez de quedar en un estado que no significa nada. */
    assert.match(venues, /setOrden\(\(actual\) => \(actual === "relevancia" \? "distancia" : actual\)\)/);
    /* El control elige el orden, no lo alterna contra "relevancia": con la lista ya ordenada por
       distancia, "relevancia" como tercer estado era un boton para volver a lo mismo. */
    assert.doesNotMatch(venues, /setOrden\(orden === clave/);
    assert.match(venues, /onClick=\{\(\) => setOrden\(clave\)\}/);

    /*
     * Y LA UBICACION SE PIDE ARRIBA, ANTES DEL ENCABEZADO DE RESULTADOS.
     *
     * La banda que la pedia con un boton se reemplazo el 18/10/2026 por dos piezas mas chicas y mas
     * honestas: la consulta se hace sola al abrir la pantalla SI el permiso ya estaba concedido (no se
     * pregunta por un permiso que nadie pidio), y cuando hay ubicacion se dibuja una sola linea -"Cerca
     * tuyo, N canchas"- arriba del encabezado. Lo que se fija es eso: la linea vive antes de los
     * resultados y la hoja la dibuja.
     */
    assert.match(venues, /if \(estado\.state === "granted"\) onRequestLocation\(\);/);
    assert.match(venues, /<p className="venue-near">/);
    assert.ok(
      venues.indexOf('className="venue-near"') < venues.indexOf('className="venue-results-head"'),
      "la linea de cercania tiene que ir arriba del encabezado de resultados"
    );
    assert.match(venueUi, /\.venue-near \{/);
  });

  it("cuenta la oferta antes de filtrar y sugiere solo lo que existe", () => {
    const venues = read("components/venues-screen.tsx");
    const venueUi = read("app/venue-ui.css");

    /* La fila es el catalogo, no lo que ya hay. */
    assert.ok(
      venues.includes('const FORMATOS: FieldMode[] = ["5v5", "7v7", "11v11"];'),
      "la fila de formatos dejo de ser el catalogo"
    );
    /* El conteo se hace sobre las sedes de la zona SIN filtrar: un filtro que se cuenta a si mismo
       siempre da el numero que uno quiere ver. */
    assert.match(venues, /const canchasPorFormato = useMemo\(\(\) => \{[\s\S]{0,420}nearbyVenues/);
    assert.match(venues, /const canchasConFoto = useMemo\([\s\S]{0,120}nearbyVenues/);

    /*
     * Y EL FORMATO SE LEE SIEMPRE POR EL MISMO AYUDANTE QUE DIBUJA LA TARJETA.
     *
     * `venueSurfacesFromStored` es lo que usa la tarjeta para armar sus chips: si `field_modes` esta
     * vacio cae a la columna vieja `surface`, que es donde guardan el formato las sedes cargadas antes
     * de que esa columna existiera. Leer `field_modes` pelado —como hacian el filtro y el conteo—
     * producia lo peor que puede hacer una pantalla: la tarjeta decia "5 vs 5" y el filtro de "5 vs 5"
     * devolvia cero. Es el mismo dato leido de dos maneras distintas.
     */
    const lecturasDelFormato = venues.match(/venueSurfacesFromStored\(venue\.field_modes, venue\.surface\)/g) ?? [];
    assert.ok(
      lecturasDelFormato.length >= 2,
      `el filtro y el conteo tienen que leer el formato como lo lee la tarjeta (encontradas ${lecturasDelFormato.length})`
    );
    assert.ok(
      !/\(venue\.field_modes \?\? \[\]\)\.includes\(formato\)/.test(venues),
      "el filtro volvio a leer field_modes pelado"
    );
    /* El numero se muestra solo donde hay algo. */
    assert.ok(
      venues.includes("{cuantas ? <span className=\"venue-filters__chip-n\">{cuantas}</span> : null}"),
      "el conteo del formato se muestra aunque sea cero"
    );
    /* Sugerencias: solo desde la segunda letra, y solo valores que estan en el directorio. */
    assert.match(venues, /const sugerencias = useMemo/);
    assert.ok(venues.includes("if (texto.length < 2) return [];"));
    assert.ok(venues.includes('aria-label="Sugerencias"'));
    assert.ok(venues.includes("if (venue.neighborhood.toLowerCase().includes(texto)) propuestas.add(venue.neighborhood);"));

    assert.match(venueUi, /\.venue-filters__chip-n \{/);
    assert.match(venueUi, /\.venue-filters__sugerencias \{/);
  });

  it("keeps admin view-app links on the session-aware app route", () => {
    const files = [
      "components/admin-advertising-panel.tsx",
      "components/admin-tournaments-panel.tsx",
      "components/admin-venues-panel.tsx",
      "components/admin-pricing-panel.tsx",
      "components/admin-payments-panel.tsx",
      "components/venues-owner/owner-venues-dashboard.tsx"
    ];
    for (const file of files) {
      const source = read(file);
      assert.match(source, /href="\/app"[^>]*>Ver app</);
      assert.doesNotMatch(source, /href="\/"[^>]*>Ver app</);
    }
  });

  it("keeps Fulbito Replays metadata-only and provider-hosted", () => {
    const migration = read("supabase/migrations/20260627055323_add_live_replay_clips.sql");
    const kickMigration = read("supabase/migrations/20260629222355_add_kick_stream_provider.sql");
    const streaming = read("lib/streaming.ts");
    const liveRoute = read("app/api/live/events/auto-create/route.ts");
    const envExample = read(".env.example");
    const youtube = read("lib/youtube.ts");
    const player = read("components/replay-player.tsx");
    const panel = read("components/match-replay-panel.tsx");
    const arena = read("components/arena-experience.tsx");
    const obs = read("app/obs/[matchId]/page.tsx");

    assert.match(migration, /create table if not exists public\.live_replay_clips/);
    assert.match(migration, /alter table public\.live_replay_clips enable row level security/);
    assert.match(migration, /app_private\.can_manage_tournament/);
    assert.doesNotMatch(migration, /storage|bucket|blob|transcod|mux|vimeo|cloudinary|livepeer|s3/i);
    assert.match(kickMigration, /stream_provider/);
    assert.match(kickMigration, /watch_url/);
    assert.match(kickMigration, /'kick'/);
    assert.doesNotMatch(kickMigration, /stream_key|KICK_STREAM_KEY/i);
    assert.match(streaming, /kick\.com/);
    assert.match(streaming, /streamProviderLabel/);
    assert.match(liveRoute, /streamProvider/);
    assert.match(liveRoute, /watch_url/);
    assert.doesNotMatch(liveRoute, /KICK_STREAM_KEY|stream_key|streamKey/);
    assert.match(envExample, /KICK_STREAM_KEY=/);
    assert.doesNotMatch(envExample, /NEXT_PUBLIC_KICK_STREAM_KEY/);

    assert.match(youtube, /youtu\.be/);
    assert.match(youtube, /youtube-nocookie\.com/);
    assert.match(youtube, /\/watch/);
    assert.match(youtube, /"live"/);
    assert.match(youtube, /"shorts"/);

    assert.match(player, /loading="lazy"/);
    assert.match(player, /navigator\.share/);
    assert.match(player, /navigator\.clipboard\.writeText/);
    assert.match(player, /\/assets\/fulbito-2026-official-ball\.webp/);
    assert.match(player, /\/assets\/fulbito-live-channel-logo\.jpg/);
    // La direccion del canal vive en `lib/live-channels.ts`: aca se comprueba que la use.
    assert.match(panel, /from "@\/lib\/live-channels"/);
    // El canal oficial es el que administra la cuenta que transmite.
    assert.match(read("lib/live-channels.ts"), /https:\/\/www\.youtube\.com\/@fulbitolatam/);
    assert.match(panel, /\/assets\/fulbito-live-channel-logo\.jpg/);
    /*
      EL TORNEO DEJO DE TENER SU PROPIO PANEL DE REPLAY (07/10/2026).

      El dueno lo marco sobre una captura: "esto para mi esta mal y duplicado". En el detalle del partido de
      torneo estaban montados su panel de replay -"Guardar replay"- y el panel del vivo -"Guardar link en
      vivo", con el campo "Link del vivo o del replay"- uno debajo del otro, pidiendo EL MISMO dato del MISMO
      partido.

      La guarda ahora es al reves, y es mas fuerte que la de antes: ni montado ni cargado en diferido. Si
      alguien reintroduce la duplicacion, esto se pone en rojo.
    */
    assert.doesNotMatch(arena, /<MatchReplayPanel/);
    assert.doesNotMatch(arena, /match-replay-panel/);
    assert.match(obs, /\/assets\/fulbito-2026-official-ball\.webp/);
    assert.match(obs, /\/assets\/fulbito-live-channel-logo\.jpg/);
    assert.match(obs, /export const dynamic = "force-dynamic"/);
    assert.match(obs, /obs-overlay-page/);
  });

  it("keeps minor live-stream safety enforced across schema, API, UI, and legal copy", () => {
    const migration = read("supabase/migrations/20260707195030_add_minor_stream_safety.sql");
    const liveRoute = read("app/api/live/events/auto-create/route.ts");
    const replayRoute = read("app/api/live/replay-clips/route.ts");
    const streamSafety = read("lib/stream-safety.ts");
    const arena = read("components/arena-experience.tsx");
    const safetyFields = read("components/live-stream-safety-fields.tsx");
    const friendly = read("components/friendly-match-detail.tsx");
    const terms = read("app/terminos/page.tsx");
    const privacy = read("app/privacidad/page.tsx");
    const liability = read("app/responsabilidad/page.tsx");

    assert.match(migration, /add column if not exists contains_minors/);
    assert.match(migration, /add column if not exists safety_status/);
    assert.match(migration, /create table if not exists public\.live_event_media_consents/);
    assert.match(migration, /create table if not exists public\.friendly_match_stream_safety/);
    assert.match(migration, /alter table public\.live_event_media_consents enable row level security/);
    assert.match(migration, /alter table public\.friendly_match_stream_safety enable row level security/);
    assert.match(migration, /drop policy if exists "public can read live stream events"/);
    assert.match(migration, /lse\.replay_policy = 'available'/);
    assert.match(migration, /app_private\.can_manage_tournament/);
    assert.match(migration, /app_private\.owns_team/);

    assert.match(streamSafety, /decideStreamSafety/);
    assert.match(streamSafety, /Antes de transmitir, declara si hay menores/);
    assert.match(streamSafety, /Modo menores creado/);
    assert.match(streamSafety, /visibility: requestedVisibility === "private" \? "private" : "unlisted"/);
    assert.match(streamSafety, /safety_review_status: "pending_review"/);

    assert.match(liveRoute, /decideStreamSafety/);
    assert.match(liveRoute, /minorSafety/);
    assert.match(liveRoute, /safety_declared_by_user_id: auth\.user\.id/);
    assert.match(liveRoute, /\.\.\.safety\.values/);
    assert.match(liveRoute, /chatPolicy: safety\.values\.chat_policy/);
    assert.match(replayRoute, /contains_minors,safety_status,safety_review_status,replay_policy/);
    assert.match(replayRoute, /Este replay requiere consentimiento y aprobacion admin/);

    assert.match(arena, /from "@\/components\/live-stream-safety-fields"/);
    assert.doesNotMatch(arena, /Seguridad de transmision/);
    assert.match(safetyFields, /Seguridad de transmision/);
    assert.match(arena, /minorSafetyFromFormData\(form\)/);
    assert.match(streamSafety, /containsMinors/);
    assert.match(safetyFields, /guardianConsentConfirmed/);
    assert.match(safetyFields, /privacyNoticeAccepted/);
    assert.match(friendly, /friendly_match_stream_safety/);
    assert.match(friendly, /Seguridad del vivo/);
    // El boton se llama por lo que hace la persona: transmitir el partido en YouTube (antes decia
    // "Preparar YouTube" y mandaba a YouTube Studio desde una computadora).
    /*
      El boton de YouTube ya no dice "Proximamente": ahora lleva a la pantalla que transmite, igual que el
      de Kick. Lo que tenia escrito -que al canal le faltaba habilitar el vivo en YouTube, por los 50
      suscriptores- no aplicaba a este caso: los 50 suscriptores son el requisito para transmitir EN VIVO
      DESDE LA APP DE YOUTUBE EN EL TELEFONO, no para empujar un flujo por RTMP desde un servidor. El
      canal esta verificado y autorizado.

      Lo que si se sigue cuidando: los dos botones se llaman por lo que hace la persona ("Transmitir el
      partido en ...") y ninguno se habilita sin la declaracion de seguridad del vivo.
    */
    assert.doesNotMatch(friendly, /Próximamente/);
    assert.match(friendly, /aria-label="Transmitir el partido en YouTube desde este teléfono"/);
    assert.match(friendly, /Crear link WhatsApp/);

    /*
     * LA CLAUSULA DE MENORES Y TRANSMISIONES YA NO ESTA EN LOS TERMINOS: se mudo a /responsabilidad
     * ("7. Transmisiones, imagen y menores", que se afirma dos lineas mas abajo) y a /privacidad. Los
     * terminos quedan como el alcance del producto, y eso es lo que se fija aca: que la app diga que
     * transmite partidos en el documento que la persona acepta al registrarse.
     */
    assert.match(terms, /transmisión de partidos/);
    assert.match(privacy, /Transmisiones y plataformas externas/);
    /* Tolerante a acentos (27/10/2026): el texto legal está escrito con acentos correctos y la
       aserción pedía la forma sin acentos —la de la versión vieja de la página—. Lo que importa es que
       la frase esté, no cómo se escribe. */
    assert.match(privacy, /revocaci[oó]n de autorizaci[oó]n de imagen/i);
    assert.match(liability, /Transmisiones, imagen y menores/);
  });

  it("keeps minors streaming consent double-gated by public consent and admin approval", () => {
    const migration = read("supabase/migrations/20260707203012_add_stream_consent_approval_flow.sql");
    const createRoute = read("app/api/stream-consents/route.ts");
    const tokenRoute = read("app/api/stream-consents/[token]/route.ts");
    const adminReviewRoute = read("app/api/admin/stream-safety/review/route.ts");
    const consentPage = read("app/consentimiento/[token]/page.tsx");
    const consentForm = read("components/stream-consent-response-form.tsx");
    const adminPanel = read("components/admin-payments-panel.tsx");
    const arena = read("components/arena-experience.tsx");

    assert.match(migration, /create table if not exists public\.stream_consent_requests/);
    assert.match(migration, /safety_review_status/);
    assert.match(migration, /review_status/);
    assert.match(migration, /status text not null default 'pending'/);
    assert.match(migration, /safety_review_status = 'approved'/);
    assert.match(migration, /alter table public\.stream_consent_requests enable row level security/);

    assert.match(createRoute, /readJsonObject\(request\)/);
    assert.match(createRoute, /whatsappUrl/);
    assert.match(createRoute, /safety_review_status: "pending_review"/);
    assert.match(createRoute, /review_status: "pending_review"/);
    assert.doesNotMatch(createRoute, /stream_key|KICK_STREAM_KEY/);

    assert.match(tokenRoute, /createSupabaseServiceClient/);
    assert.match(tokenRoute, /approved/);
    assert.match(tokenRoute, /rejected/);
    assert.match(tokenRoute, /revoked/);
    assert.match(tokenRoute, /safety_review_status: "pending_review"/);
    assert.match(tokenRoute, /safety_status: "minors_blocked"/);
    assert.doesNotMatch(tokenRoute, /hasAllowedAdminAccess/);

    assert.match(adminReviewRoute, /hasAllowedAdminAccess/);
    assert.match(adminReviewRoute, /safety_status: "minors_authorized"/);
    assert.match(adminReviewRoute, /safety_review_status: "approved"/);
    assert.match(adminReviewRoute, /review_status: "approved"/);
    assert.match(adminReviewRoute, /replay_policy: "blocked"/);

    assert.match(consentPage, /StreamConsentResponseForm/);
    assert.match(consentForm, /Autorizacion de imagen y voz/);
    assert.match(consentForm, /Registrar respuesta/);
    assert.match(adminPanel, /Menores, consentimientos y aprobacion/);
    assert.match(adminPanel, /Link WhatsApp/);
    assert.match(adminPanel, /reviewStreamSafety/);
    assert.match(arena, /liveEventMinorBlocked/);
    assert.match(arena, /Aprobacion pendiente/);
  });
});

describe("payment metadata authority", () => {
  it("derives checkout coverage from the billing period instead of the client body", () => {
    const payments = read("lib/payments.ts");
    assert.match(payments, /export function resolveMercadoPagoMetadata/);
    assert.match(payments, /const billingPeriod: "monthly" \| "annual" = rawPeriod === "annual" \? "annual" : "monthly";/);
    assert.match(payments, /coverage_months: isAnnual \? 12 : 0/);
    assert.match(payments, /paid_months: isAnnual \? 11 : 1/);
    assert.match(payments, /free_months: 0/);
    assert.doesNotMatch(payments, /coverage_months:\s*(?:numberMetadata|client|body)/);
  });

  it("keeps the Mercado Pago checkout from persisting raw client metadata", () => {
    const preference = read("app/api/payments/mercadopago/preference/route.ts");
    assert.match(preference, /resolveMercadoPagoMetadata\(plan, clientMetadata\)/);
    assert.doesNotMatch(preference, /\.\.\.clientMetadata/);
    assert.doesNotMatch(preference, /metadata: \{\s*\.\.\.metadata,\s*billing_model/);
  });

  it("clamps paid and free coverage months when granting benefits", () => {
    const fulfillment = read("lib/payment-fulfillment.ts");
    assert.match(fulfillment, /const maxPaidCoverageMonths = 12;/);
    assert.match(fulfillment, /const maxFreeCoverageMonths = 12;/);
    assert.match(fulfillment, /function clampCoverageMonths/);
    assert.match(fulfillment, /const paidCeiling = billingPeriod === "annual" \? maxPaidCoverageMonths : 1;/);
    assert.match(fulfillment, /clampCoverageMonths\(numberMetadata\(existing\.metadata, "coverage_months"\), paidCeiling\)/);
    assert.match(fulfillment, /clampCoverageMonths\(numberMetadata\(existing\.metadata, "free_months"\), maxFreeCoverageMonths\)/);
  });

  it("checks tournament visibility before enrolling a paid team", () => {
    const fulfillment = read("lib/payment-fulfillment.ts");
    assert.match(fulfillment, /async function assertTournamentEnrollmentAllowed/);
    assert.match(fulfillment, /\.select\("id,organizer_id,public_visibility"\)/);
    assert.match(fulfillment, /if \(visibility === "public" \|\| organizerId === requesterId\) return;/);
    const guardCalls = fulfillment.match(/await assertTournamentEnrollmentAllowed\(/g) || [];
    assert.ok(guardCalls.length >= 2, "la guarda debe aplicarse en el alta y en las acciones post-aprobacion");
  });
});

describe("mercadopago provider trust boundaries", () => {
  it("rejects malformed signature digests without throwing", () => {
    const mercadoPago = read("lib/mercadopago.ts");
    assert.match(mercadoPago, /if \(!\/\^\[a-f0-9\]\{64\}\$\/i\.test\(hash\)\) return false;/);
    assert.match(mercadoPago, /Buffer\.from\(expected, "hex"\)/);
    assert.match(mercadoPago, /Buffer\.from\(hash, "hex"\)/);
    assert.match(mercadoPago, /try \{\s*return crypto\.timingSafeEqual\(/);
    assert.doesNotMatch(mercadoPago, /Buffer\.from\(hash\)\)/);
  });

  it("refuses to credit a payment whose amount does not match the plan", () => {
    const webhook = read("app/api/payments/mercadopago/webhook/route.ts");
    assert.match(webhook, /function providerPaidAmount/);
    assert.match(webhook, /const amountMismatch = paidAmount !== null && expectedAmount > 0 && paidAmount !== expectedAmount;/);
    assert.match(webhook, /const approvedByProvider = !preapprovalPlanEvent && !amountMismatch/);
    assert.match(webhook, /updates\.provider_status = "amount_mismatch";/);
  });
});

describe("payment fulfillment replay and ownership", () => {
  it("keeps benefit fulfillment idempotent per payment so a replay cannot extend it", () => {
    const fulfillment = read("lib/payment-fulfillment.ts");
    assert.match(fulfillment, /async function claimFulfillment/);
    assert.match(fulfillment, /\.is\("metadata->>mercadopago_applied_at", null\)/);
    /* Las tres escrituras van con `escritor`, que es la clave de servicio cuando esta configurada: la
       fila que se marca es de OTRA persona (`requester_id`) y la politica de la tabla solo deja escribir
       lo propio, asi que con la sesion del que llama el claim no ganaba nunca. */
    assert.match(fulfillment, /const escritor = createSupabaseServiceClient\(\) \?\? supabase;/);
    assert.match(fulfillment, /const claimed = await claimFulfillment\(escritor, payment\);\s*if \(!claimed\) return payment;/);
    assert.match(fulfillment, /await releaseFulfillmentClaim\(escritor, payment\);/);
  });

  it("checks target ownership before granting a plan benefit", () => {
    const fulfillment = read("lib/payment-fulfillment.ts");
    assert.match(fulfillment, /async function assertTournamentOwnership/);
    assert.match(fulfillment, /async function assertVenueOwnership/);
    assert.match(fulfillment, /await assertTournamentOwnership\(escritor, payment\.target_id, payment\.requester_id\);/);
    assert.match(fulfillment, /await assertVenueOwnership\(escritor, payment\.target_id, payment\.requester_id\);/);
  });
});

describe("professor actor parity with venues", () => {
  it("keeps the professor self-service role out of admin and referee escalation", () => {
    const migration = read("supabase/migrations/20260918120002_add_professors_actor.sql");
    assert.match(migration, /requested_role in \('player', 'captain', 'venue_owner', 'organizer', 'professor'\)/);
    const allowedArray = migration.match(/and role = any \(array\[([\s\S]+?)\]\)/);
    assert.ok(allowedArray, "No se encontro la policy de roles permitidos");
    assert.ok(allowedArray[1].includes("'professor'::public.app_role"), "professor debe poder autoservirse");
    assert.ok(!allowedArray[1].includes("'referee'"), "referee no puede ser autoservicio");
    assert.ok(!allowedArray[1].includes("'admin'"), "admin no puede ser autoservicio");
  });

  it("keeps the professor table protected by RLS and an internal-field trigger", () => {
    const migration = read("supabase/migrations/20260918120002_add_professors_actor.sql");
    assert.match(migration, /alter table public\.professors enable row level security/);
    assert.match(migration, /create policy "public can read verified professors"/);
    assert.match(migration, /create policy "owners can create own professors"/);
    assert.match(migration, /create or replace function app_private\.protect_professor_internal_fields/);
    assert.match(migration, /raise exception 'El estado del profesor lo define Fulbito\.'/);
    assert.match(migration, /raise exception 'No podes cambiar el titular del profesor\.'/);
  });

  it("keeps the free-tournament benefit gated by an active professor entitlement", () => {
    const migration = read("supabase/migrations/20260918120002_add_professors_actor.sql");
    assert.match(migration, /create or replace function app_private\.has_active_professor_pro/);
    assert.match(migration, /ae\.plan_code = 'professor_pro'/);
    assert.match(migration, /and \(ae\.expires_at is null or ae\.expires_at > now\(\)\)/);
    assert.match(migration, /and p\.owner_id = auth\.uid\(\)/);
    assert.match(migration, /revoke all on function app_private\.has_active_professor_pro\(uuid\) from public, anon, authenticated;/);
    assert.match(migration, /grant execute on function app_private\.has_active_professor_pro\(uuid\) to authenticated;/);
    assert.match(migration, /create policy "professor pro owners can create included tournaments"/);
    assert.match(migration, /and app_private\.has_active_professor_pro\(commercial_source_professor_id\)/);

    const payments = read("lib/payments.ts");
    assert.match(payments, /const activationRequiredPlanCodes: BillingPlanCode\[\] = \["professor_pro"\];/);
    assert.match(payments, /if \(notLaunched\) return null;/);
    assert.match(read("components/admin-pricing-panel.tsx"), /includeUnlaunchedPlans: true/);

    const route = read("app/api/tournaments/route.ts");
    assert.match(route, /async function hasActiveProfessorPro/);
    assert.match(route, /\.\.\.\(commercialMode === "professor_pro_included" \? \{ commercial_source_professor_id: professorId \} : \{\}\)/);
    assert.doesNotMatch(route, /^\s*commercial_source_professor_id:/m);
    /* El estado dejo de depender del modo comercial: ninguna copa nace impaga (26/10/2026). Las
       aserciones del candado del profesor -politica, funcion y source_professor_id- quedan intactas. */
    assert.match(route, /commercial_status: "active",/);
  });

  it("wires the professor plan form so the card is never empty", () => {
    const forms = read("components/payment-plan-forms.tsx");
    const shell = read("components/payment-plan-card-shell.tsx");
    assert.match(forms, /function ProfessorProForm\(/);
    assert.match(forms, /if \(plan\.code === "professor_pro"\) return <ProfessorProForm/);
    assert.match(forms, /targetType: "professor"/);
    assert.match(forms, /kind: "professor"/);
    assert.match(shell, /if \(code === "professor_pro"\) return "Para profes";/);
    assert.match(shell, /if \(code === "professor_pro"\) return "Activa perfil verificado y torneos sin costo";/);
  });

  it("ships a professors screen wired into the app shell", () => {
    const screen = read("components/professors-screen.tsx");
    const arena = read("components/arena-experience.tsx");
    assert.match(screen, /export function ProfessorsScreen\(\{ userId = null \}/);
    // El directorio publico solo muestra perfiles validados por Fulbito.
    assert.match(screen, /\.eq\("status", "verified"\)/);
    // El alta entra en revision y suma el rol sin exigirlo de antemano.
    assert.match(screen, /status: "pending_pro"/);
    assert.match(screen, /role: "professor"/);
    // El alta de profesor es un flujo guiado, ya no un panel plegable con flechita.
    assert.match(screen, /const professorFlowSteps = \[/);
    assert.match(screen, /className="professor-start-card__cta"/);
    assert.match(screen, /className="professor-preview-card"/);
    assert.match(screen, /list="professor-neighborhood-options"/);
    assert.match(screen, /neighborhoods=\{neighborhoodSuggestions\}/);
    assert.doesNotMatch(screen, /ChevronDown/);
    assert.doesNotMatch(screen, /professor-register-panel/);
    assert.match(arena, /from "@\/components\/professors-screen"/);
    assert.match(arena, /professors: renderProfessors/);
    // `soloIcono` es opcional y va en Profes y Canchas: las dos se dibujan solo con el icono y el
    // color hace de nombre. El resto de la definicion —id, etiqueta e icono— es lo que este test
    // cuida, y eso no cambio.
    assert.match(arena, /\{ id: "professors", label: "Profes", icon: GraduationCap, soloIcono: true \}/);
  });

  it("opens venue owners straight on the Canchas tab", () => {
    // El dueno de sede caia en Inicio salvo que viniera del alta (?start=venues).
    // Ahora el servidor lo manda directo a Canchas, sin una pestaña pedida.
    const page = read("app/app/page.tsx");
    // Tiendas entra en la lista sin pestana propia: se llega desde la tarjeta del
    // inicio, y `tab=stores` tiene que ser un valor aceptado o el pedido cae en Inicio.
    assert.match(page, /const appTabs = new Set\(\["home", "matches", "league", "squad", "venues", "professors", "stores"\]\);/);
    assert.match(page, /const ownsVenue = Boolean\(data\.user && data\.venues\.some\(\(venue\) => venue\.owner_id === data\.user\?\.id\)\);/);
    assert.match(page, /const resolvedInitialTab = initialTab \?\? \(ownsVenue && !startTarget \? "venues" : undefined\);/);
    assert.match(page, /initialTab=\{resolvedInitialTab\}/);
    // Una pestaña pedida por parametro siempre gana sobre el default por rol.
    assert.doesNotMatch(page, /initialTab=\{initialTab\}/);
  });

  it("keeps every tab bar showing the same tabs", () => {
    // La barra vive en cuatro lugares: la app, dos estados del arranque y la
    // pantalla de inicio. Si una lista queda atras, el usuario ve una barra al
    // cargar y otra distinta despues. Este test las obliga a coincidir.
    const order = ["Inicio", "Partidos", "Torneos", "Equipo", "Canchas", "Profes"];
    const app = read("components/arena-experience.tsx");
    const loader = read("components/arena-experience-loader.tsx");
    const boot = read("components/home-boot-shell.tsx");

    // El recorte arranca en `const tabs:` porque el archivo tiene OTROS arreglos
    // con `label:` (las sub-pestañas de la plantilla) que no son la barra.
    const appTabs = app.slice(app.indexOf("const tabs:"));
    assert.deepEqual([...appTabs.matchAll(/label: "(\w+)"/g)].map((m) => m[1]).slice(0, 6), order);
    assert.match(loader, /\["Inicio", "Partidos", "Torneos", "Equipo", "Canchas", "Profes"\]\.map/);
    assert.deepEqual([...loader.matchAll(/\{ (?:className: "[\w -]*", )?label: "(\w+)"/g)].map((m) => m[1]), order);
    // Con `tab=` ademas de `start=`: `start` solo adelanta el arranque de la app y
    // el que elige la pantalla es `tab`. Sin el, la pestaña Profes abria Inicio.
    assert.match(loader, /onOpenFullExperience\?\.\("\/app\?start=professors&tab=professors"\)/);
    assert.deepEqual([...boot.matchAll(/<span>(\w+)<\/span>/g)].map((m) => m[1]), order);
    assert.match(boot, /<a className="is-professors-tab" href="\/app\?start=professors&tab=professors">/);
    // Y la pestaña de Profes sigue con identidad visual propia, como la de Canchas.
    assert.match(read("app/globals.css"), /\.game-tabbar button\.is-professors-tab,/);
    assert.match(read("app/globals.css"), /\.game-tabbar button\.is-professors-tab\.is-active,/);
  });

  it("offers professors next to the other entries, from the shared card grid", () => {
    const boot = read("components/home-boot-shell.tsx");
    const loader = read("components/arena-experience-loader.tsx");
    const grid = read("components/mode-card-grid.tsx");
    const css = read("app/globals.css");

    // Las dos pantallas de arranque usan el MISMO componente. Antes cada una
    // tenia su propia copia del markup: por eso podian quedar distintas entre
    // si, que es justo el problema que habia que sacar.
    assert.match(boot, /import \{ ModeCardGrid \} from "@\/components\/mode-card-grid"/);
    assert.match(loader, /import \{ ModeCardGrid \} from "@\/components\/mode-card-grid"/);
    assert.equal((boot.match(/<ModeCardGrid/g) || []).length, 1);
    assert.equal((loader.match(/<ModeCardGrid/g) || []).length, 1);
    assert.doesNotMatch(boot, /hero-field-button/);
    assert.doesNotMatch(loader, /hero-field-button/);

    // Profes sigue al lado de las otras, con su identidad violeta propia.
    assert.match(grid, /professors: \{ name: "Profes y Escuelas"/);
    assert.match(grid, /case "professors":/);
    assert.match(css, /\.hero-mode-card\.is-purple \{ --tone-rgb: 185, 140, 255; \}/);

    // Y entran en la grilla de dos columnas, pensada para el telefono.
    assert.match(css, /\.hero-mode-cards \{[\s\S]{0,120}grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  });

  it("lets guests reach the professors directory the same way as venues", () => {
    // `start=venues` era el unico destino habilitado sin sesion: por eso Canchas
    // entraba y Profes dejaba al visitante en la guia de ingreso.
    const arena = read("components/arena-experience.tsx");
    assert.match(arena, /\|\| startTarget === "professors"/);
    assert.match(arena, /if \(!data\.user && startTarget !== "venues" && startTarget !== "professors"\) return;/);
    assert.match(arena, /\} else if \(startTarget === "professors"\) \{/);

    // Y la guia de ingreso ofrece el modo, junto a los otros tres.
    const guide = read("components/start-guide-panel.tsx");
    assert.match(guide, /type PressedMode = "friendly" \| "tournament" \| "venues" \| "professors";/);
    assert.match(guide, /professor: \[\s*\{ label: accountStepLabel, done: signedIn \},/);
    assert.match(guide, /start-mode-card start-mode-card--professors/);
    assert.match(guide, /<strong>Doy clases o armo torneos<\/strong>/);
    assert.match(guide, /<span>Profes<\/span>/);
    assert.match(guide, /window\.location\.assign\("\/app\?start=professors"\)/);
    assert.match(read("app/globals.css"), /\.start-mode-card--professors \{/);
  });

  it("keeps user emails out of the publicly readable profiles table", () => {
    // `profiles` tiene lectura publica (`using (true)`): guardar el email ahi
    // habria dejado el email de todos los usuarios visible para cualquiera.
    const init = read("supabase/migrations/20260608133909_init_fulbito_arena_schema.sql");
    assert.match(init, /on public\.profiles for select[\s\S]{0,90}using \(true\);/);

    const migration = read("supabase/migrations/20260918140000_add_admin_email_campaigns.sql");
    assert.match(migration, /create table if not exists public\.profile_emails/);
    assert.doesNotMatch(migration, /alter table public\.profiles[^;]*email/i);
    assert.match(migration, /alter table public\.profile_emails enable row level security/);
    assert.match(migration, /using \(app_private\.has_role\('admin'\)\)/);
    // No puede existir una politica de lectura para anon o public.
    assert.doesNotMatch(migration, /on public\.profile_emails for select[\s\S]{0,140}to anon/);
    assert.doesNotMatch(migration, /on public\.profile_emails for select[\s\S]{0,140}using \(true\)/);
    // El alta guarda el email sin perder la logica de roles (incluido professor).
    assert.match(migration, /insert into public\.profile_emails \(user_id, email, source\)/);
    assert.match(migration, /requested_role in \('player', 'captain', 'venue_owner', 'organizer', 'professor'\)/);
    // Backfill para las cuentas que ya existen.
    assert.match(migration, /from public\.profiles p\s*join auth\.users u on u\.id = p\.id/);
  });

  it("ships an admin email generator with templates, segments and a way to send", () => {
    const migration = read("supabase/migrations/20260918140000_add_admin_email_campaigns.sql");
    const lib = read("lib/email-campaigns.ts");
    const panel = read("components/admin-emails-panel.tsx");
    const page = read("app/admin/emails/page.tsx");
    const shell = read("components/admin-shell-nav.tsx");

    // Los mensajes predeterminados que pidio el usuario.
    for (const slug of ["promo_torneo", "descuento_pro", "encuesta", "bienvenida"]) {
      assert.match(migration, new RegExp(`'${slug}'`), `Falta la plantilla ${slug}`);
    }
    assert.match(migration, /create table if not exists public\.email_campaigns/);
    assert.match(migration, /create table if not exists public\.email_campaign_messages/);

    // Segmentos y utilidades.
    assert.match(lib, /export const emailAudiences = \[/);
    for (const audience of ["todos", "jugadores", "organic", "canchas_pro", "professor_pro", "sin_beneficio"]) {
      if (audience === "organic") continue;
      assert.match(lib, new RegExp(`id: "${audience}"`), `Falta el segmento ${audience}`);
    }
    assert.match(lib, /export function renderEmailText/);
    assert.match(lib, /export function buildMailtoUrl/);
    assert.match(lib, /export function messagesToCsv/);

    // El panel: genera, muestra y permite enviar.
    assert.match(page, /hasAllowedAdminAccess\(roles, user\.email\)/);
    assert.match(page, /from\("profile_emails"\)\.select\("user_id,email"\)/);
    assert.match(panel, /export function AdminEmailsPanel/);
    assert.match(panel, /from\("email_campaigns"\)/);
    assert.match(panel, /from\("email_campaign_messages"\)/);
    assert.match(panel, /buildMailtoUrl\(message\)/);
    assert.match(panel, /messagesToCsv\(activeCampaign\.messages\)/);
    assert.match(panel, /navigator\.clipboard\.writeText/);

    // Segunda via: el mismo mensaje como aviso dentro de la app. No necesita
    // migracion (la RLS ya deja insertar al admin y la app lee sin filtrar tipo),
    // y el tipo no puede empezar con `admin_` porque esa campanita es del admin.
    assert.match(panel, /from\("user_notifications"\)\.insert\(chunk\)/);
    assert.match(panel, /notification_type: "campaign"/);
    assert.match(panel, /action_url: audienceActionUrl\(audience\)/);
    assert.doesNotMatch(panel, /notification_type: "admin_/);
    assert.match(panel, /notify_in_app: notifyInApp/);
    assert.match(lib, /export function audienceActionUrl/);
    assert.match(lib, /export function notificationSummary/);
    assert.match(migration, /notify_in_app boolean not null default true/);
    assert.match(migration, /notified_count integer not null default 0/);
    // El aviso abre la pantalla del segmento, no siempre el inicio.
    assert.match(lib, /if \(audience === "professor_pro"\) return "\/app\?start=professors";/);
    assert.match(read("app/globals.css"), /\.admin-email-toggle \{/);

    // El aviso se lee con etiqueta humana: el tipo crudo mostraba "campaign".
    const userMenu = read("components/user-menu.tsx");
    assert.match(userMenu, /campaign: "Novedad"/);
    assert.match(userMenu, /function notificationTypeLabel\(type: string\)/);
    assert.match(userMenu, /<span>\{notificationTypeLabel\(notification\.notification_type\)\}<\/span>/);
    assert.doesNotMatch(userMenu, /notification\.notification_type\.replaceAll\("_", " "\)<\/span>/);

    // Y queda enlazado desde la navegacion del admin.
    assert.match(shell, /\{ href: "\/admin\/emails", label: "Campañas" \}/);
  });

  /*
   * EL ALTA DE CANCHA: PREDICTIVA, EN DOS PASOS, Y SIN MENTIRLE AL USUARIO (16/10/2026).
   *
   * Esta prueba custodiaba lo contrario de lo que hace falta, y hay que decirlo: afirmaba
   * "without a mandatory address" y exigia el texto `"Agrega nombre y WhatsApp"`. Las dos cosas
   * describian una pantalla que DESINFORMABA, y se midieron en el telefono:
   *
   *  1. El boton se habilitaba con nombre y WhatsApp, pero el envio exigia tambien domicilio y
   *     ubicacion. El usuario cargaba diez campos y se enteraba al final, con un error al pie.
   *  2. El domicilio estaba en un acordeon rotulado "(opcional)" que invitaba a saltearlo — y el
   *     envio lo rechazaba igual. La pantalla mentia en las dos direcciones.
   *
   * La decision de producto se tomo por el lado que sirve: el domicilio es OBLIGATORIO, porque una
   * cancha sin domicilio no se puede ubicar y el mapa es el producto. Se pide de frente, y el boton
   * dice exactamente que falta en vez de dejar descubrirlo al enviar.
   */
  it("keeps the venue signup predictive, in two steps, and says what is actually missing", () => {
    const actions = read("components/arena-actions.tsx");
    const css = read("app/globals.css");

    // Lo que falta se acumula y el boton lo dice: no hay un boton habilitado que falla al enviar.
    assert.match(actions, /const venueFalta: string\[\] = \[\];/);
    assert.match(actions, /if \(!venueDraft\.address\.trim\(\)\) venueFalta\.push\("el domicilio"\);/);
    assert.match(actions, /if \(!venueLocationReady\) venueFalta\.push\("la ubicación en el mapa"\);/);
    assert.match(actions, /const venueCanSubmit = venueFalta\.length === 0;/);
    /*
      EL BOTON YA NO ES UN DIAGNOSTICO (18/10/2026).

      Decia "Falta el WhatsApp" / "Faltan 2 datos", y ademas estaba deshabilitado. Un boton que se
      llama asi no se puede tocar y no dice que hacer. Ahora la accion conserva su nombre -"Continuar",
      "Publicar mi cancha"- y lo que falta se dice en una linea aparte, con las palabras del formulario.
      Lo que se custodia es que SIGA diciendo que falta, no donde.
    */
    assert.match(actions, /const venueFaltaDetalle = venueFalta\.length === 1/);
    assert.match(actions, /className="venue-step-hint">\{venueFaltaDetalle\}/);
    /*
     * Y EL PASO 1 NO DEJA AVANZAR VACIO. Medido en el telefono: se pasaba al paso 2 sin nombre ni
     * domicilio, y el aviso "Faltan 3 datos" aparecia recien alla — habia que volver.
     */
    assert.match(actions, /const venuePaso1Listo = Boolean\(/);
    assert.match(actions, /disabled=\{!venuePaso1Listo\}/);
    // El boton dice "Continuar" siempre; el aviso del paso 1 habla de SUS campos, no de la ubicacion.
    assert.match(actions, /const venueFaltaPaso1Detalle = venueFaltaPaso1\.length === 1/);
    assert.match(actions, /className="venue-step-hint">\{venueFaltaPaso1Detalle\}/);

    /*
     * DOS TOQUES, DOS CANCHAS. Medido: quedaron dos canchas identicas con 25 segundos de diferencia
     * porque el formulario no tenia ninguna guarda de envio en curso. Se custodian LAS DOS capas.
     */
    /*
     * EL ENLACE DE MAPS LO ARMA LA APP (17/10/2026).
     *
     * El formulario decidio no exigirlo —no tiene ese campo, y muchas canchas de barrio no estan en
     * Google— pero el trigger `validate_payment_request_promotion` lo seguia exigiendo: la cancha se
     * creaba y la solicitud de Cancha Pro se rechazaba SIEMPRE. Se resuelve derivandolo del pin.
     */
    assert.match(actions, /function enlaceDeMapas\(datos: FormData\)/);
    assert.match(actions, /https:\/\/www\.google\.com\/maps\?q=\$\{latitud\.toFixed\(6\)\},\$\{longitud\.toFixed\(6\)\}/);
    assert.match(actions, /googleMapsUrl: enlaceDeMapas\(formData\) \|\| null/);
    assert.doesNotMatch(actions, /googleMapsUrl: String\(formData\.get\("googleMapsUrl"\)/);

    /*
     * DESPUES DE GUARDAR, EL FORMULARIO SE VA (17/10/2026).
     *
     * Medido: quedaba lleno y con "Guardar" activo, invitando a tocar de nuevo — asi se crearon dos
     * canchas identicas. El ref corta el doble toque SIMULTANEO; esto cierra el circuito completo.
     */
    assert.match(actions, /const \[canchaGuardada, setCanchaGuardada\] = useState<\{ id: string; nombre: string; nota\?: string \} \| null>\(null\);/);
    assert.match(actions, /setCanchaGuardada\(\{ id: venue\.id, nombre: name \}\);/);
    assert.match(actions, /function resetearCancha\(\)/);
    assert.match(actions, /\{showVenue \? canchaGuardada \? \(/);
    assert.match(actions, /className="venue-ok"/);
    assert.match(css, /\.venue-ok \{/);
    assert.match(css, /\.action-card--venue input,/);
    /* Y el copy del paso 1 deja de decir que fotos y precios van "despues": van en el paso 2. */
    assert.doesNotMatch(actions, /las fotos, los precios y los horarios los sumas despues/i);

    assert.match(actions, /const enviandoCanchaRef = useRef\(false\);/);
    assert.match(actions, /if \(enviandoCanchaRef\.current\) return;/);
    assert.match(actions, /enviandoCanchaRef\.current = false;/);
    assert.match(actions, /function VenueSaveButton\(\{ canSubmit \}: \{ canSubmit: boolean \}\)/);
    assert.match(actions, /const \{ pending \} = useFormStatus\(\);/);
    assert.match(actions, /disabled=\{!canSubmit \|\| pending\}/);
    assert.match(actions, /\{pending \? \(/);
    assert.match(actions, /Publicando\.\.\./);
    assert.match(actions, /"Publicar mi cancha"/);

    // El domicilio sale del acordeon "opcional" y pasa a ser un campo pedido de frente.
    assert.doesNotMatch(actions, /Sumar el domicilio exacto \(opcional\)/);
    assert.match(actions, /className="venue-quick-form__address"/);
    assert.match(actions, /name="venueAddress"[\s\S]{0,200}required/);

    /*
     * LOS PRECIOS VIVEN EN ESTADO, Y ES EL ARREGLO DE LA PERDIDA DE DATOS.
     *
     * Medido: el envio se rechazo por falta de ubicacion y los dos precios volvieron a vacio. La
     * causa es que React 19 resetea el formulario cuando la action termina, y los precios eran
     * inputs sin control; los horarios sobrevivieron porque ya estaban en estado.
     */
    assert.match(actions, /const \[venueFormatPrices, setVenueFormatPrices\] = useState<Record<string, string>>\(\{\}\);/);
    assert.match(actions, /value=\{venueFormatPrices\[surface\] \?\? ""\}/);
    assert.match(actions, /const \[venueReserveFee, setVenueReserveFee\] = useState\(""\);/);

    /*
     * DOS PASOS. La pantalla ya mostraba un "01" decorativo que prometia un flujo por pasos que no
     * existia. Ahora el paso existe, y son dos: el corte cae en la ubicacion, que es lo unico que
     * bloquea la publicacion.
     */
    assert.match(actions, /const \[venueStep, setVenueStep\] = useState<1 \| 2>\(1\);/);
    assert.match(actions, /hidden=\{venueStep !== 1\}/);
    assert.match(actions, /hidden=\{venueStep !== 2\}/);
    // Las dos secciones siguen dentro del MISMO formulario: ir y volver no pierde lo cargado.
    assert.match(actions, /function cambiarPasoDeLaCancha\(siguiente: 1 \| 2\)/);
    // El cambio de paso se funde con la View Transition API, con guarda: sin la API, cambia igual.
    assert.match(actions, /typeof documento\.startViewTransition !== "function"/);
    assert.match(css, /\.venue-step \{/);
    assert.match(css, /\.venue-step\[hidden\] \{ display: none; \}/);
    assert.match(css, /::view-transition-group\(\*\)/);

    /*
     * EL NUMERAL "01" DEJA DE SER DECORATIVO. Estaba fijo en el CSS mientras debajo habia una sola
     * pantalla: prometia pasos que no existian. Ahora lo pone el formulario segun el paso real.
     */
    assert.match(actions, /data-paso=\{venueStep === 1 \? "01" : "02"\}/);
    assert.match(css, /content: attr\(data-paso\);/);
    assert.doesNotMatch(css, /content: "01";/);

    /*
     * Y EL ERROR DEL COBRO TIENE QUE DECIR EL MOTIVO. supabase-js no lanza: devuelve `{ error }`, que
     * no es una instancia de `Error`, asi que el mensaje generico tapaba la causa real.
     */
    assert.match(actions, /La solicitud de Cancha Pro no se envió: \$\{motivo\}/);
    assert.doesNotMatch(actions, /La cancha se guardo, pero no se pudo enviar el comprobante\./);

    /*
     * Y UNA SOLICITUD PENDIENTE NO PUEDE IMPEDIR QUE LA CANCHA EXISTA (17/10/2026).
     *
     * Medido en el telefono: la cuenta tenia una solicitud de Cancha Pro en `pending_review` y, desde
     * ahi, no pudo crear ninguna cancha mas. El alta abortaba ANTES de insertar. La cancha es el
     * objeto principal y el beneficio es secundario: un tramite pendiente no puede dejar a alguien sin
     * publicar su sede.
     */
    assert.match(actions, /let proYaEnCurso = false;/);
    /*
      EL PEDIDO ES POR CANCHA, NO POR PERSONA (18/10/2026).

      Antes de crear la cancha se preguntaba si el USUARIO tenia algun pedido pendiente, y con eso
      se bloqueaba el de la sede nueva. Resultado medido: siete sedes y un solo pedido, seis con
      "En revision" y sin nada que revisar.

      Ahora ese chequeo previo no existe -la cancha todavia no tiene id, no hay con que comparar- y
      el control vive en `enviarSolicitudCanchaPro`, con el id de la cancha ya creado.
    */
    assert.match(actions, /proYaEnCurso = false;/);
    assert.match(actions, /\.eq\("target_id", venueId\)/);
    assert.doesNotMatch(actions, /if \(existingRequest\) return setMessage/);
    assert.match(actions, /if \(selectedVenueMode === "pro" && !proYaEnCurso\)/);
    /* Y el envio parcial cierra el formulario igual: dejarlo montado es la receta del duplicado. */
    assert.match(actions, /nota: `La solicitud de Cancha Pro no se envió: \$\{motivo\}`/);

    // Sugerencias de barrio con datos reales de las canchas que ya existen.
    assert.match(actions, /const venueNeighborhoodSuggestions = Array\.from\(/);
    assert.match(actions, /list="venue-neighborhood-options"/);
    // Vista previa en vivo de como queda publicada.
    assert.match(actions, /className="venue-preview-card"/);
    assert.match(css, /\.venue-quick-form \{/);
    assert.match(css, /\.venue-preview-card \{/);
  });

  it("keeps the bottom tab bar on one row no matter how many tabs exist", () => {
    // `repeat(5, 1fr)` con una sexta pestaña la mandaba a una segunda fila
    // implicita que, siendo la barra position fixed, crecia hacia abajo y quedaba
    // fuera de la pantalla. El rotulo tampoco puede desbordar su celda.
    const css = read("app/globals.css");
    const tabbar = css.slice(css.indexOf(".game-tabbar {"), css.indexOf(".game-tabbar button"));
    assert.match(tabbar, /grid-auto-flow: column;/);
    assert.match(tabbar, /grid-auto-columns: 1fr;/);
    assert.doesNotMatch(tabbar, /grid-template-columns: repeat\(/);
    assert.match(css, /\.game-tabbar button > span,[\s\S]{0,80}overflow-wrap: anywhere;/);
    // Y el override final lo deja blindado contra cualquier regla anterior de celular.
    const lastMobile = css.slice(css.lastIndexOf("@media (max-width: 760px)"));
    assert.match(lastMobile, /grid-template-columns: none !important;/);
    assert.match(lastMobile, /grid-auto-flow: column !important;/);
    assert.match(lastMobile, /grid-auto-columns: 1fr !important;/);
    // Con 6 pestañas en una pantalla de 360px cada celda queda en ~49px: el rotulo tiene que entrar
    // sin crecer de alto. Canchas y Profes van sin rotulo (solo icono y color), asi que para esas dos
    // el aprieto es menor — y la definicion se sigue exigiendo aca porque son parte de las seis.
    assert.match(read("components/arena-experience.tsx"), /\{ id: "professors", label: "Profes", icon: GraduationCap, soloIcono: true \}/);
  });

  it("ships an admin panel that verifies professors without letting them self-verify", () => {
    const panel = read("components/admin-professors-panel.tsx");
    const page = read("app/admin/profesores/page.tsx");
    const shell = read("components/admin-shell-nav.tsx");

    assert.match(panel, /export function AdminProfessorsPanel/);
    // El estado se sigue escribiendo junto con su nota: no se puede cambiar el estado de
    // una ficha sin dejar registrado por que. Y ahora va tambien el motivo, que es lo que
    // lee el aviso que le llega a la persona (el rechazo explica que hay que corregir).
    assert.match(panel, /\.update\(\{ status: nextStatus, verification_note: note, status_reason: razon \|\| null \}\)/);
    assert.match(panel, /"pending_pro"/);
    assert.match(panel, /formatAdminDate/);

    // La ruta repite el mismo guard que el resto del admin.
    assert.match(page, /hasAllowedAdminAccess\(roles, user\.email\)/);
    assert.match(page, /from\("professors"\)\.select\("\*"\)/);
    assert.match(page, /eq\("plan_code", "professor_pro"\)/);

    // Y queda enlazado desde la navegacion compartida del admin.
    assert.match(shell, /\{ href: "\/admin\/profesores", label: "Profesores" \}/);
  });

  it("keeps the admin legible on phones by neutralising nowrap labels and fixed heights", () => {
    const css = read("app/globals.css");
    const mobileBlock = css.slice(css.indexOf("@media (max-width: 760px)"));
    assert.match(mobileBlock, /\.admin-section-nav span,[\s\S]*?white-space: normal;/);
    assert.match(mobileBlock, /\.admin-empty \{ height: auto;/);
    assert.match(mobileBlock, /\.admin-tournament-filters \{ grid-template-columns: 1fr; \}/);
    assert.match(mobileBlock, /\.admin-venue-cover \{ height: auto; aspect-ratio: 16 \/ 9; \}/);
    assert.match(mobileBlock, /\.admin-professor-card__meta dt \{ flex: 0 0 auto; \}/);
  });

  it("keeps the admin shell clear of the fixed view-app button on phones", () => {
    // `.admin-floating-app-link` es fixed con bottom 14px + safe-area. Con los 58px
    // que reservaba `.admin-shell`, el ultimo boton de cada tarjeta quedaba debajo
    // y no se podia ver ni tocar en un telefono con barra de gestos.
    const css = read("app/globals.css");
    assert.match(css, /\.admin-floating-app-link \{[\s\S]*?position: fixed;[\s\S]*?bottom: calc\(14px \+ env\(safe-area-inset-bottom\)\);/);
    const mobileBlock = css.slice(css.indexOf("@media (max-width: 760px)"));
    assert.match(mobileBlock, /\.admin-shell \{\s*padding-bottom: max\(124px, calc\(env\(safe-area-inset-bottom\) \+ 116px\)\);\s*\}/);
    assert.match(mobileBlock, /scroll-margin-bottom: max\(124px, calc\(env\(safe-area-inset-bottom\) \+ 116px\)\);/);
    assert.match(mobileBlock, /\.professors-screen-flow \{\s*padding-bottom: calc\(var\(--fulbito-mobile-nav-clearance\) \+ 34px\);\s*\}/);
    // La holgura no puede quedar declarada fuera de la media query: la variable
    // solo existe en ancho de telefono.
    assert.doesNotMatch(css, /^\.professors-screen-flow \{[\s\S]{0,200}padding-bottom: var\(--fulbito-mobile-nav-clearance\);/m);
  });

  it("adds every professor enum value before the migration that uses it", () => {
    // Los enums de Postgres no aceptan un valor nuevo dentro de la misma
    // transaccion que lo crea: cada `add value` va en su propio archivo y antes
    // del archivo que lo usa. Este test recorre las migraciones en orden y
    // verifica las tres que necesita el actor profesor.
    const dir = "supabase/migrations";
    const files = readdirSync(join(root, dir)).filter((name) => name.endsWith(".sql")).sort();

    const enumValues = new Map();
    const addedAt = new Map();
    let actorIndex = -1;

    files.forEach((name, index) => {
      const sql = readFileSync(join(root, dir, name), "utf8").replace(/\r\n/g, "\n");
      if (name.endsWith("_add_professors_actor.sql")) actorIndex = index;
      for (const match of sql.matchAll(/create type public\.(\w+) as enum \(([\s\S]*?)\);/g)) {
        enumValues.set(match[1], new Set([...match[2].matchAll(/'([^']+)'/g)].map((value) => value[1])));
      }
      for (const match of sql.matchAll(/alter type public\.(\w+) add value if not exists '([^']+)'/g)) {
        if (!enumValues.has(match[1])) enumValues.set(match[1], new Set());
        enumValues.get(match[1]).add(match[2]);
        addedAt.set(`${match[1]}.${match[2]}`, index);
      }
    });

    assert.ok(actorIndex >= 0, "No se encontro la migracion del actor profesor");

    const required = [
      ["app_role", "professor"],
      ["billing_plan_code", "professor_pro"],
      ["tournament_commercial_origin", "professor_pro_included"]
    ];

    for (const [enumName, value] of required) {
      const values = enumValues.get(enumName);
      assert.ok(values, `El enum ${enumName} no existe en ninguna migracion`);
      assert.ok(values.has(value), `Falta agregar ${value} al enum ${enumName}`);
      const index = addedAt.get(`${enumName}.${value}`);
      assert.notEqual(index, undefined, `${enumName}.${value} debe agregarse con 'add value' en su propia migracion`);
      assert.ok(index < actorIndex, `${enumName}.${value} se agrega despues de la migracion que lo usa`);
    }
  });

  it("keeps Playwright artifacts out of the OneDrive-synced tree", () => {
    // OneDrive marca las carpetas como punto de reanalisis y el rmdir de Playwright
    // falla con EPERM, abortando la corrida entera antes del primer test.
    const config = read("playwright.config.ts");
    assert.match(config, /const outputDir = process\.env\.PLAYWRIGHT_OUTPUT_DIR \|\| path\.join\(os\.tmpdir\(\), "fulbito-playwright-results"\);/);
    assert.match(config, /const reportFolder = process\.env\.PLAYWRIGHT_REPORT_DIR \|\| "qa\/playwright-report";/);
    assert.match(config, /^\s*outputDir,$/m);
    assert.match(config, /outputFolder: reportFolder/);
    assert.doesNotMatch(config, /outputFolder: "qa\/playwright-report"/);
  });
});

describe("el formulario del vivo dice lo que hace", () => {
  /** Saca los comentarios: lo que se fija es el codigo, no lo que el codigo cuenta de si mismo. */
  const sinComentarios = (texto) =>
    texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("el proveedor se elige en los dos modos, y el servidor lo respeta", () => {
    /*
      LO QUE SE VEIA EN PANTALLA: dos preguntas encimadas en el mismo formulario -"Link externo" /
      "Canal oficial" y, adentro, YouTube / Kick / "Red externa"- y la segunda aparecia en un solo modo.
      En "Canal oficial" el proveedor elegido no cambiaba nada: el servidor tomaba el primer canal de la
      lista -el de YouTube-, asi que se pedia Kick y salia YouTube igual, sin decirlo.
    */
    const formulario = sinComentarios(read("components/live-create-form.tsx"));

    /*
      EL PROVEEDOR YA NO SE ELIGE EN UN SELECTOR APARTE (07/10/2026).

      Aquella correccion arreglo que se pidiera Kick y saliera YouTube, pero dejo TRES capas de botones: la
      pregunta, el modo -"Fulbito TV (canal oficial)" / "Ya lo estoy transmitiendo"- y el proveedor -YouTube /
      Kick / Otra red-. Cinco botones para una sola decision. El dueno lo corto: "no hace falta poner link del
      live, no hace falta nada. Presionando, salia directamente la transmision en nuestro canal".

      Ahora la eleccion es UNA: los dos botones de canal, y cada uno fija el modo oficial Y el proveedor en el
      mismo toque. Por eso no pueden quedar desincronizados -que era el bug que esta prueba cuidaba- y por eso
      el selector suelto no puede volver.
    */
    assert.doesNotMatch(formulario, /className="live-provider-switch"/);
    assert.doesNotMatch(formulario, /className="live-mode-switch"/);
    assert.match(formulario, /className="live-channel-switch"/);
    assert.match(formulario, /onChangeProvider\("youtube"\)/);
    assert.match(formulario, /onChangeProvider\("kick"\)/);
    /*
      EL CAMINO DEL LINK YA NO ESTA (07/10/2026).

      El dueno lo saco con una pregunta: "el boton dorado 'Transmito por otro canal y pego el link': ¿para que
      esta?" y despues "¿por que es asi si el amistoso no lo pide?". Era un resto de cuando pegar el link era
      la UNICA forma de transmitir: el puente llego despues, y el formulario habia quedado armado alrededor
      del link.

      La guarda ahora exige que no vuelva: ni el boton, ni el campo, ni la rama que lo mostraba. Es lo que el
      amistoso nunca tuvo.
    */
    assert.doesNotMatch(formulario, /live-other-channel/);
    assert.doesNotMatch(formulario, /name="watchUrl"/);
    assert.doesNotMatch(formulario, /mode === "external_link"/);
    // Y cada combinacion sigue trayendo su explicacion, incluido el canal oficial.
    assert.match(formulario, /notaDeLaEleccion/);
    assert.match(formulario, /¿Por dónde sale el video\?/);

    // El formulario vive en su archivo y no vuelve a la pantalla que esta contra el tope de peso.
    const arena = sinComentarios(read("components/arena-experience.tsx"));
    assert.match(arena, /<LiveCreateForm/);
    assert.doesNotMatch(arena, /<div className="live-provider-switch"/);
    assert.match(arena, /from "@\/components\/live-stream-safety-fields"/);

    const liveRoute = sinComentarios(read("app/api/live/events/auto-create/route.ts"));

    // El canal oficial se filtra por el proveedor pedido y, si no hay, se dice: no se reserva otro.
    assert.match(liveRoute, /availableChannels\.filter\(\(canal\) => canal\.provider === requestedProvider\)/);
    assert.match(liveRoute, /No hay un canal oficial de \$\{streamProviderLabel\(requestedProvider\)\} disponible para este vivo\./);
    assert.match(liveRoute, /availableChannels: eligibility\.availableChannels/);
  });

  it("el perfil se asegura con la clave de servicio y el error no se ignora", () => {
    /*
      En produccion, cada intento de crear un vivo dejaba un `403 POST /rest/v1/profiles`: el upsert se
      hacia con la sesion del usuario, RLS lo rechazaba y nadie miraba la respuesta. El vivo se creaba
      igual, pero la fila de perfil no quedaba escrita y el unico rastro era un 403 en los logs.
    */
    const liveRoute = sinComentarios(read("app/api/live/events/auto-create/route.ts"));

    assert.match(liveRoute, /createSupabaseServiceClient/);
    assert.match(liveRoute, /clienteDePerfil\.from\("profiles"\)\.upsert/);
    assert.match(liveRoute, /const \{ error: perfilError \} = await/);
    assert.match(liveRoute, /if \(perfilError\)/);
  });

  it("la placa del torneo la dibuja el servidor, para que compartir no tenga espera", () => {
    /*
      POR QUE ESTA PRUEBA. Compartir el fixture obligaba al telefono a dibujar una placa de 1080x1520
      y entregarsela a la hoja de compartir del sistema: medido con un toque real y cronometro en el
      telefono, 655 ms de dibujo mas 5.728 ms de hoja. La salida es que la imagen la arme el servidor y
      el que comparte mande un enlace. Esta prueba cuida que la placa exista, que sea la de la marca, y
      que no vuelva el error de la fecha que ya se cometio una vez.
    */
    const placa = read("app/t/[slug]/opengraph-image.tsx");
    // Se comparan las lineas de codigo, no los comentarios: los comentarios explican el error de la
    // fecha nombrando `new Date()`, y buscarlo en el texto crudo daria un falso positivo.
    const codigo = placa.replace(/\/\*[\s\S]*?\*\//g, "");

    // Es una placa de vista previa: 1200x630 en webp y en Node, como las otras dos del proyecto.
    assert.match(codigo, /export const size = \{ width: 1200, height: 630 \}/);
    assert.match(codigo, /export const contentType = "image\/webp"/);
    assert.match(codigo, /export const runtime = "nodejs"/);

    // Usa los MISMOS materiales de marca que la placa del profe, no unos propios: dos placas de la
    // misma marca con materiales separados se parecen cada vez menos.
    assert.match(codigo, /from "@\/lib\/og-assets"/);
    assert.match(codigo, /bloqueDeMarca\(/);

    // Las mismas condiciones que la pagina publica: la placa no puede prometer un torneo que despues
    // recibe al que entro con un "Torneo no publicado".
    assert.match(codigo, /\.eq\("commercial_status", "active"\)/);
    assert.match(codigo, /\.in\("public_visibility", \["public", "unlisted"\]\)/);

    /*
      `starts_on` es una columna `date`: llega como "2026-09-29". Pasarla por `new Date()` la lee como
      MEDIANOCHE UTC, y al mostrarla en Buenos Aires cae el dia anterior. Ya paso: un torneo que
      arrancaba el 29 se anunciaba el 28. Esta placa no puede reintroducir ese error.
    */
    assert.doesNotMatch(codigo, /new Date\(/);

    // Sin torneo igual devuelve una placa de marca: el robot que la pide (WhatsApp, Facebook, X) no
    // entiende de 404 y, si recibe HTML roto, muestra el enlace pelado.
    assert.match(codigo, /"Fulbito Arena"/);
    // Y si la conversion a webp falla, devuelve el PNG antes que dejar al robot sin imagen.
    assert.match(codigo, /"content-type": "image\/png"/);
  });

  it("el enlace del torneo se anuncia con el nombre del torneo, y tambien tiene placa en X", () => {
    /*
      POR QUE ESTA PRUEBA. Con la placa ya publicada, medido en produccion quedaban dos huecos: arriba
      de la imagen el texto decia el eslogan de la portada ("El barrio entra en modo torneo") en vez del
      nombre del torneo, y en X seguia apareciendo la imagen generica del sitio. La imagen y el texto son
      la misma promesa: si el texto no nombra el torneo, el aviso se pierde entre los demas del grupo.
    */
    const pagina = read("app/t/[slug]/page.tsx");
    assert.match(pagina, /export async function generateMetadata/);
    // El titulo usa el nombre del torneo y no el de la portada.
    assert.match(pagina, /title: titulo/);
    assert.match(pagina, /titulo = `\$\{data\.name\}/);

    /*
      `openGraph` se declara CON titulo y descripcion, y esto tambien esta medido: la primera version no
      lo declaro, dando por hecho que las etiquetas `og:` caian solas desde `title`. En produccion no
      cayo: el layout raiz declara `openGraph` y sus textos sobrevivieron, asi que la pestana y X decian
      el nombre del torneo y WhatsApp seguia diciendo el eslogan de la portada.
    */
    const codigoPagina = pagina.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.match(codigoPagina, /openGraph: \{ title: titulo, description: descripcion \}/);

    /*
      Y NO declara `images` dentro de `openGraph`: la placa la aporta el archivo `opengraph-image.tsx` de
      la carpeta, y declarar imagenes aca la pisa. El enlace quedaria sin imagen y ninguna prueba lo
      notaria, que es exactamente la clase de error que ya paso en este proyecto.
    */
    assert.doesNotMatch(codigoPagina, /openGraph:\s*\{[\s\S]{0,220}?images/);

    // X/Twitter usa OTRA convencion de archivo: sin `twitter-image` la placa no aparece en X.
    const twitter = read("app/t/[slug]/twitter-image.tsx");
    assert.match(twitter, /export \{ default \} from "\.\/opengraph-image"/);
    assert.match(twitter, /export const contentType = "image\/webp"/);
  });

  it("la placa del equipo tambien la dibuja el servidor, y no promete un plantel que no tiene", () => {
    /*
      POR QUE ESTA PRUEBA. Es la cuarta placa del proyecto (torneo, amistoso, profe, equipo) y cierra
      el circulo de compartir sin espera. Compartir la plantilla obligaba al telefono a dibujar el
      escudo mas un retrato por titular y hasta ocho suplentes, y entregarselo a la hoja de compartir
      del sistema: el mismo costo ya medido en el torneo (655 ms de dibujo mas 5.728 ms de hoja). Con
      la placa del servidor, el que comparte manda un ENLACE —sin espera— y el que recibe ve una
      imagen igual, porque la dibuja el servidor.

      Cuida las tres decisiones que no se ven mirando el dibujo: de donde salen los datos, que pasa
      cuando el equipo NO tiene escudo, y que no se prometa un plantel que no existe.
    */
    const placa = read("app/e/[slug]/opengraph-image.tsx");

    // Misma forma que las otras placas de vista previa: 1200x630 en webp y en Node.
    assert.match(placa, /export const size = \{ width: 1200, height: 630 \}/);
    assert.match(placa, /export const contentType = "image\/webp"/);
    assert.match(placa, /export const runtime = "nodejs"/);

    // Mismos materiales de marca que las otras placas, no unos propios: dos placas de la misma marca
    // con materiales separados se parecen cada vez menos.
    assert.match(placa, /from "@\/lib\/og-assets"/);
    assert.match(placa, /bloqueDeMarca\(/);

    /*
      LOS DATOS SALEN DE LA MISMA FUNCION QUE LA PAGINA PUBLICA, no de una consulta propia. Si la placa
      leyera por su cuenta, la vista previa y la ficha podrian decir cosas distintas del mismo equipo
      —y la vista previa es, muchas veces, lo unico que se ve del enlace.
    */
    assert.match(placa, /cargarEquipoPublico\(slug\)/);
    assert.doesNotMatch(placa, /from\("teams"\)/);

    /*
      SIN ESCUDO NO VA UN HUECO GRIS. Muchos equipos no tienen escudo —el plan gratis no lleva
      imagenes, porque el almacenamiento es el costo real—, y un hueco gris en la vista previa no
      publicita nada. Va la SIGLA con el color del club, que es la identidad que la app ya usa cuando
      todavia no hay imagen.
    */
    assert.match(placa, /short_name/);
    // Y el color se valida antes de usarlo: un texto suelto como fondo de la placa se ve roto.
    assert.match(placa, /function colorDelClub\(/);
    assert.match(placa, /\^#\[0-9a-f\]\{3\}\$\|\^#\[0-9a-f\]\{6\}\$/i);

    /*
      NO PROMETE PLANTEL SI NO HAY. Un equipo vacio no se indexa —cualquier cuenta puede crear uno con
      cualquier nombre—, asi que la placa no puede decir "11 jugadores" si no hay ninguno: seria la
      misma clase de mentira que el precio que no se pudo leer.
    */
    assert.match(placa, /plantel\.length > 0 \?/);

    /*
      EL ROL VA TRADUCIDO, CON LA MISMA LISTA QUE LA FICHA.

      El defecto salio de MIRAR la placa publicada, no del codigo: en WhatsApp se leia
      "Millanez Maximo · player" —en ingles, en una app entera en castellano— mientras la ficha del
      mismo jugador decia "Jugador". Las dos partes eran correctas por separado, asi que ninguna prueba
      de texto lo veia: la placa usaba el rol crudo y la ficha tenia su propia lista.

      Ahora hay UNA lista, en `lib/team-public.ts`, y las dos la usan. Esta prueba es la que impide que
      vuelvan a separarse.
    */
    assert.match(placa, /etiquetaDeRol\(jugador\.role\)/);
    assert.doesNotMatch(placa, /· \$\{jugador\.role\}/);
    const publico = read("lib/team-public.ts");
    assert.match(publico, /export function etiquetaDeRol\(role: string \| null \| undefined\)/);
    assert.match(publico, /captain: "Capitan"/);
    // Y la ficha ya no tiene su propia copia de la lista.
    assert.match(read("app/e/[slug]/page.tsx"), /etiquetaDeRol\(jugador\.role\)/);
    assert.doesNotMatch(read("app/e/[slug]/page.tsx"), /ETIQUETA_ROL/);

    // Sin equipo igual devuelve una placa de marca: el robot que la pide (WhatsApp, Facebook, X) no
    // entiende de errores y, si recibe HTML roto, muestra el enlace pelado.
    assert.match(placa, /"Fulbito Arena"/);
    // Y si la conversion a webp falla, devuelve el PNG antes que dejar al robot sin imagen.
    assert.match(placa, /"content-type": "image\/png"/);

    /*
      X USA OTRA CONVENCION DE ARCHIVO. Sin `twitter-image` la placa no aparece en X: ya se midio en
      produccion con el torneo. Y re-exporta en vez de copiar, para no tener dos placas de la misma
      marca separandose en cuanto alguien toque una.
    */
    const twitter = read("app/e/[slug]/twitter-image.tsx");
    assert.match(twitter, /export \{ default \} from "\.\/opengraph-image"/);
    assert.match(twitter, /export const contentType = "image\/webp"/);

    /*
      Y LA TARJETA DE X ES LA GRANDE. La ficha del equipo era la unica de las paginas publicas que
      declaraba `summary` a secas: con eso X muestra la placa 1200x630 como miniatura cuadrada y
      recorta justo lo que importa —el nombre del equipo y la sigla—. Las otras ya usaban la grande
      (torneo, profe, cancha, invitacion). Se compara contra el codigo, sin comentarios.
    */
    const codigoPagina = read("app/e/[slug]/page.tsx").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.match(
      codigoPagina,
      /twitter: \{ card: "summary_large_image", title: titulo, description: descripcion \}/
    );

    /*
      Y NO declara `images` dentro de `openGraph`: la placa la aporta el archivo `opengraph-image.tsx`
      de la carpeta, y declarar imagenes aca la pisa. El enlace quedaria sin imagen y ninguna prueba lo
      notaria, que es exactamente la clase de error que ya paso en este proyecto.
    */
    assert.match(codigoPagina, /openGraph: \{ title: titulo, description: descripcion, type: "website" \}/);
    assert.doesNotMatch(codigoPagina, /openGraph:\s*\{[\s\S]{0,220}?images/);
  });

  it("el boton de compartir no decide el icono durante el dibujado: eso rompia toda la hidratacion", () => {
    /*
      MEDIDO CON LIGHTHOUSE CONTRA PRODUCCION EL 2026-10-05. En la ficha de equipo y en la de profe
      —y en NINGUNA otra pagina— aparecia en consola:

        Minified React error #418

      y en la categoria "buenas practicas": "Browser errors were logged to the console". #418 es un
      fallo de HIDRATACION: React descarta TODO el HTML que vino del servidor y lo vuelve a dibujar en
      el cliente.

      La causa era una sola linea de este boton, que elegia el icono dentro del dibujado con
      `typeof navigator !== "undefined" && typeof navigator.share === "function" ? <Share2/> : <Link2/>`.
      En el SERVIDOR no existe `navigator`, asi que salia el icono de enlace; en el CELULAR existe y
      `navigator.share` es una funcion, asi que el navegador ponia el de compartir. Los dos dibujados
      no coinciden — y por eso el error aparecia justo en las DOS paginas que montan este boton: ese
      es el enlace causal que permitio ubicarlo.

      Lo que se fija: que el primer dibujado no dependa de nada que exista solo en el navegador.
    */
    const boton = read("components/share-profile-button.tsx");
    assert.match(boton, /const \[comparteNativo, setComparteNativo\] = useState\(false\);/);
    assert.match(boton, /setComparteNativo\(typeof navigator !== "undefined" && typeof navigator\.share === "function"\)/);
    // El dibujado usa el ESTADO, no `navigator`.
    assert.match(boton, /copiado \? <Check size=\{17\} \/> : comparteNativo \? <Share2 size=\{17\} \/> : <Link2 size=\{17\} \/>/);
    // Y la forma vieja —`navigator` adentro del dibujado— no puede volver.
    assert.doesNotMatch(boton, /"function" \? <Share2 size=\{17\} \/> : <Link2 size=\{17\} \/>\}\s*\n\s*\{copiado \? "Enlace copiado"/);
  });

  it("las placas se precalientan: pedirlas despues del deploy es pedirlas siempre de nuevo", () => {
    /*
      MEDIDO EL 2026-10-05, Y ES LA RAZON DE ESTA RUTA.

      Pedir la placa como la pide WhatsApp, contra produccion:

        copia ya en el CDN ................. 0,21 s
        funcion despierta, sin copia ....... 0,80 s
        funcion dormida .................... 2,10 a 3,48 s

      Y el desglose de los 2,10-3,48 s, medido dibujando la placa en la misma maquina: el PRIMER
      dibujo de cada proceso tarda 1.550 ms y el segundo 192 ms. No es el dibujo, que es el mismo:
      es la preparacion de la tipografia de marca, que se paga una vez por proceso. Con poco
      trafico, casi todo pedido de WhatsApp es el primer pedido de su proceso.

      Y ADEMAS: cada publicacion VACIA la copia del CDN. Una placa pedida a las 16:42 volvio a dar
      `MISS` a las 16:56, despues de dos publicaciones. Por eso la salida no es subir un plazo de
      cache, que la publicacion borra igual: es que la copia YA ESTE hecha antes de que alguien
      comparta.

      Lo que se fija aca es de donde saca las paginas y que no pueda dispararse desde afuera.
    */
    const ruta = read("app/api/cron/calentar-placas/route.ts");

    // Es una ruta de cron: GET porque Vercel Cron pega con GET, y la puerta de siempre.
    assert.match(ruta, /export async function GET\(request: NextRequest\)/);
    assert.match(ruta, /export async function POST\(request: NextRequest\)/);
    assert.match(ruta, /const unauthorized = await authorizeCronRequest\(request\);/);
    assert.match(ruta, /if \(unauthorized\) return unauthorized;/);
    assert.match(ruta, /export const runtime = "nodejs"/);
    assert.match(ruta, /export const maxDuration = 60/);

    /*
      LAS PAGINAS SALEN DEL MAPA DEL SITIO, no de una consulta propia. El mapa ya sabe cuales son
      publicas con las reglas de cada ficha (profe verificado, cancha verificada, torneo activo y
      visible, equipo con plantel). Repetir esos filtros aca seria tener dos lugares diciendo lo
      mismo, y el dia que cambie uno el otro empieza a precalentar fichas que no existen.
    */
    assert.match(ruta, /\/sitemap\.xml/);
    assert.doesNotMatch(ruta, /commercial_status/);
    assert.doesNotMatch(ruta, /public_visibility/);
    assert.doesNotMatch(ruta, /from\("teams"\)/);

    /*
      PIDE LAS DOS PLACAS, PERO LA DE X SOLO SI EXISTE. La placa de X es OTRA direccion con su propia
      copia: sin pedirla, X queda frio aunque WhatsApp este caliente (medido antes con el torneo).

      Pero NO todos los tipos tienen una, y esto salio de reproducir la ruta entera contra produccion:
      24 de 66 pedidos fallaban, y eran exactamente los 24 profesores. La ficha del profe no tiene
      archivo `twitter-image`, asi que declara `twitter:image` apuntando a la MISMA direccion que
      `og:image` —que no termina en `/twitter-image`— y `/p/<slug>/twitter-image` responde 404. La
      ruta pedia igual esa direccion y juntaba 24 fallas por corrida, un error que no era tal y que
      ademas tapaba las fallas de verdad.
    */
    assert.match(ruta, /\/opengraph-image\$\{sufijos\.og\}/);
    assert.match(ruta, /if \(sufijos\.twitter !== null\) placas\.push\(/);
    assert.match(ruta, /Promise<\{ og: string; twitter: string \| null \} \| null>/);
    assert.match(ruta, /\.test\(twitter\) \? sufijoDe\(twitter\) : null/);

    // El sufijo se AVERIGUA en cada corrida, no se guarda: cambia cuando cambia el archivo de la
    // placa, y un sufijo viejo precalentaria una direccion que ya no existe.
    assert.match(ruta, /const sufijos = await sufijosDeUnaPagina\(delTipo\[0\]\);/);
    // Y las tres rutas que tienen placa estan todas: si falta una, esa ficha queda fria en silencio.
    assert.match(ruta, /const TIPOS_CON_PLACA = \["\/e\/", "\/t\/", "\/p\/"\];/);

    // Tiene tope de a cuantas pide a la vez y tope de cuantas direcciones, para no colgar la funcion.
    assert.match(ruta, /const A_LA_VEZ = 6;/);
    assert.match(ruta, /const TOPE_DIRECCIONES = 300;/);

    /*
      EL ORDEN ROTA EN CADA CORRIDA. Si una corrida se corta por tiempo, sin rotar se precalentarian
      siempre las mismas primeras placas y las ultimas no se precalentarian nunca. Y como las
      direcciones vienen agrupadas por tipo, lo que quedaria frio para siempre serian los profesores
      enteros: 24 de las 33 fichas.
    */
    assert.match(ruta, /const desde = Math\.floor\(Date\.now\(\) \/ 60000\) % Math\.max\(placas\.length, 1\);/);
    assert.match(ruta, /enTandas\(ordenadas, A_LA_VEZ/);

    // Y la corrida automatica esta declarada: una ruta que existe y nadie llama no precalienta nada.
    const vercel = JSON.parse(read("vercel.json").replace(/^\uFEFF/, ""));
    const cron = (vercel.crons || []).find((entrada) => entrada.path === "/api/cron/calentar-placas");
    assert.ok(cron, "falta la corrida de /api/cron/calentar-placas en vercel.json");
    /*
      UNA VEZ POR DIA, Y NO ES UNA ELECCION DE DISENO: LA CUENTA ES HOBBY.

      Vercel rechaza el DEPLOY ENTERO si un cron corre mas de una vez por dia. Paso el 2026-10-05:
      el commit que puso un cron cada quince minutos no se desplego nunca —Vercel no creo ni un
      deployment— y desde afuera eso se ve EXACTAMENTE igual que una ruta que no existe: la direccion
      da 404 y la version desplegada no se mueve. Se perdio media hora buscando el problema en el
      webhook de GitHub, cuando el motivo lo estaba diciendo Vercel al intentar desplegar a mano.

      Esta prueba fija las dos cosas: que el horario sea diario (si alguien lo cambia sin subir de
      plan, el deploy deja de salir y el sintoma enganya), y que el motivo quede escrito al lado.
    */
    /*
      Y LA PIEZA QUE HACE QUE LA COPIA YA ESTE: la ficha se calienta a si misma.

      La medicion que la justifica, contra produccion y con cronometro: copia ya hecha 0,21 s, funcion
      despierta dibujando 0,80 s, funcion dormida 2,10-3,48 s. Y el primer dibujo de cada proceso
      cuesta 1.550 ms contra 192 ms del segundo: es la preparacion de la tipografia de marca, que se
      paga una vez por proceso. Con poco trafico, casi todo pedido de WhatsApp es el primero de su
      proceso.

      Lo que esta prueba cuida es la DECISION que hace que esto sirva para cualquier equipo: la ficha
      NO arma la direccion de la placa. La LEE de su propio `og:image`, que Next ya escribio en su
      HTML con el sufijo que le corresponde. Armar la direccion a mano —con el slug del equipo— seria
      tener que saber de antemano que equipos existen, y el proximo equipo que se cree quedaria sin
      calentar. Leer la publicada funciona para el equipo que todavia no existe.
    */
    const calentar = read("components/calentar-vista-previa.tsx");
    assert.match(calentar, /^"use client";/);
    assert.match(calentar, /meta\[property="og:image"\]/);
    assert.match(calentar, /meta\[name="twitter:image"\]/);
    // Lee la direccion, no la arma: nada de slug, ni de tipo de ficha, ni del dominio del sitio.
    assert.doesNotMatch(calentar, /siteUrl|basePath|slug/);
    /*
      SI FALLA, NO AVISA. Es una mejora de velocidad, no algo que el usuario haya pedido: un cartel de
      error por no poder calentar una vista previa seria peor que la demora que evita.
    */
    assert.match(calentar, /\.catch\(\(\) => null\)/);
    // Y espera un momento antes de pedirla, para no pelearle el ancho de banda a la propia pagina.
    assert.match(calentar, /const ESPERA_ANTES_DE_CALENTAR_MS = 500;/);
    assert.match(calentar, /window\.setTimeout\(/);

    // Esta montada en las tres fichas que dibujan placa, y en la parte que SI se ve (no en los
    // estados de "no encontrado", que no publican ninguna placa).
    for (const ficha of ["app/e/[slug]/page.tsx", "app/t/[slug]/page.tsx", "app/p/[slug]/page.tsx"]) {
      assert.match(read(ficha), /<CalentarVistaPrevia \/>/, `${ficha} no monta CalentarVistaPrevia`);
    }

    /*
      Y NO ESTA EN EL LAYOUT RAIZ. Ponerlo ahi lo meteria tambien en la pantalla de transmision en
      vivo, que es el area protegida del proyecto: ahi no se agrega nada que no sea imprescindible.
      Ademas, las pantallas de la app no tienen `og:image` propio, asi que no habria nada que
      calentar.
    */
    assert.doesNotMatch(read("app/layout.tsx"), /CalentarVistaPrevia/);

    assert.equal(cron.schedule, "0 6 * * *");
    /*
      Se busca un TRAMO CORTO y no la frase entera, y esto ya me mordio una vez: escribi la
      verificacion con la oracion completa y fallo porque el comentario se envuelve en dos lineas
      —"la" queda al final de una y "cuenta es Hobby..." al principio de la siguiente—. La prueba
      estaba en rojo por como estaba ESCrito el comentario, no por lo que decia. Es la misma clase de
      prueba rigida que ya rompio otras dos veces en este proyecto.
    */
    assert.match(ruta, /Vercel RECHAZA EL DEPLOY ENTERO/);
  });
});

/*
 * EL ESTADO DE UNA INSCRIPCION: LO QUE ESCRIBE EL CODIGO TIENE QUE ESTAR PERMITIDO EN LA BASE.
 *
 * El 08/10/2026, revisando el lado de Supabase para la aceptacion de invitaciones paso a paso, aparecio que
 * `tournament_teams.status` era texto libre: cualquier valor entraba sin que nada lo frenara. La migracion
 * `20261008200000_desinscribir_un_equipo_y_status_valido.sql` le puso un CHECK con la lista corta.
 *
 * Una lista corta en la base y una lista larga en el codigo es una bomba de tiempo: el dia que alguien
 * escriba un estado nuevo, la inscripcion FALLA EN PRODUCCION con un error que no se entiende en el momento
 * -alguien apretando "inscribir", un 500, y nada que diga por que-. Esta prueba hace que eso falle ACA, antes
 * de desplegar: compara las dos listas.
 *
 * Y de paso fija lo otro que se arreglo en la misma migracion: que se pueda DESINSCRIBIR un equipo. Sin la
 * politica de DELETE la base ignora la orden en silencio -no da error, no borra, y la fila sigue ahi-, que es
 * el mismo defecto que ya habia aparecido con los amistosos. Con la aceptacion paso a paso ese silencio deja
 * de ser tolerable: el equipo se elige de una lista y el error se comete sin querer.
 */
describe("el estado de la inscripcion: la base y el codigo dicen lo mismo", () => {
  const archivo = readdirSync(join(root, "supabase", "migrations"))
    .filter((nombre) => nombre.includes("desinscribir_un_equipo_y_status_valido"))
    .sort()
    .pop();

  it("existe la migracion que valida el estado y permite desinscribir", () => {
    assert.ok(archivo, "no esta la migracion que valida tournament_teams.status");
  });

  it("todo estado que escribe el codigo esta permitido por el CHECK", () => {
    const migracion = read(join("supabase", "migrations", archivo));
    const permitidos = (migracion.match(/check \(status in \(([^)]+)\)\)/) ?? [])[1];
    assert.ok(permitidos, "la migracion no declara la lista de estados permitidos");
    const lista = [...permitidos.matchAll(/'([a-z_]+)'/g)].map(([, valor]) => valor);
    assert.ok(lista.includes("approved"), "el CHECK no permite 'approved', que es lo que escribe la app");

    /*
     * Se miran SOLO los objetos de inscripcion: los que llevan `team_id` y `status` juntos. Buscar
     * `status: "..."` en todo el archivo juntaria estados de otras tablas -pagos, solicitudes, revisiones- y
     * la prueba fallaria por cosas que no tienen nada que ver con la inscripcion.
     */
    const escribenInscripciones = ["app/api/tournament-teams/route.ts", "app/api/teams/route.ts"];
    const escritos = [];
    for (const ruta of escribenInscripciones) {
      for (const coincidencia of read(ruta).matchAll(/team_id:[^}]*?status:\s*"([a-z_]+)"/g)) {
        escritos.push({ ruta, estado: coincidencia[1] });
      }
    }
    assert.ok(escritos.length > 0, "no se encontro ninguna inscripcion escrita por el codigo: la prueba quedo ciega");
    const noPermitidos = escritos.filter(({ estado }) => !lista.includes(estado));
    assert.deepEqual(
      noPermitidos,
      [],
      `el codigo escribe estados que la base va a rechazar (agregalos al CHECK de la migracion): ${JSON.stringify(noPermitidos)}`
    );
  });

  it("la migracion se puede correr dos veces y la politica de borrado es la correcta", () => {
    /*
     * SE LE PREGUNTA AL SQL, NO A LOS COMENTARIOS.
     *
     * La migracion explica en sus propios comentarios el error que esta prueba vigila -que `tournaments` no
     * tiene `created_by`-, asi que preguntarle al archivo entero da un falso positivo: la prueba pasaria por
     * el comentario que describe el problema, aunque el SQL volviera a tenerlo. Se sacan los comentarios y se
     * pregunta solo por las sentencias.
     */
    const sql = read(join("supabase", "migrations", archivo))
      .split("\n")
      .filter((linea) => !linea.trim().startsWith("--"))
      .join("\n");

    assert.match(
      sql,
      /drop constraint if exists tournament_teams_status_valido/,
      "la migracion no quita el CHECK antes de crearlo: la segunda corrida fallaria"
    );
    assert.match(
      sql,
      /drop policy if exists "quien inscribe puede desinscribir su equipo"/,
      "la migracion no quita la politica antes de crearla: la segunda corrida fallaria"
    );
    assert.match(
      sql,
      /create policy "quien inscribe puede desinscribir su equipo"\s*\non public\.tournament_teams for delete\s*\nusing \(/,
      "no hay politica de DELETE sobre tournament_teams: la base seguiria ignorando la desinscripcion en silencio"
    );
    assert.match(sql, /app_private\.owns_team\(team_id\)/, "la politica de borrado no deja desinscribir al dueño del equipo");
    assert.match(
      sql,
      /app_private\.can_manage_tournament\(tournament_id\)/,
      "la politica de borrado no deja desinscribir a quien maneja el torneo"
    );
    assert.doesNotMatch(
      sql,
      /created_by/,
      "la politica volvio a escribir el creador a mano: `tournaments` no tiene `created_by`, es `organizer_id` (la base la rechaza entera)"
    );
  });
});

/*
 * BORRAR UN EQUIPO Y QUITAR A UN JUGADOR DEL PLANTEL: LA BASE Y EL BOTON MIRAN LO MISMO.
 *
 * El 09/10/2026 el dueño pidio lo unico que faltaba del ciclo de un equipo: poder EDITARLO y BORRARLO, y
 * poder sacar a un jugador del plantel. Hasta entonces, `teams` no tenia NINGUNA politica de DELETE.
 *
 * ESTO NO SE NOTA COMO UN ERROR, Y ES LO PELIGROSO. Sin la politica, Postgres ignora el borrado EN
 * SILENCIO: no da error, no borra, y la fila sigue ahi. El boton parece andar y no pasa nada. Es el mismo
 * defecto que ya aparecio con los amistosos (20261002120000) y con la desinscripcion de un torneo
 * (20261008200000). Por eso lo que se fija aca no es "hay un boton": es que la base PERMITA la baja, que
 * la politica use los ayudantes de siempre -no condiciones escritas a mano- y que se pueda correr dos veces.
 *
 * `team_members` ya tenia una politica de DELETE, pero solo para el dueno del equipo
 * (20260616093000). La migracion nueva la reemplaza por una que suma al cuerpo tecnico y al propio jugador.
 * Y de paso queda custodiado el error que ya se cometio una vez: `public.tournaments` NO tiene
 * `created_by` -el creador es `organizer_id`- y escribir `created_by` a mano hizo que la base rechazara
 * UNA MIGRACION ENTERA. Aca se pregunta por el SQL SIN comentarios, porque el comentario de la migracion
 * nombra el error que vigila y daria un falso positivo (ver la prueba hermana de `tournament_teams`).
 */
describe("borrar un equipo y quitar a un jugador: la base lo permite y el boton dice lo mismo", () => {
  const archivo = readdirSync(join(root, "supabase", "migrations"))
    .filter((nombre) => nombre.includes("borrar_equipo_y_quitar_jugador"))
    .sort()
    .pop();

  /* Se le pregunta al SQL, no a los comentarios. */
  const sql = archivo
    ? read(join("supabase", "migrations", archivo))
        .split("\n")
        .filter((linea) => !linea.trim().startsWith("--"))
        .join("\n")
    : "";

  it("existe la migracion que habilita borrar el equipo y quitar al jugador", () => {
    assert.ok(archivo, "no esta la migracion que habilita borrar un equipo y quitar a un jugador");
  });

  it("la base deja BORRAR un equipo, y solo a quien manda en el equipo", () => {
    assert.match(
      sql,
      /create policy "quien manda en el equipo puede borrarlo"\s*\non public\.teams for delete\s*\nusing \(/,
      "no hay politica de DELETE sobre teams: la base seguiria ignorando el borrado en silencio"
    );
    assert.match(sql, /app_private\.owns_team\(id\)/, "la politica no deja borrar al dueno del equipo");
    assert.match(sql, /app_private\.has_role\('admin'\)/, "la politica no deja borrar al admin");
  });

  it("la base deja QUITAR a un jugador, y usa quien dirige el equipo", () => {
    assert.match(
      sql,
      /create policy "quien maneja el equipo puede quitar a un jugador"\s*\non public\.team_members for delete\s*\nusing \(/,
      "no hay politica de DELETE sobre team_members: quitar a un jugador no haria nada"
    );
    assert.match(sql, /app_private\.puede_dirigir\(team_id\)/, "la baja no usa quien dirige el equipo");
    /* Y el propio jugador tiene que poder bajarse solo, si la ficha es suya. */
    assert.match(sql, /profile_id = auth\.uid\(\)/, "un jugador no puede bajarse su propia ficha");
  });

  it("la migracion se puede correr dos veces", () => {
    assert.match(
      sql,
      /drop policy if exists "quien manda en el equipo puede borrarlo" on public\.teams/,
      "la migracion no quita la politica de teams antes de crearla: la segunda corrida fallaria"
    );
    assert.match(
      sql,
      /drop policy if exists "quien maneja el equipo puede quitar a un jugador" on public\.team_members/,
      "la migracion no quita la politica de team_members antes de crearla: la segunda corrida fallaria"
    );
    assert.match(
      sql,
      /drop policy if exists "team owners can delete members" on public\.team_members/,
      "quedo la politica vieja de team_members: dos reglas de borrado diciendo lo mismo"
    );
  });

  it("no vuelve a escribir el creador de un torneo a mano", () => {
    assert.doesNotMatch(
      sql,
      /created_by/,
      "la migracion escribio el creador a mano: `tournaments` no tiene `created_by`, es `organizer_id` (la base la rechaza entera)"
    );
  });
});

describe("borrar y editar un equipo: el boton existe y no se cree lo que no paso", () => {
  it("la pieza vive en su propio archivo y la pantalla grande solo la monta", () => {
    const arena = read("components/arena-experience.tsx");
    assert.match(arena, /from "@\/components\/equipo-borrar-y-editar"/);
    assert.match(arena, /<EquipoBorrarYEditar data=\{data\} team=\{selectedTeam\} \/>/);
  });

  it("la pieza edita y borra por las rutas que comprueban el dueno", () => {
    const pieza = read("components/equipo-borrar-y-editar.tsx");
    assert.match(pieza, /\/api\/teams/);
    assert.match(pieza, /method: "PATCH"/);
    assert.match(pieza, /method: "DELETE"/);
    /* La baja dice QUE SE LLEVA PUESTO, con los numeros reales de la pantalla. */
    assert.match(pieza, /El plantel:/);
    assert.match(pieza, /Las inscripciones a torneos:/);
    assert.match(pieza, /Los amistosos que organizaste:/);
  });

  it("las rutas distinguen un rechazo de RLS de un guardado real", () => {
    const ruta = read("app/api/teams/route.ts");
    assert.match(ruta, /export async function PATCH\(request: NextRequest\)/);
    assert.match(ruta, /export async function DELETE\(request: NextRequest\)/);
    /* Un update/delete que no pasa la politica afecta CERO filas y NO da error: la unica forma de
       distinguirlo es pedir la fila de vuelta con `select` y mirar que haya vuelto. */
    assert.match(ruta, /\.delete\(\)\s*\n\s*\.eq\("id", teamId\)\s*\n\s*\.select\("id"\)/);
    assert.match(ruta, /\.update\(cambios\)\s*\n\s*\.eq\("id", teamId\)\s*\n\s*\.select\(/);
  });
});
