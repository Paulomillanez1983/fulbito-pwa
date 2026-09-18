"use client";

import { FormEvent, useMemo, useState } from "react";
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
import type { AccountEntitlement, ArenaVenue, BillingPlanSetting, BillingPromotion, FieldMode, PaymentRequest } from "@/lib/types";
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
};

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

  return {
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

export function OwnerVenuesDashboard({
  user,
  venues,
  requests,
  entitlements,
  billingPlans,
  billingPromotions
}: OwnerVenuesDashboardProps) {
  const [localVenues, setLocalVenues] = useState(venues);
  const [selectedVenueId, setSelectedVenueId] = useState(venues[0]?.id ?? "");
  const [activeSection, setActiveSection] = useState<OwnerSection>("resumen");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const selectedVenue = localVenues.find((venue) => venue.id === selectedVenueId) ?? localVenues[0] ?? null;
  const plan = useMemo(() => mergePaymentPlans(billingPlans, billingPromotions).find((item) => item.code === "featured_venue"), [billingPlans, billingPromotions]);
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
      setNotice({ tone: "ok", text: "Cambios guardados. La ficha publica ya queda actualizada." });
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
          <p>Datos publicos, precios, Maps, WhatsApp y estado Pro en una vista pensada para mobile.</p>
        </div>
        <a href="/app?start=venues">
          <MapPinned size={17} />
          Sumar cancha
        </a>
      </section>

      <section className="owner-venue-summary-grid" aria-label="Estado general">
        <article>
          <MapPinned size={18} />
          <strong>{localVenues.length}</strong>
          <span>Canchas cargadas</span>
        </article>
        <article>
          <BadgeCheck size={18} />
          <strong>{venueStats.activePro}</strong>
          <span>Con Cancha Pro</span>
        </article>
        <article>
          <SlidersHorizontal size={18} />
          <strong>{venueStats.score}%</strong>
          <span>Ficha completa</span>
        </article>
        <article>
          <Clock3 size={18} />
          <strong>{venueStats.pending}</strong>
          <span>Pagos en proceso</span>
        </article>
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
                <span>{selectedHealth.proActive ? "Cancha Pro activa" : selectedHealth.proPending ? "Pago en proceso" : "Ficha publica"}</span>
                <h2>{selectedVenue.name}</h2>
                <p>{selectedVenue.neighborhood || "Sin barrio"} {selectedPrice ? `- desde ${formatPaymentMoney(selectedPrice)}` : ""}</p>
              </div>
              <a href="/app?start=venues" target="_blank" rel="noreferrer">
                <Eye size={16} />
                Ver ficha
              </a>
            </header>

            {activeSection === "resumen" ? (
              <section className="venue-health-card">
                <div className="venue-health-card__score">
                  <strong>{selectedHealth.score}%</strong>
                  <span>{selectedHealth.completed}/{selectedHealth.total} listo</span>
                </div>
                <div className="venue-health-card__body">
                  <span>Checklist predictivo</span>
                  <h3>Que falta para vender mejor la cancha</h3>
                  <p>Fulbito prioriza lo que baja consultas repetidas: WhatsApp, Maps, precios, horarios y foto.</p>
                  <div className="venue-health-checks">
                    {selectedHealth.checks.map((check) => (
                      <button
                        className={`venue-health-check ${check.done ? "is-done" : `is-${check.tone}`}`}
                        key={check.id}
                        onClick={() => setActiveSection(checkTargetSection(check.id))}
                        type="button"
                      >
                        {check.done ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                        <span>
                          <strong>{check.label}</strong>
                          <small>{check.done ? "Listo" : check.action}</small>
                        </span>
                      </button>
                    ))}
                  </div>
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
                <a href={proHref}>
                  <Sparkles size={18} />
                  Activar Pro
                </a>
              </section>
            ) : null}

            {activeSection === "perfil" || activeSection === "precios" ? (
              <form className="venue-owner-form" key={`${selectedVenue.id}-${activeSection}`} onSubmit={saveVenue}>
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
                        <input name="openHours" defaultValue={selectedVenue.open_hours ?? ""} placeholder="Lun a dom 18 a 00" maxLength={180} />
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
                    <small>{selectedRequest ? `${selectedRequest.title} - ${formatPaymentMoney(selectedRequest.amount)}` : "Sin pago activo para esta cancha."}</small>
                  </div>
                </div>
                <div className="venue-pro-benefits-list">
                  {(plan?.features.length ? plan.features : ["Mapa destacado", "Ficha partner", "Contacto visible"]).map((feature) => (
                    <span key={feature}><CheckCircle2 size={15} />{feature}</span>
                  ))}
                  <span><Camera size={15} />Fotos y presencia premium</span>
                  <span><ExternalLink size={15} />Link directo a Google Maps</span>
                </div>
                <a className="venue-pro-mercadopago-button" href={proHref}>
                  <img alt="" src="/brands/mercado-pago.svg" />
                  <span>{selectedHealth.proActive ? "Renovar con Mercado Pago" : selectedHealth.proPending ? "Continuar pago con Mercado Pago" : `Activar por ${formatPaymentMoney(plan?.amount ?? 0)}`}</span>
                </a>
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
