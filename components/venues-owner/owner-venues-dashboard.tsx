"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Eye,
  LoaderCircle,
  MapPinned,
  MessageCircle,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles
} from "lucide-react";
import { formatPaymentMoney, mergePaymentPlans, paymentStatusMeta } from "@/lib/payments";
import { prepararFotoParaSubir } from "@/lib/heic";
import { optimizeImageForUpload } from "@/lib/image-optimizer";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { AMENITIES, type AmenityKey } from "@/lib/venue-amenities";
import type { AccountEntitlement, ArenaVenue, BillingPlanCode, BillingPlanSetting, BillingPromotion, FieldMode, PaymentRequest } from "@/lib/types";
import {
  composeInternationalPhone,
  normalizeVenueSurfaces,
  primaryVenuePrice,
  southAmericanPhoneCountries,
  venueSurfaceOptions,
  venueSurfacesFromStored,
  type VenueSurfaceValue
} from "@/lib/venue-options";
import { getVenueHealth, isVenueProActive, latestVenueRequest } from "@/lib/venues/venue-health";

type OwnerDashboardUser = {
  id: string;
  email?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
};

type OwnerVenuesDashboardProps = {
  user: OwnerDashboardUser;
  venues: ArenaVenue[];
  requests: PaymentRequest[];
  entitlements: AccountEntitlement[];
  billingPlans: BillingPlanSetting[];
  billingPromotions: BillingPromotion[];
  /**
   * Los planes que ESTA cuenta ya uso, para que no se le vuelva a ofrecer la promo de primer mes
   * (09/10/2026). Lo calcula la pagina con `planesQueLaCuentaYaUso` sobre los beneficios y las
   * solicitudes de la cuenta; aca solo se pasa a `mergePaymentPlans`. Sin esto, el precio con
   * descuento se mostraba igual aunque el servidor ya no lo fuera a aplicar.
   */
  planesYaUsados?: BillingPlanCode[];
};

function diasIniciales(openHours?: string | null): string[] {
  const todos = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const t = (openHours ?? "").toLowerCase();
  if (t.includes("lun a vie")) return todos.slice(0, 5);
  if (t.includes("lun a s")) return todos.slice(0, 6);
  if (t.includes("y dom")) return ["Sáb", "Dom"];
  const lista = todos.filter((d) => t.includes(d.toLowerCase()));
  return lista.length ? lista : todos;
}

type OwnerSection = "resumen" | "perfil" | "precios" | "pro";

type SaveNotice = {
  tone: "ok" | "error";
  text: string;
};

const ownerSections: Array<{ id: OwnerSection; label: string }> = [
  { id: "resumen", label: "Resumen" },
  { id: "perfil", label: "Perfil" },
  { id: "precios", label: "Precios" },
  { id: "pro", label: "Pro" }
];

const proHref = "/app?subscription=featured_venue#pro";

function checkTargetSection(checkId: string): OwnerSection {
  if (checkId === "prices") return "precios";
  if (checkId === "pro" || checkId === "media") return "pro";
  return "perfil";
}

function paymentStatusLabel(status?: PaymentRequest["status"]) {
  if (!status) return "Sin pago iniciado";
  if (status === "checkout_pending") return "Pago iniciado";
  if (status === "pending_review") return "En revision";
  return paymentStatusMeta[status]?.label ?? status;
}

function formatLastUpdate(venue: ArenaVenue) {
  const updatedAt = (venue as ArenaVenue & { updated_at?: string | null }).updated_at;
  if (!updatedAt) return "Sin fecha";
  try {
    return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(updatedAt));
  } catch {
    return "Actualizada";
  }
}

function visiblePhone(venue: ArenaVenue) {
  return venue.phone || composeInternationalPhone(venue.phone_country_iso, venue.phone_national) || "";
}

function selectedCountryIso(venue: ArenaVenue) {
  const iso = String(venue.phone_country_iso || "AR").toUpperCase();
  return southAmericanPhoneCountries.some((country) => country.iso === iso) ? iso : "AR";
}

function readCurrentPrices(venue: ArenaVenue) {
  return venue.format_prices ?? {};
}

function buildVenuePayload(form: FormData, venue: ArenaVenue) {
  const currentModes = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const submittedModes = form.getAll("fieldMode");
  const fieldModes = submittedModes.length ? normalizeVenueSurfaces(submittedModes) : currentModes;
  const currentPrices = readCurrentPrices(venue);
  const formatPrices = fieldModes.reduce<Partial<Record<FieldMode, number>>>((prices, mode) => {
    const raw = form.get(`price_${mode}`);
    if (raw === null) {
      prices[mode] = Number(currentPrices[mode] || 0);
      return prices;
    }
    const value = Number(raw);
    prices[mode] = Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
    return prices;
  }, {});

  /*
   * EL PIN SE MANDA SOLO SI HAY PIN.
   *
   * Si el formulario no trae coordenadas, la clave no viaja y la ruta deja la ubicacion como estaba: un
   * guardado de precios no tiene por que borrar el pin. Al reves —mandar vacio para poder borrar— se
   * puede agregar el dia que haga falta; hoy el riesgo es perder el pin sin querer, no no poder sacarlo.
   */
  const pinLatitud = String(form.get("latitude") ?? "").trim();
  const pinLongitud = String(form.get("longitude") ?? "").trim();

  // Igual que el pin: si el formulario no trae foto nueva, las claves no viajan
  // y la ruta deja las fotos que ya estaban. Un guardado de precios no borra la portada.
  // Solo viaja si el dueno subio o cambio alguna foto: guardar el nombre no consume cupo.
  const galeriaRaw = String(form.get("galleryUrls") ?? "").trim();
  let galleryUrls: string[] | undefined;
  if (galeriaRaw) {
    try {
      const parsed = JSON.parse(galeriaRaw);
      if (Array.isArray(parsed)) {
        galleryUrls = parsed.filter((url): url is string => typeof url === "string").slice(0, 3);
      }
    } catch {
      galleryUrls = undefined;
    }
  }

  // Mismo criterio que las fotos: viaja por el formulario y solo si hay algo elegido.
  const amenitiesRaw = String(form.get("amenities") ?? "").trim();
  let amenities: string[] | undefined;
  if (amenitiesRaw) {
    try {
      const parsedAmenities = JSON.parse(amenitiesRaw);
      if (Array.isArray(parsedAmenities)) {
        amenities = parsedAmenities.filter((clave): clave is string => typeof clave === "string");
      }
    } catch {
      amenities = undefined;
    }
  }

  return {
    ...(pinLatitud && pinLongitud ? { latitude: Number(pinLatitud), longitude: Number(pinLongitud) } : {}),
    ...(galleryUrls && galleryUrls.length ? { galleryUrls } : {}),
    ...(amenities && amenities.length ? { amenities } : {}),
    address: String(form.get("address") ?? venue.address ?? ""),
    fieldModes,
    formatPrices,
    googleMapsUrl: String(form.get("googleMapsUrl") ?? venue.google_maps_url ?? ""),
    name: String(form.get("name") ?? venue.name ?? ""),
    neighborhood: String(form.get("neighborhood") ?? venue.neighborhood ?? ""),
    openHours: String(form.get("openHours") ?? venue.open_hours ?? ""),
    phoneCountryIso: String(form.get("phoneCountryIso") ?? venue.phone_country_iso ?? "AR"),
    phoneNational: String(form.get("phoneNational") ?? venue.phone_national ?? "")
  };
}

/*
 * EL PIN DE LA CANCHA, DESDE EL PANEL.
 *
 * POR QUE ESTE BLOQUE ES DISTINTO A LOS DEMAS CAMPOS
 *
 * Una cancha sin pin NO APARECE EN EL MAPA. No es una ficha incompleta: es una cancha que no existe para
 * el que busca por zona, y buscar por zona es como busca casi todo el mundo. Medido: las tres sedes
 * cargadas no tenían coordenadas, y el directorio no dibujaba un solo pin.
 *
 * POR QUE CON UN BOTON Y NO CON UN MAPA EMBEBIDO
 *
 * El mapa interactivo vive en el alta (`VenueLocationPicker`), donde el dueño esta CREANDO la sede y
 * tiene sentido arrastrar el pin. Aca el dueño viene a CORREGIR un dato que ya existe, muchas veces desde
 * su casa y no desde la cancha. Para eso alcanza con dos cosas: tomar la ubicacion del telefono cuando
 * esta parado en la cancha, o pegar el dato de donde lo tenga.
 *
 * Y hay una razon tecnica de peso: `maplibre-gl` pesa, y meterlo en esta pantalla haria que el panel de
 * gestion cargue el motor de mapas entero para mover un punto. Si algun dia hace falta el mapa aca, se
 * importa el mismo componente que usa el alta y listo; hoy no hace falta para resolver el problema.
 *
 * SE GUARDA COMO LOS DEMAS CAMPOS: los dos valores viajan ocultos en el mismo formulario y el boton
 * "Guardar" los persiste junto con el resto. Sin un segundo boton, que seria un segundo camino para el
 * mismo dato.
 */
function VenuePinField({ venue }: { venue: ArenaVenue }) {
  const [latitude, setLatitude] = useState<number | null>(venue.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(venue.longitude ?? null);
  const [status, setStatus] = useState<string | null>(null);

  const marcado = latitude !== null && longitude !== null;

  function marcarAqui() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("Este navegador no puede tomar la ubicacion. Podes pegar las coordenadas a mano.");
      return;
    }
    setStatus("Buscando tu ubicacion...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude);
        setLongitude(position.coords.longitude);
        setStatus("Pin marcado en donde estas parado. Toca Guardar para publicarlo.");
      },
      () => setStatus("No pudimos tomar tu ubicacion. Revisa los permisos del navegador, o pega las coordenadas."),
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }

  return (
    <div className={`venue-pin-field ${marcado ? "is-set" : ""}`}>
      <div className="venue-pin-field__head">
        <strong>Pin en el mapa</strong>
        <span>{marcado ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}` : "Sin marcar"}</span>
      </div>
      <p>
        Marca el punto exacto. Sin el pin, tu cancha no aparece en el mapa y el jugador no la encuentra por
        zona.
      </p>
      <div className="venue-pin-field__actions">
        <button onClick={marcarAqui} type="button">
          Estoy en la cancha
        </button>
        {marcado ? (
          <a
            href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`}
            rel="noreferrer"
            target="_blank"
          >
            Ver el pin
          </a>
        ) : null}
      </div>
      {status ? <small>{status}</small> : null}
      <input name="latitude" type="hidden" value={latitude === null ? "" : latitude} />
      <input name="longitude" type="hidden" value={longitude === null ? "" : longitude} />
    </div>
  );
}

export function OwnerVenuesDashboard({
  user,
  venues,
  requests,
  entitlements,
  billingPlans,
  billingPromotions,
  planesYaUsados
}: OwnerVenuesDashboardProps) {
  const [localVenues, setLocalVenues] = useState(venues);
  const [selectedVenueId, setSelectedVenueId] = useState(venues[0]?.id ?? "");
  const [activeSection, setActiveSection] = useState<OwnerSection>("resumen");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [fotos, setFotos] = useState<string[]>([]);
  const [fotosCambiadas, setFotosCambiadas] = useState(false);
  const [servicios, setServicios] = useState<AmenityKey[]>([]);

  /*
    EL DUENO TAMBIEN CAMBIA SUS FOTOS.

    Hasta hoy las fotos solo se podian tocar desde el panel de administracion: el dueno veia su cancha
    con una foto vieja y no tenia forma de reemplazarla. Ahora sube una foto desde "Perfil" y se generan
    los mismos derivados que usa el admin (cover para la ficha, card para la tarjeta), con el mismo
    puente HEIC y la misma compresion WebP. Se sube al instante, pero NO se publica hasta tocar
    "Guardar cambios": asi una foto elegida por error no sale a produccion sola.
  */
  async function subirFoto(file: File | undefined, indice: number) {
    if (!file) return;
    setSubiendoFoto(true);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const carpeta = user.id || "dueno";
      const base = `${carpeta}/${selectedVenue.id}-${Date.now().toString(36)}-${indice}`;

      const optimizada = await optimizeImageForUpload(await prepararFotoParaSubir(file), "venue_cover", null);
      const path = `${base}.webp`;
      const { error } = await supabase.storage.from("venue-photos").upload(path, optimizada, {
        cacheControl: "604800",
        contentType: "image/webp",
        upsert: false
      });
      if (error) throw error;
      const url = supabase.storage.from("venue-photos").getPublicUrl(path).data.publicUrl;

      // Se guardan contiguas: si alguien llena el slot 3 sin el 1, la foto pasa a ser la primera.
      setFotos((actuales) => {
        const siguiente = [...actuales];
        siguiente[indice] = url;
        return siguiente.filter(Boolean).slice(0, 3);
      });
      setFotosCambiadas(true);
      setNotice({ text: "Foto subida. Tocá Guardar cambios para publicarla.", tone: "ok" });
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : "No se pudo subir la foto.",
        tone: "error"
      });
    } finally {
      setSubiendoFoto(false);
    }
  }
  const selectedVenue = localVenues.find((venue) => venue.id === selectedVenueId) ?? localVenues[0] ?? null;

  useEffect(() => {
    const galeria = (selectedVenue?.gallery_urls ?? []) as string[];
    const base = [selectedVenue?.cover_url, selectedVenue?.hero_url, ...galeria].filter(Boolean) as string[];
    setFotos(Array.from(new Set(base)).slice(0, 3));
    setServicios(((selectedVenue?.amenities ?? []) as AmenityKey[]).filter(Boolean));
    setFotosCambiadas(false);
  }, [selectedVenue?.id, selectedVenue?.cover_url, selectedVenue?.hero_url, selectedVenue?.gallery_urls]);

  // Cupo de fotos: 3 cambios por mes calendario. El servidor vuelve a validarlo al guardar.
  const mesFotos = new Date().toISOString().slice(0, 7);
  const cambiosUsados =
    selectedVenue?.photo_quota_month === mesFotos ? selectedVenue?.photo_quota_used ?? 0 : 0;
  const cambiosRestantes = Math.max(0, 3 - cambiosUsados);
  /* El precio de Cancha Pro para ESTA cuenta: se pasa `planesYaUsados` para no ofrecer una promo ya usada. */
  const plan = useMemo(
    () => mergePaymentPlans(billingPlans, billingPromotions, { planesYaUsados }).find((item) => item.code === "featured_venue"),
    [billingPlans, billingPromotions, planesYaUsados]
  );
  const venueStats = useMemo(() => {
    const healths = localVenues.map((venue) => getVenueHealth(venue, entitlements, requests));
    const score = healths.length ? Math.round(healths.reduce((total, health) => total + health.score, 0) / healths.length) : 0;
    const activePro = localVenues.filter((venue) => isVenueProActive(venue, entitlements)).length;
    const pending = requests.filter((request) => request.status === "checkout_pending" || request.status === "pending_review").length;
    return { activePro, pending, score };
  }, [entitlements, localVenues, requests]);

  const selectedModes = selectedVenue ? venueSurfacesFromStored(selectedVenue.field_modes, selectedVenue.surface) : [];
  const selectedPrices = selectedVenue ? readCurrentPrices(selectedVenue) : {};
  const selectedHealth = selectedVenue ? getVenueHealth(selectedVenue, entitlements, requests) : null;
  const selectedRequest = selectedVenue ? latestVenueRequest(selectedVenue, requests) : null;
  const selectedPrice = selectedVenue ? primaryVenuePrice(selectedPrices, selectedModes) || selectedVenue.price_per_hour : 0;

  async function saveVenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedVenue) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/my/venues/${selectedVenue.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(buildVenuePayload(new FormData(event.currentTarget), selectedVenue))
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || "No se pudo guardar la cancha.");
      setLocalVenues((current) => current.map((venue) => venue.id === selectedVenue.id ? payload.venue as ArenaVenue : venue));
      setNotice({ tone: "ok", text: "Cambios guardados. La ficha pública ya queda actualizada." });
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "No se pudo guardar." });
    } finally {
      setBusy(false);
    }
  }

  if (!localVenues.length) {
    return (
      <main className="owner-venues-shell">
        <OwnerTopbar user={user} />
        <section className="owner-venues-empty owner-venues-empty--hero">
          <span>Mis canchas</span>
          <h1>Registra tu cancha y gestionela sin pedir acceso admin</h1>
          <p>El alta publica se inicia desde Fulbito. Despues esta pantalla muestra datos, precios, Maps, WhatsApp y estado Pro de tu sede.</p>
          <div>
            <a href="/app?start=venues">Registrar cancha</a>
            <a href="/app">Ver app</a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="owner-venues-shell">
      <OwnerTopbar user={user} />
      <section className="owner-venues-hero">
        <div>
          <span>Panel de canchas</span>
          <h1>Mis canchas</h1>
          <p>Cómo se ven, qué les falta y cómo se administran.</p>
        </div>
        <a href="/app?start=venues">
          <MapPinned size={17} />
          Agregar cancha
        </a>
      </section>

      {/*
        CUATRO TARJETAS PARA CUATRO NUMEROS (18/10/2026).

        Medido en el telefono: "Canchas cargadas", "Con Cancha Pro", "Ficha completa" y "Pagos en
        proceso" ocupaban una tarjeta cada una, casi media pantalla, antes de la primera cancha. Y no
        son datos que se consulten: son contexto. Nadie entra a esta pantalla a mirar "6"; entra a
        ver sus canchas.

        Ahora es una sola linea, del alto de un renglon, con los mismos cuatro datos. El porcentaje
        de ficha completa sigue siendo accionable, pero ya no compite con la lista.
      */}
      <section className="owner-venue-summary" aria-label="Estado general">
        <span><strong>{localVenues.length}</strong> {localVenues.length === 1 ? "cancha" : "canchas"}</span>
        <span><strong>{venueStats.activePro}</strong> con Pro</span>
        <span><strong>{venueStats.score}%</strong> completa</span>
        {venueStats.pending > 0 ? (
          <span><strong>{venueStats.pending}</strong> {venueStats.pending === 1 ? "pago en proceso" : "pagos en proceso"}</span>
        ) : null}
      </section>

      <section className="owner-venue-layout">
        <aside className="owner-venue-list" aria-label="Tus canchas">
          {localVenues.map((venue) => {
            const health = getVenueHealth(venue, entitlements, requests);
            const proActive = isVenueProActive(venue, entitlements);
            return (
              <button
                className={`owner-venue-select-card ${selectedVenue?.id === venue.id ? "is-active" : ""}`}
                key={venue.id}
                onClick={() => {
                  setSelectedVenueId(venue.id);
                  setActiveSection("resumen");
                  setNotice(null);
                }}
                type="button"
              >
                <span>{proActive ? "PRO" : `${health.score}%`}</span>
                <strong>{venue.name}</strong>
                <small>{venue.neighborhood || "Sin barrio"} - {formatLastUpdate(venue)}</small>
              </button>
            );
          })}
        </aside>

        {selectedVenue && selectedHealth ? (
          <section className="owner-venue-workspace">
            <div className="owner-venue-tabs" role="tablist" aria-label="Secciones de cancha">
              {ownerSections.map((section) => (
                <button
                  aria-selected={activeSection === section.id}
                  className={activeSection === section.id ? "is-active" : ""}
                  key={section.id}
                  onClick={() => {
                    setActiveSection(section.id);
                    setNotice(null);
                  }}
                  role="tab"
                  type="button"
                >
                  {section.label}
                </button>
              ))}
            </div>

            <header className="owner-venue-current">
              <div>
                <span>{selectedHealth.proActive ? "Cancha Pro activa" : selectedHealth.proPending ? "Pago en proceso" : "Ficha pública"}</span>
                <h2>{selectedVenue.name}</h2>
                <p>{selectedVenue.neighborhood || "Sin barrio"} {selectedPrice ? `- desde ${formatPaymentMoney(selectedPrice)}` : ""}</p>
              </div>
              {/*
                "VER FICHA" NO LLEVABA A LA FICHA (18/10/2026).

                El enlace decia "Ver ficha" y apuntaba a `/app?start=venues`, o sea al formulario de
                alta: el boton que promete mostrar como se ve la cancha abria la pantalla de crearla.
                Medido en el telefono, el href era literalmente ese.

                Ahora hay dos casos, y cada uno dice lo que hace:
                  - cancha verificada: "Ver ficha" abre su ficha publica de verdad;
                  - cancha en revision: la ficha todavia no existe para el publico, asi que el boton
                    lleva a completar el perfil y se llama por lo que hace.
              */}
              {selectedVenue.status === "verified" && selectedVenue.slug ? (
                <a href={`/v/${selectedVenue.slug}`} target="_blank" rel="noreferrer">
                  <Eye size={16} />
                  Ver ficha
                </a>
              ) : (
                <button onClick={() => setActiveSection("perfil")} type="button">
                  <Eye size={16} />
                  Completar ficha
                </button>
              )}
            </header>

            {activeSection === "resumen" ? (
              <section className="venue-health-card">
                <div className="venue-health-card__score">
                  <strong>{selectedHealth.score}%</strong>
                  <span>{selectedHealth.completed}/{selectedHealth.total} listo</span>
                </div>
                <div className="venue-health-card__body">
                  <span>Checklist predictivo</span>
                  <h3>Qué falta para vender mejor la cancha</h3>
                  <p>Fulbito prioriza lo que baja consultas repetidas: WhatsApp, Maps, precios, horarios y foto.</p>
                  {/*
                    LO QUE YA ESTA LISTO NO COMPITE CON LO QUE FALTA (18/10/2026).

                    Medido en el telefono: nueve filas identicas, cinco con un tilde y la palabra
                    "Listo", cuatro con la accion pendiente. Todas del mismo alto y el mismo peso, asi
                    que la pantalla no decia "te faltan cuatro cosas": decia "aca hay nueve cosas".
                    Habia que leer las nueve para descubrir cuales cuatro importan.

                    Ahora primero van las pendientes, que son las unicas sobre las que se puede
                    actuar, y las completadas quedan detras de un resumen plegado. El avance se sigue
                    leyendo -"5 de 9"- pero deja de ocupar el lugar de la tarea.
                  */}
                  <div className="venue-health-checks">
                    {selectedHealth.checks.filter((check) => !check.done).map((check) => (
                      <button
                        className={`venue-health-check is-${check.tone}`}
                        key={check.id}
                        onClick={() => setActiveSection(checkTargetSection(check.id))}
                        type="button"
                      >
                        <AlertTriangle size={17} />
                        <span>
                          <strong>{check.label}</strong>
                          <small>{check.action}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                  {selectedHealth.checks.some((check) => check.done) ? (
                    <details className="venue-health-done">
                      <summary>
                        Ya está listo ({selectedHealth.checks.filter((check) => check.done).length})
                      </summary>
                      <div className="venue-health-checks">
                        {selectedHealth.checks.filter((check) => check.done).map((check) => (
                          <div className="venue-health-check is-done" key={check.id}>
                            <CheckCircle2 size={17} />
                            <span>
                              <strong>{check.label}</strong>
                              <small>Listo</small>
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </div>
              </section>
            ) : null}

            {activeSection === "resumen" ? (
              <section className="venue-owner-quick-actions">
                <a href={selectedVenue.google_maps_url || "#"} aria-disabled={!selectedVenue.google_maps_url} target={selectedVenue.google_maps_url ? "_blank" : undefined} rel="noreferrer">
                  <MapPinned size={18} />
                  Abrir Maps
                </a>
                <a href={visiblePhone(selectedVenue) ? `https://wa.me/${visiblePhone(selectedVenue).replace(/[^\d]/g, "")}` : "#"} aria-disabled={!visiblePhone(selectedVenue)} target={visiblePhone(selectedVenue) ? "_blank" : undefined} rel="noreferrer">
                  <MessageCircle size={18} />
                  Probar WhatsApp
                </a>
                {/*
                  "ACTIVAR PRO" NO PUEDE APARECER SI YA ESTA -O YA SE PIDIO- (18/10/2026).

                  Medido: la cancha ya venia bonificada y el boton seguia invitando a activar Pro. Al
                  tocarlo no pasaba nada visible, porque el link caia en el onboarding -eso se
                  corrigio aparte, en `arena-experience`-. Pero el problema de fondo era el boton: un
                  estado no es una accion.

                  Tres estados, uno por fila:
                    - Pro activa: se muestra el estado, sin boton;
                    - pedido en revision: se muestra el estado, sin boton (no hay nada que hacer);
                    - sin pedido: ahi si, "Activar Pro".
                */}
                {isVenueProActive(selectedVenue, entitlements) ? (
                  <span className="venue-owner-pro-state">
                    <Sparkles size={18} />
                    Pro activa
                  </span>
                ) : requests.some((request) => request.target_type === "venue" && request.target_id === selectedVenue.id && (request.status === "pending_review" || request.status === "checkout_pending")) ? (
                  <span className="venue-owner-pro-state">
                    <Sparkles size={18} />
                    Pro en revisión
                  </span>
                ) : (
                  <a href={proHref}>
                    <Sparkles size={18} />
                    Activar Pro
                  </a>
                )}
              </section>
            ) : null}

            {activeSection === "perfil" || activeSection === "precios" ? (
              <form className="venue-owner-form" key={`${selectedVenue.id}-${activeSection}`} onSubmit={saveVenue}>
                {activeSection === "perfil" ? (
                  <section className="venue-owner-form-section">
                    <header>
                      <span>Fotos</span>
                      <h3>Hasta 3 fotos de la cancha</h3>
                      <p>La primera es la que abre tu tarjeta. Podés cambiarlas hasta 3 veces por mes.</p>
                    </header>

                    <div className="venue-owner-photo-grid">
                      {[0, 1, 2].map((indice) => {
                        const url = fotos[indice];
                        const bloqueado = subiendoFoto || cambiosRestantes === 0;
                        return (
                          <label
                            className={url ? "venue-owner-photo-slot is-filled" : "venue-owner-photo-slot"}
                            key={indice}
                          >
                            {url ? <img alt="" src={url} /> : <span className="venue-owner-photo-slot__n">{indice + 1}</span>}
                            <input
                              accept="image/*"
                              disabled={bloqueado}
                              onChange={(event) => {
                                void subirFoto(event.target.files?.[0], indice);
                                event.currentTarget.value = "";
                              }}
                              type="file"
                            />
                            <em>
                              <Camera size={13} />
                              {url ? "Cambiar" : "Agregar"}
                            </em>
                          </label>
                        );
                      })}
                    </div>

                    <p className={cambiosRestantes === 0 ? "venue-owner-quota is-empty" : "venue-owner-quota"}>
                      {cambiosRestantes === 0
                        ? "Ya usaste los 3 cambios de fotos de este mes."
                        : `Te quedan ${cambiosRestantes} ${cambiosRestantes === 1 ? "cambio" : "cambios"} este mes.`}
                    </p>

                    {fotosCambiadas ? (
                      <input name="galleryUrls" type="hidden" value={JSON.stringify(fotos)} />
                    ) : null}
                  </section>
                ) : null}

                {activeSection === "perfil" ? (
                  <section className="venue-owner-form-section">
                    <header>
                      <span>Servicios</span>
                      <h3>¿Qué ofrecés además de la cancha?</h3>
                      <p>Tocá los que tengas. Se muestran en tu ficha y en las placas que compartís.</p>
                    </header>
                    <div className="venue-owner-amenities">
                      {AMENITIES.map((item) => {
                        const activo = servicios.includes(item.key);
                        return (
                          <button
                            aria-pressed={activo}
                            className={activo ? "venue-owner-amenity is-on" : "venue-owner-amenity"}
                            key={item.key}
                            onClick={() =>
                              setServicios((prev) =>
                                activo ? prev.filter((clave) => clave !== item.key) : [...prev, item.key]
                              )
                            }
                            type="button"
                          >
                            <span aria-hidden="true">{item.icono}</span>
                            {item.label}
                          </button>
                        );
                      })}
                      <input name="amenities" type="hidden" value={JSON.stringify(servicios)} />
                    </div>
                  </section>
                ) : null}

                {activeSection === "perfil" ? (
                  <section className="venue-owner-form-section">
                    <header>
                      <span>Perfil publico</span>
                      <h3>Datos que ve el jugador</h3>
                      <p>Completar bien esto reduce preguntas y hace que la cancha se vea confiable.</p>
                    </header>
                    <div className="venue-owner-form-grid">
                      <label>
                        <span>Nombre de la cancha</span>
                        <input name="name" defaultValue={selectedVenue.name} maxLength={80} required />
                      </label>
                      <label>
                        <span>Barrio o zona</span>
                        <input name="neighborhood" defaultValue={selectedVenue.neighborhood} maxLength={80} required />
                      </label>
                      <label className="is-wide">
                        <span>Direccion</span>
                        <input name="address" defaultValue={selectedVenue.address ?? ""} maxLength={180} placeholder="Calle, numero y referencia" />
                <VenuePinField venue={selectedVenue} />
                      </label>
                      <label>
                        <span>Pais WhatsApp</span>
                        <select name="phoneCountryIso" defaultValue={selectedCountryIso(selectedVenue)}>
                          {southAmericanPhoneCountries.map((country) => (
                            <option key={country.iso} value={country.iso}>{country.name} {country.dialCode}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>WhatsApp</span>
                        <input name="phoneNational" defaultValue={selectedVenue.phone_national ?? ""} inputMode="tel" placeholder="Sin 0 ni guiones" />
                      </label>
                      <label className="is-wide">
                        <span>Google Maps</span>
                        <input name="googleMapsUrl" defaultValue={selectedVenue.google_maps_url ?? ""} placeholder="https://maps.app.goo.gl/..." />
                      </label>
                      <label className="is-wide">
                        <span>Horarios</span>
                        {/* Selector en lugar de texto libre: el dueno elige dias y horas, y el
                            turnero del jugador sale exactamente de aca. */}
                        <div
                          className="venue-owner-hours"
                          onChange={(event) => {
                            const form = (event.currentTarget as HTMLElement).closest("form");
                            if (!form) return;
                            const leer = (n: string) => (form.elements.namedItem(n) as HTMLSelectElement)?.value ?? "";
                            const oculto = form.elements.namedItem("openHours") as HTMLInputElement | null;
                            const marcados = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="openDia"]:checked')).map((i) => i.value);
                            if (oculto) oculto.value = `${marcados.join(", ")} ${leer("openDesde")} a ${leer("openHasta")}`;
                          }}
                        >
                          {/* Dias sueltos: lunes, miercoles y viernes es un horario valido, igual que
                              martes y jueves. Se guardan como lista y el turnero la entiende. */}
                          <div className="venue-owner-dias">
                            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((dia) => (
                              <label key={dia}>
                                <input
                                  defaultChecked={diasIniciales(selectedVenue.open_hours).includes(dia)}
                                  name="openDia"
                                  type="checkbox"
                                  value={dia}
                                />
                                <span>{dia}</span>
                              </label>
                            ))}
                          </div>
                          <select defaultValue={(selectedVenue.open_hours ?? "").match(/\b(\d{1,2})\b/)?.[1] ?? "18"} name="openDesde">
                            {Array.from({ length: 24 }, (_, h) => (
                              <option key={h} value={String(h).padStart(2, "0")}>{String(h).padStart(2, "0")}:00</option>
                            ))}
                          </select>
                          <select defaultValue={(selectedVenue.open_hours ?? "").match(/a\s*(\d{1,2})/)?.[1] ?? "00"} name="openHasta">
                            {Array.from({ length: 25 }, (_, h) => (
                              <option key={h} value={String(h).padStart(2, "0")}>{String(h).padStart(2, "0")}:00</option>
                            ))}
                          </select>
                          <input
                            defaultValue={selectedVenue.open_hours ?? "Lun a Dom 18 a 00"}
                            maxLength={180}
                            name="openHours"
                            type="hidden"
                          />
                        </div>
                      </label>
                    </div>
                  </section>
                ) : (
                  <section className="venue-owner-form-section">
                    <header>
                      <span>Formatos y precios</span>
                      <h3>Que se alquila y cuanto cuesta</h3>
                      <p>Mostra el precio antes del chat. Si no hay precio, el usuario abandona o pregunta de mas.</p>
                    </header>
                    <div className="venue-owner-price-grid">
                      {venueSurfaceOptions.map((option) => {
                        const checked = selectedModes.includes(option.value);
                        return (
                          <article key={option.value}>
                            <label className="venue-mode-toggle">
                              <input name="fieldMode" type="checkbox" value={option.value} defaultChecked={checked} />
                              <span>
                                <strong>{option.label}</strong>
                                <small>{option.detail}</small>
                              </span>
                            </label>
                            <label>
                              <span>Precio por hora</span>
                              <input
                                defaultValue={Number(selectedPrices[option.value] || (checked ? selectedVenue.price_per_hour : 0)) || ""}
                                inputMode="numeric"
                                min={0}
                                name={`price_${option.value}`}
                                placeholder="$"
                                type="number"
                              />
                            </label>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}
                <div className="venue-owner-actions">
                  <button disabled={busy} type="submit">
                    {busy ? <LoaderCircle className="button-spinner" size={16} /> : <Save size={16} />}
                    {busy ? "Guardando" : "Guardar cambios"}
                  </button>
                  {notice ? <p className={`is-${notice.tone}`}>{notice.text}</p> : null}
                </div>
              </form>
            ) : null}

            {activeSection === "pro" ? (
              <section className="venue-pro-benefits-card">
                <header>
                  <span>{selectedHealth.proActive ? "Activo" : selectedHealth.proPending ? "En proceso" : "Disponible"}</span>
                  <h3>Cancha Pro</h3>
                  <p>{plan?.description ?? "La cancha aparece destacada sin que Fulbito cobre alquileres ni reservas."}</p>
                </header>
                <div className="venue-pro-benefits-card__status">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>{paymentStatusLabel(selectedRequest?.status)}</strong>
                    <small>
                      {selectedRequest
                        ? `${selectedRequest.title} - ${Number(selectedRequest.amount) > 0 ? formatPaymentMoney(selectedRequest.amount) : "Bonificada"}`
                        : "Sin pago activo para esta cancha."}
                    </small>
                  </div>
                </div>
                <div className="venue-pro-benefits-list">
                  {(plan?.features.length ? plan.features : ["Mapa destacado", "Ficha partner", "Contacto visible"]).map((feature) => (
                    <span key={feature}><CheckCircle2 size={15} />{feature}</span>
                  ))}
                  <span><Camera size={15} />Fotos y presencia premium</span>
                  <span><ExternalLink size={15} />Link directo a Google Maps</span>
                </div>
                {/*
                  SI EL BENEFICIO ES BONIFICADO, NO HAY NADA QUE PAGAR.

                  Antes el boton de Mercado Pago aparecia siempre. En una cancha bonificada -precio 0,
                  beneficio ya aprobado- invitaba a "renovar" un beneficio que no se cobra: un boton que
                  lleva a una pasarela de pago por $0 es una promesa falsa, y ademas asusta al dueno.
                  Ahora, con importe 0, en su lugar va una linea de estado que explica por que no se paga.
                */}
                {(plan?.amount ?? 0) > 0 ? (
                  <a className="venue-pro-mercadopago-button" href={proHref}>
                    <img alt="" src="/brands/mercado-pago.svg" />
                    <span>{selectedHealth.proActive ? "Renovar con Mercado Pago" : selectedHealth.proPending ? "Continuar pago con Mercado Pago" : `Activar por ${formatPaymentMoney(plan?.amount ?? 0)}`}</span>
                  </a>
                ) : (
                  <p className="venue-pro-bonificada">
                    <ShieldCheck size={15} />
                    {selectedHealth.proActive
                      ? "Cancha bonificada: no se cobra renovación."
                      : "Sin precio configurado: no hay pago para hacer."}
                  </p>
                )}
              </section>
            ) : null}
          </section>
        ) : null}
      </section>
    </main>
  );
}

function OwnerTopbar({ user }: { user: OwnerDashboardUser }) {
  return (
    <header className="owner-venues-topbar">
      <a href="/">
        <ArrowLeft size={16} />
        Fulbito Arena
      </a>
      <div>
        {user.avatarUrl ? <img alt="" src={user.avatarUrl} /> : <span>{(user.name || user.email || "F").slice(0, 1)}</span>}
        <strong>{user.name || user.email || "Mi cuenta"}</strong>
      </div>
    </header>
  );
}
