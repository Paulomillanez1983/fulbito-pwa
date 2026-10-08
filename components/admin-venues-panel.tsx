"use client";

import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { AdminListControls, matchesAdminQuery, useAdminPager } from "@/components/admin-list-controls";
import { AdminVenueCard, AdminVenueRequestCard, AdminVenuesDashboard, frameForVenueDerivative } from "@/components/admin-venues-panel-parts";
import type { AdminProfile, AdminVenue, VenueFilter } from "@/lib/admin-venues";
import { isActiveVenueEntitlement } from "@/lib/admin-venues";
import { prepararFotoParaSubir } from "@/lib/heic";
import { optimizeImageForUpload, readImageFrameOptions, type ImageFrameOptions } from "@/lib/image-optimizer";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { AccountEntitlement, PaymentMessage, PaymentRequest } from "@/lib/types";
import {
  composeInternationalPhone,
  getPhoneCountry,
  normalizeVenuePhoneForCountry,
  normalizeVenueSurfaces,
  primaryVenuePrice,
  readVenueFormatPrices
} from "@/lib/venue-options";

type AdminVenueMediaSet = {
  coverUrl: string | null;
  logoUrl: string | null;
  markerUrl: string | null;
  cardUrl: string | null;
  heroUrl: string | null;
  frame: ImageFrameOptions | null;
};

export function AdminVenuesPanel({
  adminId,
  entitlements,
  profiles,
  requests: initialRequests,
  venues: initialVenues
}: {
  adminId: string;
  entitlements: AccountEntitlement[];
  profiles: AdminProfile[];
  requests: PaymentRequest[];
  venues: AdminVenue[];
}) {
  const [venues, setVenues] = useState(initialVenues);
  const [requests, setRequests] = useState(initialRequests);
  const [filter, setFilter] = useState<VenueFilter>("all");
  const [venueQuery, setVenueQuery] = useState("");
  const [requestQuery, setRequestQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const profileMap = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const proVenueIds = useMemo(() => new Set(entitlements
    .filter((entitlement) => entitlement.plan_code === "featured_venue" && entitlement.target_type === "venue" && entitlement.target_id && isActiveVenueEntitlement(entitlement))
    .map((entitlement) => entitlement.target_id as string)), [entitlements]);
  const pendingRequests = useMemo(() => requests.filter((request) => {
    if (request.status !== "pending_review") return false;
    const venue = request.target_id ? venues.find((item) => item.id === request.target_id) : null;
    const owner = profileMap.get(request.requester_id);
    return matchesAdminQuery(requestQuery, [
      request.title,
      request.plan_code,
      request.payer_note,
      request.proof_filename,
      owner?.display_name,
      venue?.name,
      venue?.neighborhood,
      venue?.address,
      venue?.phone
    ]);
  }), [profileMap, requestQuery, requests, venues]);
  const freeVenues = venues.filter((venue) => !proVenueIds.has(venue.id));
  const proVenues = venues.filter((venue) => proVenueIds.has(venue.id));
  const pendingVenues = venues.filter((venue) => ["pending", "pending_pro"].includes(venue.status));
  const filteredVenues = useMemo(() => venues.filter((venue) => {
    if (filter === "free") return !proVenueIds.has(venue.id);
    if (filter === "pro") return proVenueIds.has(venue.id);
    if (filter === "pending") return ["pending", "pending_pro"].includes(venue.status);
    return true;
  }).filter((venue) => {
    const owner = venue.owner_id ? profileMap.get(venue.owner_id) : null;
    return matchesAdminQuery(venueQuery, [
      venue.name,
      venue.neighborhood,
      venue.address,
      venue.phone,
      venue.status,
      owner?.display_name
    ]);
  }), [filter, profileMap, proVenueIds, venueQuery, venues]);
  const requestPager = useAdminPager(pendingRequests, 8);
  const venuePager = useAdminPager(filteredVenues, 12);

  function replaceVenue(next: AdminVenue) {
    setVenues((current) => current.map((venue) => venue.id === next.id ? next : venue));
  }

  function replaceRequest(next: PaymentRequest) {
    setRequests((current) => current.map((request) => request.id === next.id ? next : request));
  }

  async function uploadVenueDerivative(
    venue: AdminVenue,
    fileValue: File,
    preset: "venue_logo" | "venue_marker" | "venue_card" | "venue_cover",
    frameOptions: ImageFrameOptions | null | undefined,
    suffix: string
  ) {
    // La foto que sube el admin es la misma foto del telefono que sube el dueño, asi que pasa por el mismo
    // puente HEIC. Sin esto, el `accept="image/*"` del campo -que ya no filtra las fotos antes de elegirlas-
    // dejaria entrar un archivo que el decodificador no puede abrir.
    const optimized = await optimizeImageForUpload(await prepararFotoParaSubir(fileValue), preset, frameOptions);
    const supabase = createSupabaseBrowserClient();
    const path = `${adminId}/${venue.id}-${Date.now().toString(36)}-${suffix}.webp`;
    const { error } = await supabase.storage.from("venue-photos").upload(path, optimized, {
      cacheControl: "604800",
      contentType: "image/webp",
      upsert: false
    });
    if (error) throw error;
    return supabase.storage.from("venue-photos").getPublicUrl(path).data.publicUrl;
  }

  async function uploadCover(venue: AdminVenue, fileValue: FormDataEntryValue | null, frameOptions?: ImageFrameOptions | null): Promise<AdminVenueMediaSet> {
    if (!(fileValue instanceof File) || fileValue.size === 0) {
      return {
        coverUrl: venue.cover_url ?? null,
        logoUrl: venue.logo_url ?? null,
        markerUrl: venue.marker_url ?? null,
        cardUrl: venue.card_url ?? null,
        heroUrl: venue.hero_url ?? venue.cover_url ?? null,
        frame: venue.media_frame as ImageFrameOptions | null
      };
    }
    const logoUrl = await uploadVenueDerivative(venue, fileValue, "venue_logo", frameOptions, "logo");
    const markerUrl = await uploadVenueDerivative(venue, fileValue, "venue_marker", frameForVenueDerivative(frameOptions, "none"), "pin");
    const cardUrl = await uploadVenueDerivative(venue, fileValue, "venue_card", frameForVenueDerivative(frameOptions, "none"), "card");
    const heroUrl = await uploadVenueDerivative(venue, fileValue, "venue_cover", frameForVenueDerivative(frameOptions, "none"), "hero");
    return {
      coverUrl: heroUrl,
      logoUrl,
      markerUrl,
      cardUrl,
      heroUrl,
      frame: frameOptions ?? null
    };
  }

  async function updateVenue(event: FormEvent<HTMLFormElement>, venue: AdminVenue) {
    event.preventDefault();
    setNotice("");
    setBusyId(`venue-${venue.id}`);
    const form = new FormData(event.currentTarget);
    try {
      const mediaSet = await uploadCover(venue, form.get("coverFile"), readImageFrameOptions(form, "coverFile", { shape: "rounded" }));
      const supabase = createSupabaseBrowserClient();
      const selectedModes = normalizeVenueSurfaces(form.getAll("surface"));
      const formatPrices = readVenueFormatPrices(form, selectedModes);
      const phoneCountry = getPhoneCountry(String(form.get("phoneCountryIso") || venue.phone_country_iso || "AR"));
      const phoneNational = normalizeVenuePhoneForCountry(phoneCountry.iso, String(form.get("phoneNational") || ""));
      const { data, error } = await supabase
        .from("venues")
        .update({
          name: String(form.get("name") || venue.name).trim(),
          neighborhood: String(form.get("neighborhood") || "").trim() || "Barrio sin cargar",
          address: String(form.get("address") || "").trim() || null,
          phone: composeInternationalPhone(phoneCountry.iso, phoneNational),
          phone_country_iso: phoneCountry.iso,
          phone_country_code: phoneCountry.dialCode,
          phone_national: phoneNational || null,
          surface: selectedModes.join(","),
          field_modes: selectedModes,
          format_prices: formatPrices,
          price_per_hour: primaryVenuePrice(formatPrices, selectedModes),
          inscription_fee: Number(form.get("reserveFee") || 0),
          open_hours: String(form.get("openHours") || "").trim() || null,
          google_maps_url: String(form.get("googleMapsUrl") || "").trim() || null,
          verification_note: String(form.get("verificationNote") || "").trim() || null,
          status: String(form.get("status") || venue.status),
          cover_url: mediaSet.coverUrl,
          logo_url: mediaSet.logoUrl,
          marker_url: mediaSet.markerUrl,
          card_url: mediaSet.cardUrl,
          hero_url: mediaSet.heroUrl,
          media_frame: mediaSet.frame
        })
        .eq("id", venue.id)
        .select()
        .single();
      if (error) throw error;
      replaceVenue(data as AdminVenue);
      setNotice("Cancha actualizada. Los cambios ya impactan en mapa, ficha y publicidad.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar la cancha.");
    } finally {
      setBusyId("");
    }
  }

  async function openProof(request: PaymentRequest) {
    setNotice("");
    if (!request.proof_path && request.checkout_url) {
      window.open(request.checkout_url, "_blank", "noopener,noreferrer");
      return;
    }
    if (!request.proof_path) return setNotice("Esta solicitud no tiene comprobante adjunto.");
    setBusyId(`proof-${request.id}`);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.storage.from("payment-proofs").createSignedUrl(request.proof_path, 600);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo abrir el comprobante.");
    } finally {
      setBusyId("");
    }
  }

  async function reviewRequest(request: PaymentRequest, status: "approved" | "rejected") {
    setNotice("");
    setBusyId(`review-${request.id}`);
    try {
      const response = await fetch("/api/admin/payment-requests/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId: request.id,
          status,
          note: status === "approved" ? "Cancha Pro aprobada. Fulbito habilita visibilidad y gestion de foto." : "Cancha Pro rechazada."
        })
      });
      const result = (await response.json()) as { request?: PaymentRequest; message?: PaymentMessage; error?: string };
      if (!response.ok || !result.request) throw new Error(result.error || "No se pudo revisar la solicitud.");
      replaceRequest(result.request);
      if (status === "approved" && request.target_id) {
        const currentVenue = venues.find((venue) => venue.id === request.target_id);
        if (currentVenue) replaceVenue({ ...currentVenue, status: "verified" });
      }
      setNotice(status === "approved" ? "Cancha Pro aprobada. Ahora podes ajustar foto, precio y estado desde la ficha." : "Solicitud rechazada y usuario notificado.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo revisar la solicitud.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="admin-shell admin-venues-shell">
      <a className="admin-floating-app-link" href="/app">Ver app</a>
      <header className="admin-topbar admin-topbar--ops">
        <a className="admin-brand-link" href="/admin">
          <span className="admin-brand-mark">FA</span>
          <span>
            Fulbito Arena
            <small>Canchas</small>
          </span>
        </a>
      </header>

      <section className="admin-hero admin-hero--ops">
        <span>Alta de sedes</span>
        <h1>Gestión de canchas</h1>
        <p>La cancha gratis queda visible. Cancha Pro suma imagen, ficha y cartelera tras aprobar el pago.</p>
        <div className="admin-hero-actions">
          <a href="#solicitudes-cancha">Solicitudes Pro</a>
          <a href="#listado-canchas">Editar canchas</a>
          <a href="/admin/precios">Precios y promos</a>
          <a href="/admin/torneos">Panel torneos</a>
          <a href="/admin/publicidad">Cartelería LED</a>
        </div>
      </section>

      <AdminVenuesDashboard
        freeCount={freeVenues.length}
        pendingCount={pendingRequests.length}
        pendingVenueCount={pendingVenues.length}
        photoCount={venues.filter((venue) => venue.cover_url || venue.logo_url || venue.card_url || venue.hero_url).length}
        proCount={proVenues.length}
        totalCount={venues.length}
      />

      {notice ? <p className="admin-notice admin-advertising-notice" role="status">{notice}</p> : null}

      <section className="admin-review-panel admin-venue-requests" id="solicitudes-cancha">
        <header className="admin-review-toolbar">
          <div>
            <span>Cancha Pro</span>
            <h2>Comprobantes para destacar sedes</h2>
            <p>Al aprobar, la sede pasa a verificada. La duracion sale del plan o promo: mensual normal, 3 meses fundadores o renovacion con descuento.</p>
          </div>
        </header>
        <AdminListControls
          count={pendingRequests.length}
          label="solicitudes"
          onQueryChange={setRequestQuery}
          page={requestPager.page}
          placeholder="Buscar cancha, usuario o comprobante"
          query={requestQuery}
          setPage={requestPager.setPage}
          totalPages={requestPager.totalPages}
        />
        <section className="admin-payment-list">
          {requestPager.pageItems.length ? requestPager.pageItems.map((request) => {
            const venue = request.target_id ? venues.find((item) => item.id === request.target_id) : null;
            return (
              <AdminVenueRequestCard
                busyId={busyId}
                key={request.id}
                onOpenProof={openProof}
                onReviewRequest={reviewRequest}
                owner={profileMap.get(request.requester_id)}
                request={request}
                venue={venue}
              />
            );
          }) : (
            <article className="admin-empty">
              <ShieldCheck size={24} />
              <strong>No hay pagos de Cancha Pro pendientes.</strong>
              <span>Las canchas gratis no pasan por aprobación; aparecen en el listado de abajo.</span>
            </article>
          )}
        </section>
      </section>

      <section className="admin-review-panel admin-venues-list-panel" id="listado-canchas">
        <header className="admin-review-toolbar">
          <div>
            <span>Mapa y ficha pública</span>
            <h2>Listado de canchas</h2>
            <p>Editar acá impacta en el mapa, ficha de sede, consulta por WhatsApp y material publicitario de Cancha Pro.</p>
          </div>
        </header>
        <section className="admin-request-tabs admin-advertising-tabs" aria-label="Filtrar canchas">
          {[
            ["all", "Todas", venues.length],
            ["free", "Gratis", freeVenues.length],
            ["pro", "Pro", proVenues.length],
            ["pending", "Pendientes", pendingVenues.length]
          ].map(([value, label, count]) => (
            <button aria-pressed={filter === value} className={filter === value ? "is-active" : ""} key={value} onClick={() => setFilter(value as VenueFilter)} type="button">
              <span>{label}</span>
              <strong>{count}</strong>
            </button>
          ))}
        </section>

        <AdminListControls
          count={filteredVenues.length}
          label="canchas"
          onQueryChange={setVenueQuery}
          page={venuePager.page}
          placeholder="Buscar cancha, barrio, WhatsApp o dueno"
          query={venueQuery}
          setPage={venuePager.setPage}
          totalPages={venuePager.totalPages}
        />
        <section className="admin-venue-grid">
          {venuePager.pageItems.map((venue) => {
            const isPro = proVenueIds.has(venue.id);
            const owner = venue.owner_id ? profileMap.get(venue.owner_id) : null;
            const busy = busyId === `venue-${venue.id}`;
            return (
              <AdminVenueCard
                busy={busy}
                isPro={isPro}
                key={venue.id}
                onUpdateVenue={updateVenue}
                owner={owner}
                venue={venue}
              />
            );
          })}
        </section>
      </section>
    </main>
  );
}
