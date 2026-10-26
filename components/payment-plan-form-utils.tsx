"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Banknote, CheckCircle2, ChevronDown, Clipboard, CreditCard, Upload } from "lucide-react";
import { FrameHiddenInputs, ImageFrameTuner, defaultImageFrame, framePreviewStyle } from "@/components/image-frame-controls";
import type { ImageFrameDraft } from "@/components/image-frame-controls";
import { MercadoPagoBrandMark } from "@/components/mercadopago-payment-ui";
import { hasAllowedAdminAccess, isAllowedAdminEmail } from "@/lib/admin-access";
import { optimizeImageForUpload, readImageFrameOptions, type ImageFrameOptions, type UploadImagePreset } from "@/lib/image-optimizer";
import { formatPaymentMoney, paymentAccount } from "@/lib/payments";
import { prepararFotoParaSubir } from "@/lib/heic";
import { describirArchivo, prepararImagenParaSubir } from "@/lib/photo-upload";
import { subirArchivo, urlPublica } from "@/lib/almacenamiento";
import type { PaymentPlan, PaymentTargetType } from "@/lib/payments";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { MODELOS_DE_TORNEO } from "@/lib/tournament-models";
import type { AccountEntitlement, ArenaData, ArenaTournament, PaymentMessage, PaymentRequest, TournamentFormat } from "@/lib/types";
import { getPhoneCountry, southAmericanPhoneCountries } from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso } from "@/lib/venue-options";

export const tournamentFormatOptions: Array<{ value: TournamentFormat; label: string; note: string }> = [
  { value: "league", label: "Liga por fechas", note: "Apertura todos contra todos con tabla general" },
  { value: "world_cup", label: "Zonas + eliminatorias", note: "Ideal para Mundial barrial" },
  { value: "knockout", label: "Eliminacion directa", note: "Llave rapida hasta la final" }
];

// Mercado Pago queda integrado, pero no se habilita al publico hasta cerrar pruebas productivas.
const mercadoPagoPublicCheckoutEnabled = process.env.NEXT_PUBLIC_ENABLE_MERCADOPAGO === "ready";
const mercadoPagoInternalCheckoutEnabled = process.env.NEXT_PUBLIC_MERCADOPAGO_INTERNAL_TEST === "ready";
/*
 * LA ELECCION ES UN ESTADO PROPIO, Y ESO ES EL PEDIDO (08/10/2026).
 *
 * El tipo tenia dos valores y los formularios arrancaban en "manual": la transferencia venia elegida
 * sola y Mercado Pago aparecia AL LADO, en la misma pantalla. El dueno pidio lo contrario con estas
 * palabras: "El pago es unicamente por Mercado Pago o transferencia, pero no tienen que estar los dos.
 * Tenemos que darle dos caminos para elegir, como un paso a paso".
 *
 * Por eso el tipo suma el estado VACIO: "" es "todavia no eligio", y es lo que hace que exista una
 * pantalla de eleccion de verdad en vez de un valor por defecto que nadie decidio. Los formularios que
 * todavia no se mudaron a esa pantalla siguen arrancando en "manual" y no cambian ninguna logica.
 */
export type PaymentMethod = "" | "manual" | "mercadopago_checkout";
const mercadoPagoCheckoutStorageKey = "fulbito:mercadopago:checkout";

export function canUseMercadoPagoCheckout(_billingPeriod: "monthly" | "annual", user?: ArenaData["user"]) {
  if (mercadoPagoPublicCheckoutEnabled) return true;
  return isAllowedAdminEmail(user?.email) || hasAllowedAdminAccess(user?.roles ?? [], user?.email);
}

export const tournamentFormatLabels: Record<TournamentFormat, string> = {
  league: "Liga por fechas",
  world_cup: "Zonas + eliminatorias",
  knockout: "Eliminacion directa"
};

function isMobileShareRuntime() {
  if (typeof navigator === "undefined") return false;
  const userAgent = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);
}

function whatsappShareHref(text: string) {
  const encoded = encodeURIComponent(text);
  return isMobileShareRuntime() ? `whatsapp://send?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function formatPromoDate(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "2027";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${months[date.getUTCMonth()] ?? "mes"} ${date.getUTCFullYear()}`;
}

export function venueHadProBefore(data: ArenaData, venueId: string) {
  if (!venueId) return false;
  return data.entitlements.some((entitlement) => (
    entitlement.plan_code === "featured_venue" &&
    entitlement.target_type === "venue" &&
    entitlement.target_id === venueId
  )) || data.paymentRequests.some((request) => (
    request.plan_code === "featured_venue" &&
    request.target_type === "venue" &&
    request.target_id === venueId &&
    request.status === "approved"
  ));
}

export function venueRenewalPlan(plan: PaymentPlan): PaymentPlan {
  const renewalDiscount = plan.promotion?.renewalDiscountPercent ?? null;
  if (!renewalDiscount || renewalDiscount <= 0) return plan;
  const baseAmount = plan.regularAmount ?? plan.amount;
  const amount = Math.max(0, Math.round(baseAmount * (1 - Math.min(100, renewalDiscount) / 100)));
  return {
    ...plan,
    amount,
    regularAmount: baseAmount,
    promotion: plan.promotion ? {
      ...plan.promotion,
      badge: `${renewalDiscount}% OFF renovacion`,
      title: "Renovacion Cancha Pro",
      discountValue: renewalDiscount,
      freeMonths: 0,
      audience: "renewals"
    } : undefined
  };
}

export function annualPaymentPlan(plan: PaymentPlan): PaymentPlan {
  const monthlyAmount = Math.max(0, Math.round(plan.amount));
  if (monthlyAmount <= 0) return plan;
  return {
    ...plan,
    amount: monthlyAmount * 11,
    regularAmount: monthlyAmount * 12
  };
}

export function annualVenuePlan(plan: PaymentPlan): PaymentPlan {
  return annualPaymentPlan(plan);
}

type TournamentTeamCountOption = {
  value: number;
  label: string;
  detail: string;
};

export function getLeagueRoundCount(teamCount: number) {
  return teamCount % 2 === 0 ? teamCount - 1 : teamCount;
}

export function getLeagueMatchesPerRound(teamCount: number) {
  return Math.floor(teamCount / 2);
}

export function getLeagueTotalMatches(teamCount: number) {
  return Math.round((teamCount * (teamCount - 1)) / 2);
}

export function describeLeagueTeamCount(teamCount: number) {
  const rounds = getLeagueRoundCount(teamCount);
  const matchesPerRound = getLeagueMatchesPerRound(teamCount);
  const totalMatches = getLeagueTotalMatches(teamCount);
  const freeDateNote = teamCount % 2 === 0 ? "" : " 1 equipo queda libre por fecha.";
  return `${rounds} fechas. ${matchesPerRound} partidos por fecha, ${totalMatches} partidos totales.${freeDateNote} Todos contra todos, tabla general y campeon por puntos.`;
}

export const tournamentTeamCountOptions: Record<TournamentFormat, TournamentTeamCountOption[]> = {
  league: Array.from({ length: 29 }, (_, index) => {
    const value = index + 4;
    return { value, label: String(value), detail: describeLeagueTeamCount(value) };
  }),
  /*
    LAS CANTIDADES DE LA COPA SALEN DE COMO SE JUEGA EN LA REGION, no de la cuenta comoda de 4.

    Hasta ahora solo habia 8, 16 y 32 (todas multiplos de 4), asi que el organizador que tenia 12 o 18
    equipos no podia armar su torneo como se arma de verdad. Se agregan los dos tamaños que la practica
    sostiene:
      - 12 -> 3 zonas de 4 (formato clasico de copa sudamericana).
      - 18 -> 3 zonas de 6, tal como las Eliminatorias de CONCACAF.
    - 24 -> 6 zonas de 4: pasan 12 equipos y los 4 MEJORES TERCEROS, con cuadro de 16. Es el formato del
      Mundial de 1986 a 1994, y ya esta implementado (ver getBestThirdCount y advanceTournamentBracket).
  */
  world_cup: [
    { value: 8, label: "8", detail: "2 zonas de 4. Pasan 2 por zona y arranca en semifinales." },
    { value: 12, label: "12", detail: "3 zonas de 4. Pasan 2 por zona." },
    { value: 16, label: "16", detail: "4 zonas de 4. Pasan 2 por zona y arranca en cuartos." },
    { value: 18, label: "18", detail: "3 zonas de 6. Pasan 2 por zona, como las Eliminatorias de CONCACAF." },
    { value: 24, label: "24", detail: "6 zonas de 4. Pasan 2 por zona y los 4 mejores terceros." },
    { value: 32, label: "32", detail: "8 zonas de 4. Pasan 2 por zona y arranca en octavos." }
  ],
  knockout: [
    { value: 4, label: "4", detail: "Llave directa desde semifinales." },
    { value: 8, label: "8", detail: "Llave directa desde cuartos." },
    { value: 16, label: "16", detail: "Llave directa desde octavos." },
    { value: 32, label: "32", detail: "Llave directa desde dieciseisavos." }
  ]
};

export function getTournamentTeamCountOptions(format: TournamentFormat) {
  return tournamentTeamCountOptions[format] ?? tournamentTeamCountOptions.world_cup;
}

export function getDefaultMaxTeams(format: TournamentFormat) {
  return format === "league" ? 8 : 16;
}

/*
 * LOS MODELOS CON NOMBRE, PARA LA PANTALLA DE CREACION.
 *
 * El organizador no tiene por que saber que existe algo llamado "world_cup". Elige un modelo que se
 * llama como se llama en el futbol de verdad, y el modelo fija el formato y RECORTA las cantidades de
 * equipos que tienen sentido para el. Asi nadie arma sin querer una liga de 30 equipos cuando tenia 6
 * colegios, que es justo el error que hace que una liga de barrio no se pueda jugar.
 *
 * Los modelos viven en `lib/tournament-models.ts` (datos, con sus pruebas). Aca solo se exponen.
 */
export const modelosDeTorneo = MODELOS_DE_TORNEO;

export function getModeloPorId(modelId: string) {
  return MODELOS_DE_TORNEO.find((modelo) => modelo.id === modelId) ?? null;
}

export function getModelosDelFormato(format: TournamentFormat) {
  return MODELOS_DE_TORNEO.filter((modelo) => modelo.formato === format);
}

export function getCantidadesDeModelo(modelId: string): TournamentTeamCountOption[] {
  const modelo = getModeloPorId(modelId);
  if (!modelo) return [];
  return getTournamentTeamCountOptions(modelo.formato).filter((option) => modelo.tamanos.includes(option.value));
}

export const weekdayOptions = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mie" },
  { value: 4, label: "Jue" },
  { value: 5, label: "Vie" },
  { value: 6, label: "Sab" },
  { value: 0, label: "Dom" }
];

export function shortTime(value?: string | null) {
  return value ? value.slice(0, 5) : "";
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function FlagCountrySelect({
  name,
  value,
  onChange
}: {
  name: string;
  value: SouthAmericanPhoneCountryIso;
  onChange: (value: SouthAmericanPhoneCountryIso) => void;
}) {
  const selected = getPhoneCountry(value);
  return (
    <label className="flag-country-select" title={`${selected.name} ${selected.dialCode}`}>
      <span>{selected.flag}</span>
      <select aria-label={`Pais del WhatsApp: ${selected.name}`} name={name} value={selected.iso} onChange={(event) => onChange(event.target.value as SouthAmericanPhoneCountryIso)}>
        {southAmericanPhoneCountries.map((country) => <option key={country.iso} value={country.iso}>{country.flag}</option>)}
      </select>
    </label>
  );
}

async function optimizeProofFile(file: File) {
  if (file.type === "application/pdf" || !file.type.startsWith("image/")) return file;
  /*
   * EL COMPROBANTE TAMBIEN ES UNA FOTO DEL TELEFONO, Y AHORA TAMBIEN ES ELEGIBLE.
   *
   * Este campo filtraba igual que la portada del torneo -lista de tres formatos-, asi que una HEIC no se
   * podia ni elegir. Al abrirlo con `image/*`, que es lo correcto, esta ruta EMPIEZA a recibir HEIC: sin el
   * puente, el comprobante fallaba con "The source image cannot be decoded" -el mismo defecto de siempre,
   * mudado de campo-. Abrir el selector y no arreglar la subida no arregla nada: son la misma cosa.
   */
  return optimizeImageForUpload(await prepararFotoParaSubir(file), "payment_proof");
}

async function uploadProof(userId: string, fileValue: FormDataEntryValue | null) {
  if (!(fileValue instanceof File) || fileValue.size === 0) throw new Error("Adjunta el comprobante de transferencia.");
  const supabase = createSupabaseBrowserClient();
  const optimizedProof = await optimizeProofFile(fileValue);
  const extension = optimizedProof.type === "application/pdf" ? "pdf" : optimizedProof.type === "image/webp" ? "webp" : optimizedProof.name.split(".").pop()?.toLowerCase() || "jpg";
  const proofPath = `${userId}/${Date.now().toString(36)}-${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("payment-proofs").upload(proofPath, optimizedProof, {
    cacheControl: "3600",
    contentType: optimizedProof.type || undefined,
    upsert: false
  });
  if (error) throw error;
  return { proofPath, proofFilename: fileValue.name };
}

export type VenuePaymentMediaSet = {
  logoUrl: string | null;
  markerUrl: string | null;
  cardUrl: string | null;
  heroUrl: string | null;
  frame: ImageFrameOptions | null;
};

export function frameForDerivative(frameOptions: ImageFrameOptions | null | undefined, shape: ImageFrameOptions["shape"] = "none") {
  return { ...(frameOptions ?? {}), shape };
}

export async function uploadVenueDerivative(
  userId: string,
  venueId: string,
  fileValue: FormDataEntryValue | null,
  preset: UploadImagePreset,
  frameOptions: ImageFrameOptions | null | undefined,
  suffix: string
) {
  if (!(fileValue instanceof File) || fileValue.size === 0) return null;
  const supabase = createSupabaseBrowserClient();
  /*
   * LA FOTO DE LA CANCHA PASA POR EL MISMO PUENTE, y no por repetir codigo: es la misma foto del telefono.
   * Sin esto, abrir el selector a `image/*` dejaba la cancha sin poder subirse, porque el HEIC llegaba
   * crudo al decodificador. La conversion va en el punto por el que entra el archivo.
   */
  const optimized = await optimizeImageForUpload(await prepararFotoParaSubir(fileValue), preset, frameOptions);
  const extension = optimized.type === "image/webp" ? "webp" : optimized.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${userId}/${venueId}-${Date.now().toString(36)}-${crypto.randomUUID()}-${suffix}.${extension}`;
  const { error } = await supabase.storage.from("venue-photos").upload(path, optimized, {
    cacheControl: "31536000",
    contentType: optimized.type || undefined,
    upsert: false
  });
  if (error) throw error;
  return supabase.storage.from("venue-photos").getPublicUrl(path).data.publicUrl;
}

export async function uploadVenueMediaSet(userId: string, venueId: string, fileValue: FormDataEntryValue | null, frameOptions?: ImageFrameOptions | null): Promise<VenuePaymentMediaSet | null> {
  if (!(fileValue instanceof File) || fileValue.size === 0) return null;
  const logoUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_logo", frameOptions, "logo");
  const markerUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_marker", frameForDerivative(frameOptions, "none"), "pin");
  const cardUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_card", frameForDerivative(frameOptions, "none"), "card");
  const heroUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_cover", frameForDerivative(frameOptions, "none"), "hero");
  return { logoUrl, markerUrl, cardUrl, heroUrl, frame: frameOptions ?? null };
}

/**
 * LA PORTADA DEL TORNEO: SE PIDE SI SE PUEDE, Y SI NO SE SIGUE.
 *
 * ESTE ERA EL DEFECTO QUE IMPEDIA CREAR UN TORNEO, reportado por el dueño el 08/10/2026 con la captura
 * del formulario: en el paso 4, arriba de "Crear torneo", se leia "The source image cannot be decoded".
 *
 * Esa frase es el error crudo del navegador, en ingles, y llegaba asi: su telefono guarda las fotos en
 * HEIC, Chrome no sabe leer HEIC, y esta funcion mandaba el archivo DIRECTO al optimizador. El optimizador
 * fallaba, la excepcion subia hasta el envio del formulario, y el envio se cortaba ENTERO. Resultado: un
 * torneo que no se creaba por una portada que el propio paso 2 invita a saltear -"Si no tenes una ahora,
 * segui: despues la podes cambiar"-.
 *
 * La subida de la foto de un jugador y la de la tienda ya tenian el blindaje -HEIC a WebP y un plan B por
 * canvas-; esta ruta se habia quedado sin el. Ahora la conversion sale de la puerta unica
 * -`prepararImagenParaSubir`-, y la diferencia esta en QUE HACE CUANDO NO PUEDE: devuelve `null`.
 *
 * POR QUE `null` Y NO UNA EXCEPCION, QUE ES LA PARTE QUE IMPORTA. La portada es OPCIONAL, asi que un
 * archivo ilegible no puede frenar el alta: el torneo se crea sin portada, que es exactamente lo que pasa
 * cuando el usuario no sube ninguna. Un dato opcional nunca puede bloquear a uno obligatorio -y si el
 * archivo se puede leer, se sube igual que siempre.
 *
 * Y TAMPOCO HAY SILENCIO, QUE ES LO QUE FALTABA. El resultado vuelve con `aviso`: la frase que se le
 * muestra al usuario. Si la portada entro, dice su peso REAL en WebP, porque el trabajo lo hacemos
 * nosotros y mostrarlo es parte del producto. Si no entro, dice por que y aclara que el torneo se creo
 * igual -elegir una foto y que despues no este, sin una palabra, es el silencio que habia que sacar-.
 *
 * NADA DE ACA PUEDE TIRAR UNA EXCEPCION. Es la leccion del 08/10/2026 escrita como garantia: una portada
 * opcional no puede cortar el alta, ni por el formato de la foto ni porque el espacio de portadas falle.
 * Con `path: null` el torneo se crea sin portada, que es el mismo resultado que no haber elegido ninguna.
 */
export type PortadaDelTorneo = {
  path: string | null;
  url: string | null;
  /** Que paso con la portada, dicho con numeros reales: es lo que se le muestra al usuario. */
  aviso: string | null;
};

export async function uploadTournamentCover(userId: string, fileValue: FormDataEntryValue | null, frameOptions?: ImageFrameOptions | null): Promise<PortadaDelTorneo | null> {
  if (!(fileValue instanceof File) || fileValue.size === 0) return null;
  const supabase = createSupabaseBrowserClient();
  const optimized = await prepararImagenParaSubir({
    fallbackName: "portada",
    file: fileValue,
    frameOptions: frameForDerivative(frameOptions, "none"),
    preset: "tournament_cover",
    size: { height: 720, width: 1280 }
  });
  if (!optimized) {
    return {
      path: null,
      url: null,
      aviso: `No pudimos leer la imagen (${describirArchivo(fileValue)}), asi que el torneo quedo creado sin portada. Podes agregarla despues desde su invitacion.`
    };
  }
  const extension = optimized.type === "image/webp" ? "webp" : optimized.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${userId}/${Date.now().toString(36)}-${crypto.randomUUID()}-invite.${extension}`;
  /*
   * LA PORTADA SALE POR LA PUERTA UNICA (08/10/2026).
   *
   * Esta es la PRIMERA migracion al adaptador `lib/almacenamiento.ts`, y se eligio este bucket por dos
   * motivos: `tournament-media` es el que mas pesa (portadas de 1280x720) y el unico bucket de portadas
   * es PUBLICO de lectura, asi que mover sus lecturas a R2 no cambia nada de privacidad.
   *
   * Con R2 SIN configurar, `subirArchivo` hace exactamente la llamada de antes (mismo cacheControl de un
   * anio, mismo contentType, mismo upsert), asi que este cambio NO se nota hasta que el dueño cargue las
   * credenciales. Ver `lib/almacenamiento.ts`.
   */
  const { error } = await subirArchivo(supabase, {
    bucket: "tournament-media",
    camino: path,
    archivo: optimized,
    cacheControl: "31536000",
    contentType: optimized.type || undefined,
    upsert: false
  });
  if (error) {
    return {
      path: null,
      url: null,
      aviso: `El torneo quedo creado sin portada: el espacio de portadas no acepto la subida (${error.message.slice(0, 80)}).`
    };
  }
  const formato = optimized.type === "image/webp" ? "WebP" : optimized.type || "imagen";
  return {
    path,
    url: urlPublica(supabase, "tournament-media", path),
    aviso: `Portada lista: ${Math.round(optimized.size / 1024)} KB en ${formato}.`
  };
}

export function VenueCoverFrameField({ currentUrl }: { currentUrl?: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [filename, setFilename] = useState("");
  const [frame, setFrame] = useState<ImageFrameDraft>(() => defaultImageFrame("venue"));

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFilename(file?.name ?? "");
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : null;
    });
  }

  return (
    <div className="venue-cover-frame-field">
      <label className="venue-pro-upload venue-pro-upload--framed">
        <Upload size={17} />
        <span>
          <strong>Foto o logo de la cancha</strong>
          <small>{filename || "JPG, PNG, WebP o HEIC. Fulbito la convierte a WebP liviano."}</small>
        </span>
        {/* `image/*` y no una lista de formatos: el filtro del selector escondia las HEIC del telefono antes de que la foto llegara a la app. */}
        <input accept="image/*" name="coverFile" onChange={onFileChange} type="file" />
        <FrameHiddenInputs frame={frame} name="coverFile" />
      </label>
      {preview || currentUrl ? (
        <div className="venue-cover-frame-preview">
          <span data-frame-shape={frame.shape} style={framePreviewStyle(frame)}>
            <img alt="" src={preview || currentUrl || ""} />
          </span>
          <ImageFrameTuner allowNoShape frame={frame} label="Ajusta publicacion" onFrameChange={setFrame} variant="venue" />
        </div>
      ) : null}
    </div>
  );
}

/**
 * LA PORTADA DEL TORNEO, Y EL SELECTOR QUE NO ELIGE POR VOS.
 *
 * DOS DEFECTOS DISTINTOS, Y LOS DOS SEGUIAN VIVOS.
 *
 * 1) EL SELECTOR ESCONDIA LAS FOTOS. El `accept` tenia una lista de tres formatos
 *    (`image/png,image/jpeg,image/webp`), y eso no es una validacion de la app: es un filtro del selector
 *    de archivos del telefono, que actua ANTES de que la foto llegue. Una foto HEIC -las que saca la
 *    camara del S23 FE, el telefono del dueño- aparece escondida o en gris y no se puede elegir, por mas
 *    que `lib/heic.ts` tenga el convertidor escrito y probado. El camino estaba construido y el selector
 *    frenaba la foto antes de entrar. La comparacion que lo confirma: los campos del profesor y de la
 *    tienda ya usan `image/*`, y esos nunca fallaron.
 *    `image/*` es lo correcto y no una puerta abierta: quien decide que formatos sabe leer la app es la
 *    app, que convierte lo que no entiende. El selector no tiene por que adivinar por nosotros.
 *
 * 2) UNA FOTO QUE NO SE PODIA LEER CORTA EL ALTA ENTERA. Es lo que se vio en pantalla el 08/10/2026 con
 *    la captura del formulario:
 *
 *      "El telefono no nos dejo abrir ese archivo (275565.webp, 219 KB). Proba eligiendo la foto de nuevo..."
 *
 *    En Android el archivo vive detras de una direccion `content://` que el sistema le presta al navegador
 *    mientras dura el selector, y ese permiso se vence. El aviso aparecia recien al final, despues de
 *    llenar los cuatro pasos, y el torneo no se creaba.
 *
 * DE DONDE SALEN LAS DOS COSAS: la foto se prepara ACA, al elegirla, igual que la foto de un jugador.
 * Tres consecuencias, todas visibles para el usuario:
 *   - La previa se ve de verdad. Un HEIC no lo puede dibujar el navegador, asi que sin convertir, la
 *     persona elegia su foto y veia un cuadro roto: "no funciona".
 *   - El archivo ya convertido reemplaza al del telefono EN EL PROPIO input, asi que lo que se sube
 *     despues sale de memoria y no depende de un permiso que se vence.
 *   - Si el telefono no puede abrir la foto, se dice EN EL MOMENTO, con el nombre y el peso reales, y se
 *     aclara que el torneo se puede crear igual: la portada es opcional desde el paso 2.
 */
export function TournamentCoverFrameField({ disabled }: { disabled?: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [estado, setEstado] = useState("");
  const [frame, setFrame] = useState<ImageFrameDraft>(() => defaultImageFrame("wide"));
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function nuevaPrevia(src: string | null) {
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return src;
    });
  }

  /** El input se queda con el archivo que de verdad se va a subir, no con el del telefono. */
  function setInputFile(file: File) {
    if (!inputRef.current) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    inputRef.current.files = transfer.files;
  }

  async function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      setEstado("");
      nuevaPrevia(null);
      return;
    }

    setEstado("Preparando la imagen...");
    try {
      const listo = await prepararFotoParaSubir(file);
      if (listo !== file) setInputFile(listo);
      /*
       * "SE CONVIRTIO" NO ES LO MISMO QUE "ES OTRO OBJETO", Y ESO SE VIO EN EL TELEFONO.
       *
       * `prepararFotoParaSubir` SIEMPRE devuelve un archivo nuevo -lee los bytes en memoria-, asi que
       * `listo !== file` es verdad incluso para una JPG que no se convirtio a nada. Con esa pregunta, una
       * foto de 16 MB mostraba "la foto quedo en WebP (16286 KB a 16286 KB)": el mismo peso, y encima
       * diciendo un formato que no era. La pregunta correcta es por el FORMATO: si el archivo que vuelve es
       * WebP y el que entro no lo era, entonces si hubo conversion.
       */
      const convertida = listo.type === "image/webp" && file.type !== "image/webp";
      setEstado(
        convertida
          ? `Listo: la foto quedo en WebP (${Math.round(file.size / 1024)} KB a ${Math.round(listo.size / 1024)} KB). Al crear se ajusta a la invitacion.`
          : `Listo: ${describirArchivo(listo)}. Al crear la pasamos a WebP liviano.`
      );
      nuevaPrevia(URL.createObjectURL(listo));
    } catch {
      /*
       * ACA ES DONDE SE GANA LA DIFERENCIA. La misma foto que antes fallaba al final -con el formulario ya
       * lleno y el torneo sin crear- ahora avisa al elegirla. Y se vacia el input a proposito: sin archivo,
       * el envio no vuelve a intentar leerlo, asi que el torneo se crea sin portada en vez de cortarse.
       */
      setEstado(
        `Tu telefono no nos dejo abrir la foto (${describirArchivo(file)}). Elegi otra, o crea el torneo sin portada: se puede agregar despues.`
      );
      nuevaPrevia(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="venue-cover-frame-field tournament-cover-frame-field">
      <label className="venue-pro-upload venue-pro-upload--framed">
        <Upload size={17} />
        <span>
          <strong>Imagen para invitacion</strong>
          <small>{estado || "Escudo, club o foto del torneo. Acepta las HEIC del telefono: se guarda como WebP liviano."}</small>
        </span>
        <input accept="image/*" disabled={disabled} name="tournamentCoverFile" onChange={onFileChange} ref={inputRef} type="file" />
        <FrameHiddenInputs frame={frame} name="tournamentCoverFile" />
      </label>
      {preview ? (
        <div className="venue-cover-frame-preview">
          <span data-frame-shape={frame.shape} style={framePreviewStyle(frame)}>
            <img alt="" src={preview} />
          </span>
          <ImageFrameTuner allowNoShape frame={frame} label="Ajusta preview WhatsApp" onFrameChange={setFrame} variant="wide" />
        </div>
      ) : null}
    </div>
  );
}

export async function createPaymentRequest({
  userId,
  plan,
  targetType,
  targetId,
  title,
  note,
  proofFile,
  metadata = {}
}: {
  userId: string;
  plan: PaymentPlan;
  targetType: PaymentTargetType;
  targetId: string | null;
  title: string;
  note: string;
  proofFile: FormDataEntryValue | null;
  metadata?: Record<string, unknown>;
}) {
  const supabase = createSupabaseBrowserClient();
  const { data: block, error: blockError } = await supabase
    .from("user_blocks")
    .select("reason")
    .eq("blocked_user_id", userId)
    .maybeSingle();
  if (blockError) throw blockError;
  if (block) throw new Error(block.reason || "Tu cuenta esta bloqueada para enviar nuevos comprobantes. Escribile al admin de Fulbito.");

  const { data: existingRequest, error: existingError } = await supabase
    .from("payment_requests")
    .select("id")
    .eq("requester_id", userId)
    .eq("plan_code", plan.code)
    .in("status", ["checkout_pending", "pending_review"])
    .limit(1)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existingRequest) throw new Error("Ya tenes una operacion pendiente para este plan. Espera la confirmacion o la cancelacion automatica.");

  const proof = plan.amount > 0 ? await uploadProof(userId, proofFile) : { proofPath: null, proofFilename: null };
  const promotionNote = plan.promotion
    ? `Promo ${plan.promotion.badge}: ${formatPaymentMoney(plan.regularAmount ?? plan.amount)} -> ${formatPaymentMoney(plan.amount)}`
    : "";
  const payerNote = [note, promotionNote].filter(Boolean).join(" / ") || null;
  const { data: request, error: requestError } = await supabase
    .from("payment_requests")
    .insert({
      requester_id: userId,
      plan_code: plan.code,
      target_type: targetType,
      target_id: targetId,
      title,
      amount: plan.amount,
      proof_path: proof.proofPath,
      proof_filename: proof.proofFilename,
      payer_note: payerNote,
      /*
        EL ID DE LA PROMO VIAJA EN EL METADATA, TAMBIEN POR TRANSFERENCIA.
        Antes solo se dejaba escrito en la nota (`Promo ...`), que es texto para que lea una persona. Pero el
        disparador `validate_payment_request_promotion` (ver la migracion) decide si la promo se puede aplicar
        LEYENDO `metadata->>'promotion_id'`: sin ese dato, la transferencia se grababa sin validar el candado
        de primer mes. Con esto, la misma puerta que exige el checkout de Mercado Pago cuida tambien la
        transferencia. Lo que mando el llamador manda: `...metadata` va despues.
      */
      metadata: {
        ...(plan.promotion ? { promotion_id: plan.promotion.id, promotion_badge: plan.promotion.badge } : {}),
        ...metadata
      }
    })
    .select()
    .single();
  if (requestError) {
    if (proof.proofPath) await supabase.storage.from("payment-proofs").remove([proof.proofPath]);
    throw requestError;
  }

  const { data: message, error: messageError } = await supabase
    .from("payment_messages")
    .insert({
      payment_request_id: request.id,
      sender_id: userId,
      body: note || `Comprobante enviado para ${title}.`
    })
    .select()
    .single();
  if (messageError) throw messageError;

  return { request: request as PaymentRequest, message: message as PaymentMessage };
}

export async function createMercadoPagoCheckoutRequest({
  plan,
  targetType,
  targetId,
  title,
  note,
  metadata = {}
}: {
  plan: PaymentPlan;
  targetType: PaymentTargetType;
  targetId: string | null;
  title: string;
  note: string;
  metadata?: Record<string, unknown>;
}) {
  const response = await fetch("/api/payments/mercadopago/preference", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      planCode: plan.code,
      targetType,
      targetId,
      title,
      amount: plan.amount,
      note,
      metadata
    })
  });
  const payload = await response.json() as { request?: PaymentRequest; checkoutUrl?: string; error?: string };
  if (!response.ok || !payload.request || !payload.checkoutUrl) {
    throw new Error(payload.error || "No se pudo iniciar el pago con Mercado Pago.");
  }
  return { request: payload.request, checkoutUrl: payload.checkoutUrl };
}

export function rememberMercadoPagoCheckout(paymentRequestId: string) {
  window.sessionStorage.setItem(mercadoPagoCheckoutStorageKey, JSON.stringify({
    paymentRequestId,
    createdAt: Date.now()
  }));
}

/*
 * EL CHECKOUT DE MERCADO PAGO SE ABRE SIN DESMONTAR LA APP (10/10/2026).
 *
 * Palabras del dueno, con las capturas cronometradas de su telefono en la mano: "cuando inicia el pago,
 * antes de ir a Mercado Pago hace algo raro: entra como en notificaciones y despues va a Mercado Pago." La
 * secuencia medida es exacta: a los 2 segundos la app se cierra y aparece el inicio de Android (el lanzador),
 * a los 5 se ve el esqueleto de carga generico de la app -las filas de bloques grises que el lee como
 * "notificaciones"- y recien a los 10 segundos carga mercadopago.com.ar/checkout.
 *
 * La causa era una SOLA linea: `window.location.href = <checkout>`. Asignar `location.href` es una
 * navegacion COMPLETA del documento: la app se desmonta entera, el navegador vuelve al lanzador, pide de
 * nuevo el documento y, mientras lo arma, muestra el esqueleto generico. No era un problema de Mercado Pago:
 * era la app desmontandose y volviendo a montarse en el medio.
 *
 * El arreglo REUSA lo que las consolas de administracion ya hacen bien -`admin-payments-panel.tsx:2174` y
 * `admin-venues-panel.tsx:203` abren el checkout con `window.open(url, "_blank", "noopener,noreferrer")`-:
 * el checkout se abre en OTRA pestana, la app no se desmonta y no aparece ningun esqueleto.
 *
 * SI EL NAVEGADOR LO BLOQUEA, NUNCA SE DEJA AL USUARIO SIN PAGAR. `window.open` puede devolver `null`
 * -bloqueador de popups, o un `await` previo que saca la llamada del gesto del usuario-: en ese caso se cae
 * a la navegacion directa de siempre, que es exactamente el comportamiento anterior. En el mejor caso se
 * arregla el defecto; en el peor no hay ninguna regresion.
 *
 * El abridor vive aca porque es el modulo que ya comparten el formulario y el boton del wizard: una sola
 * forma de abrir el checkout, para que no se separen.
 */
export function abrirCheckoutDePago(url: string): void {
  /*
   * EL `noopener` QUE ROMPIA LA APERTURA (10/10/2026).
   *
   * La version anterior pedia la pestana nueva asi:
   *
   *     window.open(url, "_blank", "noopener,noreferrer")
   *
   * y despues preguntaba `if (ventana) return; window.location.href = url;` para caer a la navegacion
   * directa si el navegador bloqueaba la apertura. El problema es que `noopener` hace que `window.open`
   * devuelva `null` SIEMPRE, por especificacion (MDN, `Window.open`: "If this feature is set, the new
   * window will not have access to the originating window via Window.opener and returns null"), aunque la
   * pestana se haya abierto perfectamente. Con ese `null` la guarda nunca cortaba, asi que el usuario
   * terminaba con las DOS cosas: la pestana nueva Y la app navegando al checkout.
   *
   * Ese es el retroceso que el dueno reporto en toda la parte de pago que lleva a Mercado Pago: la app se
   * iba igual al checkout (con el esqueleto que este arreglo queria evitar) y ademas quedaba una pestana
   * abierta de mas.
   *
   * Sin `noopener` (ni `noreferrer`, que tambien implica `noopener`) el valor devuelto vuelve a ser
   * confiable -`null` significa de verdad "no se abrio"- y la red de seguridad funciona: en el mejor caso
   * la pestana nueva se abre y la app no se desmonta; en el peor, se navega como antes y no hay regresion.
   */
  const ventana =
    typeof window !== "undefined" && typeof window.open === "function"
      ? window.open(url, "_blank")
      : null;
  if (ventana) return;
  window.location.href = url;
}

/*
 * MERCADO PAGO DE EQUIPO PRO, EN UNA SOLA FUNCION (10/10/2026).
 *
 * El pedido del dueno es textual: "cuando dice 'Mercado Pago', si presionan el logo lo tiene que llevar
 * DIRECTAMENTE a Mercado Pago. No se tiene que desplegar 'activa la identidad premium' como lo hace ahora".
 *
 * El boton del wizard y el submit del formulario de Equipo Pro tienen que armar EXACTAMENTE el mismo pago:
 * mismas claves, mismo `target_id`, misma nota y mismo metadata. Escribirlo dos veces es abrir la puerta a
 * que se separen -el defecto que este proyecto ya pago caro-, asi que el armado vive ACA, una sola vez, y lo
 * llaman los dos: el formulario (`TeamProForm.submit`) y el boton directo del wizard (`onActivarPro`, en
 * `arena-experience.tsx`).
 *
 * Que hace, en este orden:
 *   1. Arma la nota y el metadata, IDENTICOS al camino `mercadopago_checkout` del formulario.
 *   2. Crea la preferencia por `createMercadoPagoCheckoutRequest` (la funcion que ya usaba el submit).
 *   3. Avisa al llamador con `onCreated` (el formulario actualiza su lista y publica el evento del wizard).
 *   4. Recuerda el checkout (`rememberMercadoPagoCheckout`) para poder limpiarlo si el usuario vuelve sin pagar.
 *   5. Redirige al checkout de Mercado Pago.
 *
 * NO abre la consola de pago: eso es justamente lo que el dueno pidio sacar de este camino.
 */
export async function iniciarCheckoutEquipoPro({
  plan,
  targetId,
  teamName,
  payerNote = "",
  tournamentId = null,
  tournamentName = null,
  fulfillmentDraft = null,
  onCreated
}: {
  plan: PaymentPlan;
  targetId: string | null;
  teamName: string;
  payerNote?: string;
  /** La copa activa, si hay: viaja en la nota y en las acciones post-aprobacion. */
  tournamentId?: string | null;
  tournamentName?: string | null;
  /** El alta diferida del equipo, cuando el equipo todavia no existe (mismo valor que manda el formulario). */
  fulfillmentDraft?: Record<string, unknown> | null;
  onCreated?: (request: PaymentRequest) => void;
}) {
  const billingNote = `Pago mensual: ${formatPaymentMoney(plan.amount)}`;
  const note = [
    payerNote.trim() || `Equipo: ${teamName}${tournamentName ? ` / Copa: ${tournamentName}` : ""}`,
    billingNote
  ].filter(Boolean).join(" / ");
  const metadata = {
    billing_period: "monthly",
    billing_model: "one_time",
    coverage_months: 0,
    paid_months: 1,
    monthly_amount: plan.amount,
    annual_savings: 0,
    payment_method: "mercadopago_checkout",
    auto_debit_requested: false,
    created_team_during_checkout: false,
    reused_existing_team: Boolean(targetId),
    mercadopago_fulfillment_draft: fulfillmentDraft,
    mercadopago_post_approval_team_enrollment: !fulfillmentDraft && tournamentId ? { tournamentId } : null
  };
  const created = await createMercadoPagoCheckoutRequest({
    plan,
    targetType: "team",
    targetId,
    title: `Equipo Pro - ${teamName}`,
    note,
    metadata
  });
  onCreated?.(created.request);
  rememberMercadoPagoCheckout(created.request.id);
  /*
   * SE ABRE, NO SE NAVEGA (10/10/2026). Antes esto era `window.location.href = created.checkoutUrl;`: una
   * navegacion completa que desmontaba la app, mostraba el esqueleto generico y salia a Mercado Pago desde
   * el lanzador de Android. Ahora el checkout se abre en otra pestana por `abrirCheckoutDePago`, con la
   * navegacion directa como red de seguridad si el navegador bloquea la apertura. Ver el comentario de la
   * funcion. El armado del pago (preferencia, nota, metadata, `target_id`) NO cambia.
   */
  abrirCheckoutDePago(created.checkoutUrl);
}

export function readRememberedMercadoPagoCheckout() {
  const raw = window.sessionStorage.getItem(mercadoPagoCheckoutStorageKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { paymentRequestId?: unknown; createdAt?: unknown };
    const paymentRequestId = typeof parsed.paymentRequestId === "string" ? parsed.paymentRequestId : "";
    const createdAt = typeof parsed.createdAt === "number" ? parsed.createdAt : 0;
    return paymentRequestId ? { paymentRequestId, createdAt } : null;
  } catch {
    return null;
  }
}

export function clearRememberedMercadoPagoCheckout() {
  window.sessionStorage.removeItem(mercadoPagoCheckoutStorageKey);
}

export async function cancelRememberedMercadoPagoCheckout(paymentRequestId: string) {
  const response = await fetch("/api/payments/mercadopago/cancel-checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ paymentRequestId })
  });
  const payload = await response.json().catch(() => ({})) as {
    cancelled?: boolean;
    error?: string;
    reason?: string;
    request?: PaymentRequest;
    status?: string;
  };
  if (!response.ok && !payload.error) {
    payload.error = `No pudimos preparar un nuevo intento de pago. Codigo ${response.status}.`;
  }
  return payload;
}

export function PaymentMethodChoice({
  amount,
  billingPeriod,
  disabled,
  user,
  value,
  onChange
}: {
  amount: number;
  billingPeriod: "monthly" | "annual";
  disabled?: boolean;
  user: ArenaData["user"];
  value: PaymentMethod;
  onChange: (value: PaymentMethod) => void;
}) {
  if (amount <= 0) return null;
  const canUseMercadoPago = canUseMercadoPagoCheckout(billingPeriod, user);
  /*
   * LA ELECCION DEL METODO ES UNA SOLA DECISION, Y DESPUES SE VE UNO SOLO (09/10/2026).
   *
   * El dueño lo pidio textual: "Si el usuario dice 'Mercado Pago', que se vea solamente lo de Mercado Pago.
   * Si elige 'transferencia', que se vea solamente lo de transferencia, no que se vea todo el tiempo". Y
   * ademas: "es muy enlombada... tiene mucha explicacion. Tiene que ser mas simple".
   *
   *   eligiendo        -> todavia no eligio: las DOS TARJETAS, y nada mas. Ninguna viene marcada: elegir es
   *                       del usuario. Se fueron el subtitulo "Elegí uno de los dos caminos" y los parrafos
   *                       que explicaban cada camino: el nombre de la tarjeta YA es la explicacion.
   *   porMercadoPago   -> ya eligio: se muestra SOLO ese camino, sin el bloque explicativo que tenia.
   *   porTransferencia -> ya eligio: se muestra SOLO la transferencia. El alias, el CVU y el comprobante los
   *                       dibuja el formulario que use esta pieza (ver `InlinePaymentAccount`).
   *
   * La salida discreta ("Prefiero...") se conserva: cambiar de camino no puede costar volver a empezar, y
   * ahora es la unica forma de volver a la otra opcion, porque la otra no se muestra al lado.
   */
  const eligiendo = value === "";
  const porMercadoPago = value === "mercadopago_checkout" && canUseMercadoPago;

  return (
    <section className={`payment-method-choice ${eligiendo ? "payment-method-choice--paso" : ""}`.trim()} aria-label="Metodo de pago">
      <header>
        <div>
          <strong>{eligiendo ? "¿Cómo querés pagar?" : porMercadoPago ? "Pagás con Mercado Pago" : "Pagás por transferencia"}</strong>
        </div>
        <b>{formatPaymentMoney(amount)}</b>
      </header>
      {eligiendo ? (
        <div className="payment-method-choice__caminos">
          <button disabled={disabled} onClick={() => onChange("manual")} type="button">
            <Banknote size={22} />
            <span>
              <b>Transferencia</b>
            </span>
          </button>
          <button
            aria-disabled={!canUseMercadoPago}
            className={!canUseMercadoPago ? "is-coming-soon" : ""}
            disabled={disabled || !canUseMercadoPago}
            onClick={() => {
              if (!canUseMercadoPago) return;
              onChange("mercadopago_checkout");
            }}
            title={canUseMercadoPago ? "Pago unico con cuenta Mercado Pago" : "Mercado Pago proximamente"}
            type="button"
          >
            <CreditCard size={22} />
            <span>
              <MercadoPagoBrandMark />
            </span>
          </button>
        </div>
      ) : canUseMercadoPago ? (
        /*
         * La salida discreta: cambiar de camino no puede costar volver a empezar. Sin Mercado Pago
         * disponible no se ofrece, porque no habria a que cambiar: el otro camino ya se ve solo.
         */
        <button className="payment-method-choice__cambiar" disabled={disabled} onClick={() => onChange(porMercadoPago ? "manual" : "mercadopago_checkout")} type="button">
          {porMercadoPago ? "Prefiero transferir" : "Prefiero pagar online"}
        </button>
      ) : null}
    </section>
  );
}

export function InlinePaymentAccount({ amount, periodLabel = "mes" }: { amount: number; periodLabel?: string }) {
  const [copied, setCopied] = useState("");

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(`${label} copiado`);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setCopied("No se pudo copiar");
    }
  }

  return (
    <div className="inline-payment-account">
      <span>{amount > 0 ? `Transferi ${formatPaymentMoney(amount)} por ${periodLabel} y adjunta el comprobante` : "Promo bonificada: no tenes que transferir para esta alta. Fulbito solo valida la cancha."}</span>
      {/*
        EL AVISO HONESTO DE LA TRANSFERENCIA (08/10/2026).
        Lo pidio el dueno para el camino manual: "el aviso honesto de que queda a revision". El camino de
        Mercado Pago se activa solo al aprobarse; este no, y decirlo evita que alguien crea que ya entro.
      */}
      {amount > 0 ? <small className="inline-payment-account__revision">Queda a revisión de Fulbito: el beneficio se activa cuando aprobamos el comprobante.</small> : null}
      <button onClick={() => copyValue(paymentAccount.alias, "Alias")} type="button">
        <span>Alias</span>
        <b>{paymentAccount.alias}</b>
        <Clipboard size={15} />
      </button>
      <button onClick={() => copyValue(paymentAccount.cvu, "CVU")} type="button">
        <span>CVU</span>
        <b>{paymentAccount.cvu}</b>
        <Clipboard size={15} />
      </button>
      {copied ? <small>{copied}</small> : null}
    </div>
  );
}

export function ProofField({
  ready,
  sent,
  disabled,
  onReady
}: {
  ready: boolean;
  sent?: boolean;
  disabled?: boolean;
  onReady: (ready: boolean) => void;
}) {
  return (
    <label className={`proof-upload ${sent ? "is-sent" : ""} ${disabled ? "is-disabled" : ""}`}>
      <Upload size={17} />
      <span>{sent ? "Comprobante enviado" : ready ? "Comprobante adjunto" : "Adjuntar comprobante"}</span>
      <input
        accept="image/*,application/pdf"
        disabled={disabled || sent}
        name="proofFile"
        onChange={(event) => {
          const file = event.target.files?.[0];
          onReady(Boolean(file));
        }}
        type="file"
      />
    </label>
  );
}

/**
 * LOS DIAS EN QUE SE JUEGA: LOS ELIGE EL ORGANIZADOR, Y ALCANZA CON UNO.
 *
 * ACA HUBO UN DEFECTO GRAVE, Y FUE PROPIO. El 08/10/2026, al hacer obligatorios la fecha de inicio y el
 * horario, le puse `required` a CADA casilla de dia creyendo aplicar la regla de HTML para grupos. Esa
 * regla es la de los botones de radio, NO la de las casillas: en una casilla, `required` significa "ESTA
 * casilla tiene que estar marcada", asi que con siete casillas obligatorias el navegador exigio las SIETE.
 *
 * El resultado fue exactamente lo que reporto el dueño: "no me da la opcion de que el boton cree el torneo
 * si no marco de lunes a domingo, y el usuario deberia elegir que dia se va a realizar el torneo". Un
 * torneo de los sabados era imposible de crear.
 *
 * La regla correcta es la que el dijo: el usuario elige QUE dias. Y la exige la aplicacion, no el
 * navegador, porque "al menos un dia" no es una regla que HTML sepa expresar en un grupo de casillas.
 * Quien la aplica es el alta -ver `faltantesParaCrear`-, que apaga el boton de crear y dice que falta.
 *
 * Los dias se siguen marcando de a uno, y el que organiza los cambia cuando quiere: eso no se toca.
 */
export function WeekdayPicker({
  defaultValues = [6],
  disabled = false,
  requerido = false,
  unSoloDia = false
}: {
  defaultValues?: number[];
  disabled?: boolean;
  requerido?: boolean;
  /**
   * Una copa de un dia se juega UN dia, y el control tiene que impedirlo, no pedirlo por favor.
   *
   * Pedido del dueño el 08/10/2026: "suponte que es un torneo que es en un solo dia, un torneo rapido: no
   * puede haber seleccion de varios dias, solamente tiene que poder seleccionar un solo dia".
   *
   * Y tiene razon por una razon de producto, no de validacion: si el modelo dice que se juega en una
   * jornada, marcar tres dias no es "una eleccion que despues se corrige", es una contradiccion que la
   * agenda del torneo no puede resolver. Se comporta como un boton de radio -elegir un dia suelta el
   * anterior-, que es la unica forma de que la pantalla diga la verdad todo el tiempo.
   */
  unSoloDia?: boolean;
}) {
  /*
   * El `onChange` vive en el `fieldset` y no en cada casilla: React propaga los eventos de los hijos, asi
   * que una sola funcion cubre los siete y no hay que pasar un manejador siete veces. Solo actua cuando la
   * casilla que cambio quedo MARCADA -desmarcar una no tiene que marcar otra-.
   */
  function alCambiar(event: React.ChangeEvent<HTMLFieldSetElement>) {
    if (!unSoloDia) return;
    const casilla = event.target as unknown as HTMLInputElement;
    if (!casilla.checked) return;
    for (const otra of event.currentTarget.querySelectorAll<HTMLInputElement>('input[name="playableWeekdays"]')) {
      if (otra !== casilla) otra.checked = false;
    }
  }

  return (
    <fieldset
      className={unSoloDia ? "weekday-picker is-un-solo-dia" : "weekday-picker"}
      data-requerido={requerido ? "1" : undefined}
      onChange={alCambiar}
    >
      <legend>{unSoloDia ? "El dia del torneo" : "Dias del torneo"}</legend>
      <div>
        {weekdayOptions.map((day) => (
          <label key={day.value}>
            <input defaultChecked={defaultValues.includes(day.value)} disabled={disabled} name="playableWeekdays" type="checkbox" value={day.value} />
            <span>{day.label}</span>
          </label>
        ))}
      </div>
      {unSoloDia ? (
        <small className="weekday-picker__ayuda">Es una copa de un dia: elegi uno. Si cambias de dia, se mueve.</small>
      ) : requerido ? (
        <small className="weekday-picker__ayuda">Elegi los dias que se juega. Alcanza con uno.</small>
      ) : null}
    </fieldset>
  );
}

export function isRequestPending(request?: PaymentRequest) {
  return request?.status === "pending_review" || request?.status === "checkout_pending";
}

export function pendingRequestMessage(request?: PaymentRequest) {
  if (request?.status === "checkout_pending") return "Hay un pago sin terminar. Si volviste sin pagar, podes reintentar desde aca.";
  if (request?.status === "pending_review") return "Ya enviaste un comprobante. Fulbito lo esta revisando.";
  return "";
}

export function CheckoutPendingReset({
  request,
  onCancelled
}: {
  request?: PaymentRequest;
  onCancelled: (request: PaymentRequest) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  if (!request || (request.status !== "checkout_pending" && request.status !== "pending_review")) return null;
  const isMercadoPagoCheckout = request.status === "checkout_pending" && request.payment_provider === "mercadopago";

  async function cancelCheckout() {
    if (!request || pending) return;
    setPending(true);
    setMessage("");
    try {
      const result = await cancelRememberedMercadoPagoCheckout(request.id);
      if (result.cancelled && result.request) {
        onCancelled(result.request);
        setMessage("Listo. Ya podes intentar el pago otra vez.");
        return;
      }
      setMessage(result.error || result.reason || (result.request ? "Mercado Pago ya actualizo este pago. Actualiza la app y revisa tus beneficios." : "No pudimos reintentar desde aca. Actualiza la app y proba de nuevo."));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No pudimos preparar el reintento.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="checkout-pending-reset">
      <strong>{isMercadoPagoCheckout ? "Pago sin terminar" : "Solicitud en revision"}</strong>
      <span>{isMercadoPagoCheckout ? "Si volviste sin pagar, reintenta desde aca. No tenes que cargar los datos otra vez." : "Ya recibimos esta solicitud. Si necesitabas corregir algo, podes preparar un nuevo intento."}</span>
      <button disabled={pending} onClick={cancelCheckout} type="button">
        {pending ? "Preparando..." : isMercadoPagoCheckout ? "Reintentar pago" : "Preparar nuevo intento"}
      </button>
      {message ? <small>{message}</small> : null}
    </div>
  );
}

export function isEntitlementActive(entitlement: AccountEntitlement, now = Date.now()) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() > now;
}

export function daysLeft(value: string | null) {
  if (!value) return "Activo";
  const diff = new Date(value).getTime() - Date.now();
  if (diff <= 0) return "Vencido";
  const days = Math.ceil(diff / (24 * 60 * 60 * 1000));
  return `${days} dias`;
}

export function formatBenefitDate(value: string | null) {
  if (!value) return "Sin vencimiento";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Sin vencimiento";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${day}-${months[date.getUTCMonth()] ?? "mes"}-${date.getUTCFullYear()}`;
}

export function TournamentInviteLink({ tournament }: { tournament: ArenaTournament }) {
  const [href, setHref] = useState("");
  const [invite, setInvite] = useState<{ id: string; code: string; expires_at: string | null; max_uses: number | null; use_count: number; revoked_at?: string | null } | null>(null);
  const [message, setMessage] = useState("");
  /* El texto de la invitacion, guardado para poder copiarlo. Ver el boton de copiar, en el render. */
  const [textoDeLaInvitacion, setTextoDeLaInvitacion] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function buildHref() {
      setMessage("");
      let joinUrl = `${window.location.origin}/?join=${encodeURIComponent(tournament.slug)}`;
      try {
        const response = await fetch("/api/invite-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: "tournament_team", tournamentId: tournament.id })
        });
        const result = (await response.json()) as { invite?: { id: string; code: string; expires_at: string | null; max_uses: number | null; use_count: number; revoked_at?: string | null }; error?: string };
        if (response.ok && result.invite?.code) {
          joinUrl = `${window.location.origin}/i/${encodeURIComponent(result.invite.code)}`;
          if (!cancelled) setInvite(result.invite);
        }
      } catch {
        // Keep the legacy link available if the invite API is temporarily unavailable.
      }
      const text = `Te invito a jugar ${tournament.name} en Fulbito Arena. Entra a ${joinUrl}, crea o elegi tu equipo y carga el plantel para sumarte a la copa.`;
      if (!cancelled) {
        setTextoDeLaInvitacion(text);
        setHref(whatsappShareHref(text));
      }
    }
    buildHref();
    return () => {
      cancelled = true;
    };
  }, [tournament.id, tournament.name, tournament.slug]);

  /*
   * COPIAR LA INVITACION (14/10/2026).
   *
   * POR QUE ESTE CAMINO HACE FALTA, SI YA HAY UN BOTON DE WHATSAPP. El boton de arriba abre `wa.me`
   * con el texto: en el telefono abre la app, y en la COMPUTADORA abre WhatsApp Web, que **exige
   * escanear un QR** y no siempre esta vinculado. El dueno tiene WhatsApp como **aplicacion de la
   * barra de abajo** de la PC, con su propia sesion, y esa ventana no se puede manejar desde aca.
   *
   * Copiar y pegar funciona SIEMPRE: en cualquier equipo, con cualquier WhatsApp, sin sesion en el
   * navegador, sin que el sistema acepte compartir archivos y sin depender del rastreador de enlaces
   * para que se vea la vista previa. Es el camino que no falla, y va AL LADO del otro, no en su lugar.
   *
   * El aviso de "copiado" se apaga solo a los 2,5 s: dura lo que dura la mirada, y no deja un cartel
   * prendido que despues confunde.
   */
  async function copiarInvitacion() {
    try {
      await navigator.clipboard.writeText(textoDeLaInvitacion);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      /* Sin permiso de portapapeles (o sin HTTPS) no se rompe nada: se avisa y se puede copiar a mano. */
      setMessage("No lo pudimos copiar solo: seleccioná el texto y copialo a mano.");
    }
  }

  async function revokeInvite() {
    if (!invite) return;
    setMessage("Revocando enlace...");
    try {
      const response = await fetch("/api/invite-links", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ inviteId: invite.id })
      });
      const result = (await response.json()) as { invite?: { revoked_at?: string | null }; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo revocar el enlace.");
      setHref("");
      setInvite((current) => current ? { ...current, revoked_at: result.invite?.revoked_at ?? new Date().toISOString() } : current);
      setMessage("Enlace revocado. Al volver a abrir este panel se genera uno nuevo.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo revocar el enlace.");
    }
  }

  if (!href && !message) return null;
  return (
    <div className="whatsapp-invite-stack">
      {href ? <a className="whatsapp-invite" href={href} rel="noreferrer" target="_blank">Invitar equipos por WhatsApp</a> : null}
      {/*
        * COPIAR LA INVITACION (14/10/2026).
        *
        * POR QUE HACE FALTA, SI YA HAY UN BOTON DE WHATSAPP. El boton de arriba abre `wa.me` con el
        * texto: en el telefono abre la app y en la computadora abre WhatsApp Web, que **exige escanear
        * un QR** y no siempre esta vinculado. El dueno tiene WhatsApp **como aplicacion en la barra de
        * abajo** de la PC, con su sesion propia, y esa ventana no se puede manejar desde la app.
        *
        * Copiar y pegar funciona SIEMPRE, en cualquier equipo y con cualquier WhatsApp: no depende de
        * que el navegador tenga sesion, ni de que `wa.me` abra la app correcta, ni de que el sistema
        * acepte compartir archivos. Es el camino que no falla, y va al lado del otro, no en su lugar.
        */}
      {textoDeLaInvitacion ? (
        <button className="whatsapp-invite-copiar" onClick={() => void copiarInvitacion()} type="button">
          {copiado ? "¡Copiado!" : "Copiar invitación"}
        </button>
      ) : null}
      {invite ? (
        <small>
          Token: {invite.revoked_at ? "revocado" : invite.expires_at ? `vence ${formatBenefitDate(invite.expires_at)}` : "sin vencimiento"}
          {` / usos ${invite.use_count}${invite.max_uses ? `/${invite.max_uses}` : ""}`}
        </small>
      ) : null}
      {invite && !invite.revoked_at ? <button className="whatsapp-invite-revoke" onClick={revokeInvite} type="button">Revocar enlace</button> : null}
      {message ? <small>{message}</small> : null}
    </div>
  );
}

function entitlementTitle(entitlement: AccountEntitlement, data: ArenaData) {
  if (entitlement.plan_code === "tournament_pro") {
    const tournament = data.tournaments.find((item) => item.id === entitlement.target_id);
    return tournament ? `Torneo Pro - ${tournament.name}` : "Torneo Pro";
  }
  if (entitlement.plan_code === "team_pro") {
    const team = data.teams.find((item) => item.id === entitlement.target_id);
    return team ? `Equipo Pro - ${team.name}` : "Equipo Pro";
  }
  if (entitlement.plan_code === "featured_venue") {
    const venue = data.venues.find((item) => item.id === entitlement.target_id);
    return venue ? `Cancha destacada - ${venue.name}` : "Cancha destacada";
  }
  return "Sponsor local";
}

function ActiveBenefitCard({ entitlement, data }: { entitlement: AccountEntitlement; data: ArenaData }) {
  const [open, setOpen] = useState(false);
  const title = entitlementTitle(entitlement, data);

  return (
    <article className={`active-benefit-card ${open ? "is-open" : ""}`}>
      <button onClick={() => setOpen((current) => !current)} type="button">
        <CheckCircle2 size={17} />
        <span>
          <b>{title}</b>
          <small>{entitlement.expires_at ? `Quedan ${daysLeft(entitlement.expires_at)} / vence ${formatBenefitDate(entitlement.expires_at)}` : "Activo sin vencimiento"}</small>
        </span>
        <ChevronDown size={18} />
      </button>
      {open ? (
        <div>
          <p>Este beneficio ya esta comprado. No hace falta volver a pagarlo hasta que venza.</p>
        <small>Periodo mensual: 30 dias desde la activacion del beneficio.</small>
      </div>
      ) : null}
    </article>
  );
}

export function ActiveBenefitsPanel({
  entitlements,
  data,
  autoOpenKey = 0,
  showEmpty = false
}: {
  entitlements: AccountEntitlement[];
  data: ArenaData;
  autoOpenKey?: number;
  showEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (autoOpenKey > 0) setOpen(true);
  }, [autoOpenKey]);
  if (!entitlements.length) {
    if (!showEmpty) return null;
    return (
      <section className="active-benefits-panel active-benefits-panel--empty is-open" id="active-pro-benefits">
        <div className="active-benefits-panel__empty">
          <CheckCircle2 size={18} />
          <div>
            <strong>No tenes beneficios Pro activos</strong>
            <span>Los beneficios disponibles aparecen abajo. Toca cada tarjeta para ver que incluye y como activarlo.</span>
          </div>
        </div>
      </section>
    );
  }
  const shortestBenefit = entitlements
    .map((entitlement) => entitlement.expires_at)
    .filter(Boolean)
    .sort((a, b) => new Date(a as string).getTime() - new Date(b as string).getTime())[0] ?? null;

  /*
   * BENEFICIOS COLGADOS DE EQUIPOS QUE YA NO EXISTEN (26/10/2026).
   *
   * Verificado contra la base: la cuenta tenia dos acreditaciones de Equipo Pro apuntando a equipos
   * borrados (creadas el 4-oct en pruebas, monto cero). El panel las mostraba como dos filas vivas
   * -"Equipo Pro, quedan 344 dias"- y la persona creia tener dos beneficios.
   *
   * Mi primer intento las agrupo por plan + vencimiento. Estaba mal: eso tapaba el dato roto en vez
   * de mostrarlo. Un beneficio sin equipo no se puede usar, asi que se saca de la lista y se avisa
   * cuantos quedaron afuera.
   */
  const equiposVivos = new Set((data.teams ?? []).map((equipo) => equipo.id));
  const beneficiosVivos = entitlements.filter(
    (entitlement) => !entitlement.target_id || equiposVivos.has(entitlement.target_id)
  );
  const beneficiosDeEquiposBorrados = entitlements.length - beneficiosVivos.length;

  return (
    <section className={`active-benefits-panel ${open ? "is-open" : ""}`} id="active-pro-benefits">
      <button className="active-benefits-panel__toggle" onClick={() => setOpen((current) => !current)} type="button">
        <CheckCircle2 size={18} />
        <div>
          <strong>Beneficios activos</strong>
          <span>
            {beneficiosVivos.length} {beneficiosVivos.length === 1 ? "activo" : "activos"}
            {beneficiosDeEquiposBorrados > 0 ? ` / ${beneficiosDeEquiposBorrados} de equipos eliminados` : ""}
            {shortestBenefit ? ` / proximo vencimiento ${formatBenefitDate(shortestBenefit)}` : ""}
          </span>
        </div>
        <ChevronDown size={18} />
      </button>
      {open ? (
        <div>
          {beneficiosVivos.map((entitlement) => (
            <ActiveBenefitCard data={data} entitlement={entitlement} key={entitlement.id} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

