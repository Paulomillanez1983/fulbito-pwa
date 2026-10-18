"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { ATRIBUCION_MAPA, ESTILO_MAPA } from "@/lib/map-base";
import { Camera, CheckCircle2, Clipboard, Flag, LoaderCircle, LocateFixed, MapPinned, ShieldPlus, Upload, UserPlus } from "lucide-react";
import { FORMA_DEL_JUGADOR, FrameHiddenInputs, ImageFrameTuner, defaultImageFrame, framePreviewStyle } from "@/components/image-frame-controls";
import type { ImageFrameDraft } from "@/components/image-frame-controls";
import { flushSync, useFormStatus } from "react-dom";
import { tieneProDeEquipo } from "@/lib/beneficios-de-equipo";
import { prepararFotoParaSubir } from "@/lib/heic";
import { storedImageFrameTransform } from "@/lib/image-frame";
import { optimizeImageForUpload, readImageFrameOptions, type ImageFrameOptions, type UploadImagePreset } from "@/lib/image-optimizer";
import { formatPaymentMoney, mergePaymentPlans, paymentAccount } from "@/lib/payments";
import { convertPhotoWithCanvas, describirArchivo } from "@/lib/photo-upload";
import { createPersonCutout, precalentarCutout } from "@/lib/photo-cutout";
import { MOTIVO_CAPTURA_DE_PANTALLA, medirSenalesDeLaFoto, pareceCapturaDePantalla } from "@/lib/foto-de-pantalla";
import { CamaraDeFoto } from "@/components/camara-de-foto";
import { playerPositionCode, playerPositionLabel } from "@/lib/player-position";
import { primerValorConContenido } from "@/lib/primer-valor-con-contenido";
import { getRosterRule } from "@/lib/roster";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { TeamCategoryPicker } from "@/components/team-category-picker";
import type { ArenaData } from "@/lib/types";
import {
  composeInternationalPhone,
  getPhoneCountry,
  normalizeVenuePhoneForCountry,
  normalizeVenueSurfaces,
  primaryVenuePrice,
  readVenueFormatPrices,
  southAmericanPhoneCountries,
  venueSurfaceOptions
} from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso, VenueSurfaceValue } from "@/lib/venue-options";
import type { Map, Marker } from "maplibre-gl";

type ActionMode = "all" | "squad" | "venue" | "result" | "slot" | "self-player";
type MediaBucket = "team-badges" | "player-photos" | "venue-photos";

const mediaPresetByBucket: Record<MediaBucket, UploadImagePreset> = {
  "team-badges": "team_badge",
  "player-photos": "player_photo",
  "venue-photos": "venue_photo"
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

type VenueMediaUpload = {
  coverUrl: string | null;
  logoUrl: string | null;
  markerUrl: string | null;
  cardUrl: string | null;
  heroUrl: string | null;
  galleryUrls: string[];
  frame: ImageFrameOptions | null;
};

function frameForDerivative(frameOptions: ImageFrameOptions | null | undefined, shape: ImageFrameOptions["shape"] = "none") {
  return { ...(frameOptions ?? {}), shape };
}

function neutralImageFrame(shape: ImageFrameOptions["shape"] = "none"): ImageFrameOptions {
  return { shape, zoom: 1, offsetX: 0, offsetY: 0 };
}

type SlotDraft = {
  label: string;
  jersey: number;
  position: string;
};

function mediaInitialFrame(variant: "crest" | "avatar" | "wide" | "square", initialFrame?: unknown): ImageFrameDraft {
  const base = defaultImageFrame(variant);
  const stored = storedImageFrameTransform(initialFrame, base.shape);
  return {
    /*
     * LA FORMA DEL JUGADOR NO VIENE DE LO GUARDADO (16/10/2026).
     *
     * El pedido: "dejemos un solo modelo para lo que son jugadores". Aca esta la mitad que falta cuando se
     * saca el selector, y es la importante: se FUERZA la forma del jugador en el unico lugar donde se arma el
     * marco, que es el que usan las TRES inicializaciones -al montar, al cambiar de jugador y al rearmar la
     * ficha-.
     *
     * Sin esto, una ficha vieja guardada con "Marco" reinyectaria su forma: el selector no se veria, pero la
     * forma vieja volveria a guardarse, y el plantel seguiria mezclando redondos con cuadrados para siempre.
     * El zoom y la posicion NO se tocan: esos son el encuadre que la persona acomoda para centrar su cara, y
     * son suyos.
     */
    shape: variant === "avatar" ? FORMA_DEL_JUGADOR : (stored.shape as ImageFrameDraft["shape"]),
    zoom: stored.zoom,
    offsetX: stored.offsetX,
    offsetY: stored.offsetY
  };
}

/*
 * LOS PUESTOS, AGRUPADOS POR FORMATO DE JUEGO.
 *
 * Son los mismos 18 puestos de siempre: agruparlos no cambia el dato, cambia como se elige. El
 * grupo "Base" son los cuatro puestos que sirven en cualquier cancha y por eso el selector abre ahi.
 */
const playerPositionGroups = [
  {
    id: "base",
    label: "Base",
    options: ["Arquero", "Defensa", "Volante", "Delantero"]
  },
  {
    id: "futbol-5",
    label: "Futbol 5",
    options: ["Cierre", "Ala derecha", "Ala izquierda", "Pivot"]
  },
  {
    id: "futbol-7-11",
    label: "Futbol 7 / 11",
    options: [
      "Defensa central",
      "Lateral derecho",
      "Lateral izquierdo",
      "Carrilero",
      "Volante defensivo",
      "Volante mixto",
      "Mediocampista",
      "Enganche",
      "Extremo derecho",
      "Extremo izquierdo"
    ]
  }
];

/*
 * EL PUESTO QUE VIENE EN LA DIRECCION, ESCRITO COMO LO ESCRIBE LA APP (16/10/2026).
 *
 * El enlace lo arma el club con los nombres del selector ("Arquero"), pero por WhatsApp circula cualquier
 * variante: minusculas, o el texto suelto que alguien escribio. Se traduce UNA vez, con las mismas piezas
 * que usa la ficha: primero el selector, para que el valor que se guarda sea uno de los 18 que la app
 * ofrece; y si no esta ahi, `playerPositionLabel`, que es la traduccion unica del proyecto.
 *
 * Sin esto, medido en la app desplegada: el invitado leia "Te invitan como arquero" -en minuscula, distinto
 * a todos los demas puestos del plantel- y su ficha se guardaba con ese mismo texto.
 */
function puestoDeLaDireccion(puesto: string | undefined): string {
  const crudo = (puesto ?? "").trim();
  if (!crudo) return "";
  const delSelector = playerPositionGroups
    .flatMap((grupo) => grupo.options)
    .find((candidata) => candidata.toLowerCase() === crudo.toLowerCase());
  if (delSelector) return delSelector;
  /* Un puesto que la app no reconoce se muestra tal como vino: mejor el texto del club que inventarle un
     "Jugador" que nadie pidio. */
  return playerPositionCode({ position: crudo }) === "JUG" ? crudo : playerPositionLabel({ position: crudo });
}

/*
 * EL ERROR DE "ESA COLUMNA NO EXISTE TODAVIA", EN LAS DOS FORMAS EN QUE PUEDE LLEGAR (16/10/2026).
 *
 * `42703` es el codigo de POSTGRES. Pero el que llega de verdad por PostgREST es `PGRST204` -"Could not find
 * the 'alias' column of 'profiles' in the schema cache"-, con HTTP 400: PostgREST lo resuelve contra su
 * propia cache de esquema y ni siquiera consulta a Postgres. Medido en la app desplegada el 16/10/2026.
 *
 * Se contemplan los DOS a proposito: el dia que PostgREST recargue la cache y consulte de verdad, el codigo
 * que llega cambia, y no queremos que ese dia el registro de errores se encienda solo.
 *
 * Es el estado ESPERADO mientras la migracion `20261016190000` no este aplicada -el apodo y el dorsal
 * todavia no tienen columna-, asi que no se registra como fallo.
 */
const COLUMNA_TODAVIA_INEXISTENTE = new Set(["42703", "PGRST204"]);

const playerRoleOptions = [
  { value: "player", label: "Jugador", helper: "Ficha normal" },
  { value: "captain", label: "Capitan", helper: "Responsable" }
] as const;

type ReverseGeocodeResult = {
  neighborhood?: string;
  address?: string;
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/*
 * BOTON COMUN, NO EL DESLIZABLE CON LA PELOTA.
 *
 * El equipo se guardaba arrastrando una pelota por una cancha dibujada. Se veia bien y no servia:
 * pedia un gesto que no existe en ninguna otra pantalla de la app, y quien no adivinaba que habia que
 * arrastrar se quedaba mirando un formulario sin boton de guardar.
 *
 * Ahora usa el mismo boton que este bloque ya usa para inscribir (`inline-enroll-button`), asi que la
 * pantalla tiene un solo lenguaje. El estado "guardando" se resuelve con `useFormStatus`, que es
 * exactamente lo que usaba el deslizable por dentro.
 */
function SubmitLabel({ idle, pending }: { idle: string; pending: string }) {
  const { pending: enCurso } = useFormStatus();
  return <>{enCurso ? pending : idle}</>;
}

function SubmitButton({
  idle,
  pending,
  disabled = false,
  disabledLabel
}: {
  idle: string;
  pending: string;
  disabled?: boolean;
  disabledLabel?: string;
}) {
  return (
    <button className="inline-enroll-button" disabled={disabled} type="submit">
      {disabled ? disabledLabel ?? idle : <SubmitLabel idle={idle} pending={pending} />}
    </button>
  );
}

/*
 * EL BOTON DE GUARDAR LA CANCHA, MIENTRAS GUARDA (17/10/2026).
 *
 * Tiene que ser un componente aparte y no el boton suelto de siempre: `useFormStatus` solo lee el
 * estado del formulario si se lo llama desde un HIJO del form, y este archivo entero es el que
 * renderiza el form.
 *
 * Sin esto, el boton se veia igual antes y despues de tocar: nada indicaba que el guardado estaba
 * en curso, asi que tocar de nuevo parecia razonable. Y con dos canchas identicas en la base, quedo
 * claro que no lo era.
 */
function VenueSaveButton({ canSubmit }: { canSubmit: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="venue-save-button" disabled={!canSubmit || pending} type="submit">
      {pending ? (
        <>
          <LoaderCircle className="button-spinner" size={16} /> Publicando...
        </>
      ) : (
        "Publicar mi cancha"
      )}
    </button>
  );
}

function FlagCountrySelect({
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

function MediaField({
  name,
  accept,
  label,
  helper,
  variant = "square",
  currentSrc,
  initialFrame
}: {
  name: string;
  accept: string;
  label: string;
  helper: string;
  variant?: "crest" | "avatar" | "wide" | "square";
  currentSrc?: string | null;
  initialFrame?: unknown;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [filename, setFilename] = useState("");
  const [frame, setFrame] = useState<ImageFrameDraft>(() => mediaInitialFrame(variant, initialFrame));
  const [status, setStatus] = useState("");
  /*
   * LA FOTO QUE SE RECHAZO, GUARDADA PARA PODER VOLVER ATRAS (16/10/2026).
   *
   * El aviso NO puede dejar a nadie sin salida: si la persona esta segura de que su foto es buena -o si el
   * detector se equivoco-, "Usar igual" la sube. Un falso positivo nunca puede prohibir una foto legitima.
   */
  const [rechazo, setRechazo] = useState<{ archivo: File; motivo: string } | null>(null);
  /* Sacarse la foto aca mismo, con la silueta de guia. Ver `components/camara-de-foto.tsx`. */
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  /* El archivo que la persona ya eligio o se saco con la camara, para poder volver a ponerlo si un re-render
     se lo lleva del input. Ver el comentario largo en `setInputFile`. */
  const archivoElegidoRef = useRef<File | null>(null);
  const initialFrameKey = JSON.stringify(initialFrame ?? null);

  useEffect(() => {
    setFrame(mediaInitialFrame(variant, initialFrame));
  }, [initialFrameKey, variant]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function setPreviewFromFile(file?: File | null, sinRevisar = false) {
    setFilename(file?.name ?? "");
    if (!file) {
      setStatus("");
      setPreview((current) => {
        if (current) URL.revokeObjectURL(current);
        return null;
      });
      return;
    }

    /*
     * LA CAPTURA DE PANTALLA NO ENTRA (16/10/2026).
     *
     * Medido en las fotos reales del equipo de prueba: de tres jugadores con foto, DOS habian subido una foto
     * de una pantalla. En un circulo de 34 px eso es una mancha, y el que la mira no piensa "subi una foto
     * mala": piensa "la app se ve mal". Y el recorte de fondo encima le acertaba a esas dos y fallaba en la
     * unica foto real, o sea que sin este filtro la app premiaba lo que hay que rechazar.
     *
     * SOLO EN `avatar`, que es la foto del jugador. El escudo del equipo (`crest`) es un PNG sin datos de
     * camara POR NATURALEZA -un logo lo es-, asi que aplicarle la misma regla impediria subir escudos.
     *
     * Y el rechazo es reversible a proposito: ver "Usar igual", mas abajo.
     */
    if (variant === "avatar" && !sinRevisar) {
      const senales = await medirSenalesDeLaFoto(file);
      if (pareceCapturaDePantalla(senales)) {
        setRechazo({ archivo: file, motivo: MOTIVO_CAPTURA_DE_PANTALLA });
        setFilename("");
        setStatus("");
        setPreview((actual) => {
          if (actual) URL.revokeObjectURL(actual);
          return null;
        });
        /* Se saca del input: si quedara ahi, viajaria con el formulario y se guardaria igual. */
        if (inputRef.current) inputRef.current.value = "";
        return;
      }
    }

    /*
      Un HEIC no lo puede mostrar el navegador (medido en Android), asi que la previa salia ROTA:
      el usuario elegia su foto y veia un cuadro vacio, o sea "no funciona".

      Se convierte ACA, al elegir el archivo, y no al guardar. Son dos ventajas: la previa se ve de
      verdad, y el formulario ya lleva el archivo convertido, asi que el guardado no repite los
      segundos de conversion.
    */
    setStatus("Preparando la foto...");
    const listo = await prepararFotoParaSubir(file);
    if (listo !== file) setInputFile(listo);

    setStatus("Ajusta el zoom y la posicion antes de guardar.");
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(listo);
    });
  }

  function setInputFile(file: File) {
    if (!inputRef.current) return;
    /*
     * EL ARCHIVO SE RECUERDA, Y NO ES UN LUJO (16/10/2026).
     *
     * DEFECTO MEDIDO EN EL TELEFONO: al sacarse una foto con la camara, la previa la mostraba y el marco
     * viajaba, pero el input terminaba con CERO archivos. El formulario se enviaba sin la foto, y la ficha se
     * guardaba sin cambiarla -con las mismas imagenes de antes-. O sea: la persona se sacaba la foto, la veia,
     * guardaba... y su foto no se guardaba.
     *
     * La causa: asignar `input.files` con un `DataTransfer` deja el archivo en el NODO, no en React. Cualquier
     * re-render que recree ese nodo -cerrar la camara, o el refresco que sigue al guardado- se lleva el
     * archivo puesto, sin decir nada. Y no alcanza con asignarlo una vez mas al capturar: tiene que volver a
     * quedar puesto cada vez que el nodo pueda haber cambiado.
     */
    archivoElegidoRef.current = file;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    inputRef.current.files = transfer.files;
  }

  /*
   * El seguro del punto anterior: despues de CADA render se comprueba que el input siga teniendo el archivo
   * elegido, y si un re-render se lo llevo, se lo vuelve a poner. Sin lista de dependencias A PROPOSITO: la
   * pregunta es "¿sigue estando?", y eso hay que preguntarlo en cada render, no solo cuando cambia algo que
   * creemos conocer.
   *
   * Es mas barato de lo que parece: si el archivo esta donde tiene que estar, la comprobacion son dos
   * comparaciones y no toca el DOM.
   */
  useEffect(() => {
    const elegido = archivoElegidoRef.current;
    if (elegido && inputRef.current && inputRef.current.files?.[0] !== elegido) {
      setInputFile(elegido);
    }
  });

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    void setPreviewFromFile(file);
  }

  async function editCurrentImage() {
    if (!currentSrc) return;
    setStatus("Preparando la foto actual...");
    try {
      const response = await fetch(currentSrc);
      if (!response.ok) throw new Error("No se pudo leer la imagen actual.");
      const blob = await response.blob();
      const extension = blob.type.includes("png")
        ? "png"
        : blob.type.includes("webp")
          ? "webp"
          : blob.type.includes("avif")
            ? "avif"
            : "jpg";
      const file = new File([blob], `${name}-actual.${extension}`, { type: blob.type || "image/jpeg" });
      setInputFile(file);
      setFrame(mediaInitialFrame(variant, initialFrame));
      void setPreviewFromFile(file);
      setStatus("Listo. Ya podés acomodar tu foto.");
    } catch {
      setStatus("No pudimos abrir tu foto. Probá con otra.");
    }
  }

  function autoFrame() {
    setFrame((current) => ({ ...defaultImageFrame(variant), shape: current.shape }));
    setStatus("Autoencuadre aplicado. Podes ajustar fino si hace falta.");
  }

  return (
    <div className={`media-frame-field media-frame-field--${variant}`}>
      <label className={`media-field media-field--${variant}`}>
        <input accept={accept} name={name} onChange={onFileChange} ref={inputRef} type="file" />
        <FrameHiddenInputs frame={frame} name={name} />
        <span className="media-field__preview" data-frame-shape={frame.shape} style={framePreviewStyle(frame)}>
          {preview ? <img alt="" src={preview} /> : currentSrc ? <img alt="" src={currentSrc} /> : <Camera size={20} />}
        </span>
        <span className="media-field__copy">
          <strong>{label}</strong>
          {/*
            EL NOMBRE DEL ARCHIVO NO SE MUESTRA (16/10/2026), y antes SI se mostraba: al elegir una foto del
            telefono o al sacarla con la camara, ahi abajo aparecia "IMG_20261016_181100.webp" o
            "fulbito-camara.webp" -con la extension incluida-. O sea: la app le contaba a la persona como
            guarda las cosas por dentro, que es justo lo que no tiene por que saber. Ahora dice lo unico que
            le importa, y en sus palabras: que ya eligio una foto.
          */}
          <small>{filename ? "Foto elegida." : currentSrc ? "Tocá para elegir otra foto." : helper}</small>
        </span>
      </label>
      <div className="media-field-actions">
        {/*
          SACARSE LA FOTO ES LA PRIMERA OPCION, Y VA PRIMERO (16/10/2026).
          Es la unica que puede GARANTIZAR el encuadre: la carta recorta el 8% de cada lado, y eso se decide
          al sacar la foto, no despues. Por eso va antes que "elegir de la galeria" -que es el cargador de
          arriba- y solo en la foto del jugador: el escudo del equipo es un logo, no tiene cara ni encuadre.
        */}
        {variant === "avatar" ? (
          <button className="media-field-actions__camara" onClick={() => setCamaraAbierta(true)} type="button">
            Sacarme una foto
          </button>
        ) : null}
        {currentSrc ? (
          <button onClick={editCurrentImage} type="button">
            Editar foto actual
          </button>
        ) : null}
        <button onClick={autoFrame} type="button">
          Hacerlo automaticamente
        </button>
      </div>
      {rechazo ? (
        <div className="media-field-rechazo" role="alert">
          <strong>Esa foto no va a quedar bien</strong>
          <span>{rechazo.motivo}</span>
          <button
            onClick={() => {
              const archivo = rechazo.archivo;
              setRechazo(null);
              /*
               * Se devuelve al input antes de seguir: al rechazarla se limpio, y si no volviera a viajar con
               * el formulario, la persona elegiria "usar igual" y la foto no se guardaria.
               */
              setInputFile(archivo);
              void setPreviewFromFile(archivo, true);
            }}
            type="button"
          >
            Usar igual
          </button>
        </div>
      ) : null}
      {preview || currentSrc ? (
        <ImageFrameTuner
          allowNoShape={variant === "wide" || variant === "square"}
          frame={frame}
          label={variant === "avatar" ? "Ajusta rostro" : variant === "crest" ? "Ajusta escudo" : "Ajusta imagen"}
          onFrameChange={setFrame}
          variant={variant}
        />
      ) : null}
      {camaraAbierta ? (
        <CamaraDeFoto
          onCapturar={(archivo) => {
            setCamaraAbierta(false);
            /*
             * La captura entra por el MISMO camino que una foto elegida de la galeria: asi pasa por el recorte
             * de fondo y por el optimizador que la deja en WebP con los tres tamaños. Dos caminos serian dos
             * calidades de foto distintas en la misma app, que es exactamente lo que no puede pasar.
             */
            setInputFile(archivo);
            void setPreviewFromFile(archivo);
          }}
          onCerrar={() => setCamaraAbierta(false)}
        />
      ) : null}
      {status ? <p className="media-field-status">{status}</p> : null}
    </div>
  );
}

function PlayerPhotoGuide() {
  return (
    <aside className="player-photo-guide" aria-label="Guia para foto de jugador">
      <span><Camera size={18} /></span>
      <div>
        <strong>Foto ideal para tu carta</strong>
        <small>Usa buena luz, mira de frente o 3/4, cuerpo medio, celular vertical y deja aire arriba de la cabeza. Si el fondo es simple, la carta queda mucho mas limpia.</small>
      </div>
      <ul>
        <li>Evita fotos oscuras o muy lejanas.</li>
        <li>No tapes la cara con gorra, lentes o sombras.</li>
        <li>Ajusta zoom y posicion antes de guardar.</li>
      </ul>
    </aside>
  );
}

/*
 * ELEGIR EL PUESTO EN DOS PASOS, NO EN UNO.
 *
 * Antes los 18 puestos se dibujaban juntos, en tres bloques con su titulo. En un telefono eso son
 * casi nueve filas de botones: la ficha del jugador se comia la pantalla entera y el que la abria
 * tenia que leer todo para encontrar el suyo. La pantalla se veia larga y mezclada no por tener
 * muchos datos, sino por mostrar de una vez cosas que se usan de a una.
 *
 * Ahora primero se elige el formato —Base, Futbol 5 o Futbol 7/11— y se dibujan solo los puestos de
 * ese formato. La pantalla abre en el grupo del puesto ya elegido, asi que quien ya tiene puesto lo
 * ve marcado; el que todavia no eligio abre en "Base", que son cuatro botones.
 *
 * Los 18 puestos siguen estando: cambia cuantos se ven a la vez, no cuantos existen.
 */
function PlayerPositionPicker({
  value,
  onChange
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const grupoDelPuesto = playerPositionGroups.find((group) => group.options.includes(value));
  const [grupoAbierto, setGrupoAbierto] = useState(grupoDelPuesto?.id ?? playerPositionGroups[0].id);

  /*
   * Si el puesto cambia desde afuera —el formulario se rearma cuando se abre la ficha de otro
   * equipo—, el selector sigue mostrando el grupo correcto. Si el que cambia es el grupo elegido a
   * mano, esto no hace nada: el puesto no cambio.
   */
  useEffect(() => {
    const grupo = playerPositionGroups.find((candidato) => candidato.options.includes(value));
    if (grupo) setGrupoAbierto(grupo.id);
  }, [value]);

  const grupo = playerPositionGroups.find((candidato) => candidato.id === grupoAbierto) ?? playerPositionGroups[0];

  return (
    <section className="player-position-picker" aria-label="Seleccionar posicion">
      {/*
        El campo oculto que viaja con el formulario NO vive aca (16/10/2026): vive en el formulario. Con el
        input adentro, ocultar el selector cuando el invitado acepta el puesto ofrecido se llevaba puesto el
        `position`, y la ficha se guardaba SIN puesto. El campo se mudo, no se duplico.
      */}
      <span className="player-position-picker__label">Tu puesto</span>
      {/* El grupo que ya tiene el puesto elegido se marca en dorado: si el que mira esta en otro
          grupo, igual se ve donde quedo su puesto. */}
      <div className="player-position-picker__tabs" role="group" aria-label="Formato del puesto">
        {playerPositionGroups.map((candidato) => (
          <button
            aria-pressed={candidato.id === grupoAbierto}
            className={`${candidato.id === grupoAbierto ? "is-active" : ""} ${candidato.options.includes(value) ? "is-picked" : ""}`.trim()}
            key={candidato.id}
            onClick={() => setGrupoAbierto(candidato.id)}
            type="button"
          >
            {candidato.label}
          </button>
        ))}
      </div>
      <div className="player-position-picker__options">
        {grupo.options.map((position) => (
          <button
            aria-pressed={value === position}
            className={value === position ? "is-active" : ""}
            key={position}
            onClick={() => onChange(position)}
            type="button"
          >
            {position}
          </button>
        ))}
      </div>
    </section>
  );
}

function PlayerRolePicker({
  value,
  onChange
}: {
  value: "player" | "captain";
  onChange: (value: "player" | "captain") => void;
}) {
  return (
    <section className="player-role-picker" aria-label="Rol dentro del club">
      <input name="playerRole" type="hidden" value={value} />
      <span>Rol de tu ficha</span>
      <div>
        {playerRoleOptions.map((option) => (
          <button
            aria-pressed={value === option.value}
            className={value === option.value ? "is-active" : ""}
            key={option.value}
            onClick={() => onChange(option.value)}
            type="button"
          >
            <strong>{option.label}</strong>
            <small>{option.helper}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

/*
 * LAS TRES CASILLAS DE FOTOS.
 *
 * Antes esto era un marco apilado con un ajustador de encuadre: elegir la forma del marco, mover el
 * recorte, decidir cual de las tres fotos arma el logo. Tres decisiones de diseño grafico antes de
 * publicar una cancha, y ninguna era obligatoria. Un dueño que abre el alta desde la cancha, con el
 * telefono en una mano, no tiene por que elegir una forma de marco.
 *
 * Ahora son tres casillas iguales. Se toca la primera, se elige la foto, se toca la segunda. La primera
 * es la portada y arma el logo, y eso lo dice la casilla misma —no un ajustador que aparece despues—.
 *
 * SE SUBEN EN WEBP: el `accept` ya lo pedia y sigue igual. La foto queda liviana sin que nadie tenga que
 * convertir nada, y el que la mira por datos moviles no la espera.
 *
 * Una casilla vacia no es un error: es el lugar donde todavia no hay nada. Por eso no se pinta en rojo
 * ni dice "falta": dice "sumá", que es lo que se puede hacer ahi.
 */
function VenueGalleryField({
  previews,
  onPreviewsChange
}: {
  previews: string[];
  onPreviewsChange: (previews: string[]) => void;
}) {
  /*
   * UN RECUADRO POR FOTO, Y UN LUGAR PARA DECIR QUE PASO CON CADA UNA.
   *
   * Antes, elegir una foto que el telefono no dejaba abrir no producia ninguna senal: el recuadro quedaba
   * como estaba y la persona creia que la habia cargado. El aviso va en la etiqueta del propio recuadro,
   * que es donde esta mirando, y se limpia solo cuando esa foto se reemplaza por una que si se pudo leer.
   */
  const [avisos, setAvisos] = useState<string[]>(["", "", ""]);

  return (
    <div className="venue-photo-slots" role="group" aria-label="Fotos de la cancha">
      {[0, 1, 2].map((indice) => {
        const preview = previews[indice];
        const etiqueta = indice === 0 ? "Portada" : `Foto ${indice + 1}`;
        return (
          <label className={`venue-photo-slot ${preview ? "is-filled" : ""}`} key={indice}>
            {/*
              `image/*` y no una lista de formatos: con la lista, la foto HEIC del telefono no se podia NI
              ELEGIR -el selector del sistema la esconde-, por mas que la subida sepa convertirla.
            */}
            <input
              accept="image/*"
              aria-label={etiqueta}
              name="venueGalleryFiles"
              onChange={async (event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                const siguientes = [...previews];
                try {
                  /*
                    La previa NO puede ser el archivo del telefono: un HEIC no lo dibuja el navegador y el
                    recuadro saldria roto. Se convierte aca, al elegir, y el archivo ya convertido reemplaza
                    al original dentro del propio input, asi que la subida tampoco depende de un permiso que
                    se vence.
                  */
                  const listo = await prepararFotoParaSubir(file);
                  if (listo !== file) {
                    const transfer = new DataTransfer();
                    transfer.items.add(listo);
                    input.files = transfer.files;
                  }
                  if (siguientes[indice]) URL.revokeObjectURL(siguientes[indice]);
                  siguientes[indice] = URL.createObjectURL(listo);
                  setAvisos((actuales) => actuales.map((aviso, posicion) => (posicion === indice ? "" : aviso)));
                } catch {
                  /*
                    El aviso va en la MISMA etiqueta del recuadro, que es donde el usuario esta mirando, y el
                    input queda vacio: sin archivo, la subida no vuelve a intentar leer lo que no se puede leer.
                  */
                  input.value = "";
                  if (siguientes[indice]) {
                    URL.revokeObjectURL(siguientes[indice]);
                    siguientes[indice] = "";
                  }
                  setAvisos((actuales) =>
                    actuales.map((aviso, posicion) =>
                      posicion === indice ? `No pudimos abrir esta foto (${describirArchivo(file)}). Elegi otra.` : aviso
                    )
                  );
                }
                onPreviewsChange(siguientes);
              }}
              type="file"
            />
            {preview ? <img alt="" src={preview} /> : <Camera size={20} />}
            <small>{avisos[indice] || (preview ? etiqueta : indice === 0 ? "Sumá la portada" : "Sumá otra foto")}</small>
          </label>
        );
      })}
    </div>
  );
}

function ProofUploadField({
  ready,
  onReady
}: {
  ready: boolean;
  onReady: (ready: boolean) => void;
}) {
  return (
    <label className={`proof-upload proof-upload--venue ${ready ? "is-sent" : ""}`}>
      <Upload size={17} />
      <span>{ready ? "Comprobante adjunto" : "Adjuntar comprobante"}</span>
      <input
        accept="image/*,application/pdf"
        name="venueProofFile"
        onChange={(event) => onReady(Boolean(event.target.files?.[0]))}
        type="file"
      />
    </label>
  );
}

function InlineVenuePaymentAccount({ amount, periodLabel = "mes" }: { amount: number; periodLabel?: string }) {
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
    <div className="inline-payment-account venue-payment-account">
      <span>{amount > 0 ? `Transferi ${formatPaymentMoney(amount)} por ${periodLabel} y adjunta el comprobante` : "Bonificacion activa: no hace falta transferencia inicial."}</span>
      {amount > 0 ? (
        <>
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
          <button className="mercado-pago-soon" disabled type="button" aria-disabled="true">
            <span className="mp-brand">
              <img alt="Mercado Pago" src="/brands/mercado-pago.svg" />
              <span>Mercado Pago</span>
            </span>
            <small>Proximamente</small>
            <span className="mp-helper">Checkout automatico</span>
          </button>
        </>
      ) : null}
      {copied ? <small>{copied}</small> : null}
    </div>
  );
}

function VenueModePreview({
  mode,
  surfaces,
  amount,
  images = [],
  name,
  address,
  phone
}: {
  mode: "simple" | "pro";
  surfaces: VenueSurfaceValue[];
  amount?: number;
  images?: string[];
  name?: string;
  address?: string;
  phone?: string;
}) {
  const pro = mode === "pro";
  const displayName = name?.trim() || (pro ? "Arena Fulbito Norte" : "Cancha del barrio");
  const displayAddress = address?.trim() || "Direccion visible en el mapa";
  const displayPhone = phone?.trim() || "WhatsApp visible";
  const selectedLabels = surfaces
    .map((surface) => venueSurfaceOptions.find((option) => option.value === surface)?.label ?? surface)
    .join(" + ");

  return (
    <section className={`venue-mode-preview venue-mode-preview--${mode}`} aria-live="polite">
      <div className="venue-mode-preview__copy">
        <span>{pro ? "Vista Cancha PRO" : "Vista gratis"}</span>
        <strong>{pro ? "Asi queda publicada destacada" : "Asi queda publicada simple"}</strong>
        <p>
          {pro
            ? "Foto o logo, precios por formato, boton de WhatsApp, mapa destacado y aparicion en carteleria LED."
            : "Ubicacion real, nombre de la sede y WhatsApp. Sin foto ni publicidad para cuidar storage."}
        </p>
      </div>
      <div className="venue-preview-card" aria-hidden="true">
        <div className="venue-preview-card__media">
          <span>{pro ? "PRO" : "GRATIS"}</span>
          {pro && images[0] ? (
            <img alt="" src={images[0]} />
          ) : (
            <div className="venue-preview-field">
              <i />
              <b>{pro ? "FOTO / LOGO" : "PIN"}</b>
            </div>
          )}
        </div>
        <div className="venue-preview-card__info">
          <small>{pro ? "Cancha destacada" : "Registro basico"}</small>
          <strong>{displayName}</strong>
          <em>{displayAddress}</em>
          <span>{selectedLabels || "5 vs 5"}</span>
          <div>
            <b>{pro && amount ? `${formatPaymentMoney(amount)} / mes` : displayPhone}</b>
            <b>{pro ? "Precio por hora" : "Mapa 50 km"}</b>
          </div>
        </div>
      </div>
      {pro ? (
        <div className="venue-preview-gallery" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <span key={index}>
              {images[index] ? <img alt="" src={images[index]} /> : <i>{index + 1}</i>}
            </span>
          ))}
        </div>
      ) : null}
      <div className="venue-preview-strip" aria-hidden="true">
        <span>{pro ? "LED SPONSOR" : "SIN LED"}</span>
        <strong>{pro ? "TU CANCHA EN FULBITO ARENA" : "UBICACION + CONTACTO"}</strong>
      </div>
    </section>
  );
}

async function optimizeProofFile(file: File) {
  if (file.type === "application/pdf" || !file.type.startsWith("image/")) return file;
  /*
   * El comprobante es la foto de una transferencia, y esa foto sale del mismo telefono que todo lo demas:
   * pasa por el puente HEIC como las otras. `prepararFotoParaSubir` es idempotente, asi que si el archivo
   * ya viene convertido no se hace ningun trabajo de mas.
   */
  return optimizeImageForUpload(await prepararFotoParaSubir(file), "payment_proof");
}

function VenueLocationPicker({
  barrio,
  direccion,
  onReadyChange
}: {
  barrio?: string;
  direccion?: string;
  onReadyChange?: (ready: boolean) => void;
}) {
  /*
    EL MAPA YA NO ARRANCA CON UN PIN EN BUENOS AIRES (18/10/2026).

    Arrancaba en CABA (-34.6037, -58.3816) y ADEMAS dibujaba el pin ahi. Para una cancha de Villa
    Allende eso es peor que un mapa vacio: se ve un pin puesto, con su circulo y todo, y el dueno
    puede creer que esa es su ubicacion y guardar coordenadas de otra provincia. El estado decia
    "Pendiente" en letra chica, pero la pantalla mostraba un punto.

    Ahora el mapa se abre en el centro de Cordoba -donde estan las canchas publicadas- y NO dibuja
    ningun pin hasta que hay un punto de verdad: el domicilio geocodificado, el toque en el mapa, la
    ubicacion actual o el arrastre. Sin punto no hay pin; no hay nada que confundir.
  */
  const [coordinates, setCoordinates] = useState({ latitude: -31.31, longitude: -64.2753 });
  const [buscandoDireccion, setBuscandoDireccion] = useState(false);
  const [locationReady, setLocationReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [status, setStatus] = useState("Todavía no marcaste el punto. Podés ubicar tu domicilio, usar tu ubicación actual o tocar el mapa.");
  const mapNode = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const maplibreRef = useRef<typeof import("maplibre-gl") | null>(null);
  /*
   * Si el punto lo puso la persona -toco el mapa, arrastro el pin, uso su ubicacion-, el domicilio
   * deja de mandar. Sin esta marca, corregir una letra del domicilio devolveria el pin a la
   * direccion geocodificada y borraria el ajuste hecho a mano.
   */
  const puntoManualRef = useRef(false);
  const geocodeRequestRef = useRef(0);
  /* El listener del toque en el mapa y su nodo, para poder desengancharlos al desmontar. */
  const puntoDelMapaRef = useRef<((event: MouseEvent) => void) | null>(null);
  const nodoDelMapaRef = useRef<HTMLDivElement | null>(null);

  /**
   * EL PIN NACE RECIEN CUANDO HAY UN PUNTO (18/10/2026).
   *
   * Antes el marcador se creaba al montar el mapa, en las coordenadas iniciales. Por eso habia un
   * pin en Buenos Aires antes de que la persona tocara nada. Ahora se crea la primera vez que hay
   * un punto real y, a partir de ahi, se reusa: el que arrastra sigue siendo el mismo objeto.
   */
  function asegurarMarcador(point: { latitude: number; longitude: number }) {
    if (markerRef.current || !mapRef.current || !maplibreRef.current) return markerRef.current;

    const markerNode = document.createElement("span");
    markerNode.className = "venue-picker-marker";
    markerNode.innerHTML = "<i></i>";

    const marker = new maplibreRef.current.Marker({ element: markerNode, draggable: true })
      .setLngLat([point.longitude, point.latitude])
      .addTo(mapRef.current);

    marker.on("dragend", () => {
      const moved = marker.getLngLat();
      /* El pin lo movio la persona: desde aca, el domicilio no vuelve a moverlo. */
      puntoManualRef.current = true;
      setMapPoint({ latitude: Number(moved.lat.toFixed(6)), longitude: Number(moved.lng.toFixed(6)) });
      setStatus("Ubicación ajustada desde el pin.");
    });

    markerRef.current = marker;
    return marker;
  }

  function setMapPoint(next: { latitude: number; longitude: number }, ready = true) {
    setCoordinates(next);
    setLocationReady(ready);
    /* El formulario necesita saber si ya hay ubicacion para poder decir que falta. */
    onReadyChange?.(ready);
    asegurarMarcador(next)?.setLngLat([next.longitude, next.latitude]);
    mapRef.current?.flyTo({ center: [next.longitude, next.latitude], zoom: ready ? 15 : 12.4 });
    if (ready) {
      void reverseGeocode(next);
    }
  }

  /*
    OJO: esta funcion vive FUERA del componente, asi que no ve el estado del formulario y escribe
    directo en el DOM. Esta bien, pero tiene que disparar el evento "input" para que React se entere:
    el barrio y los horarios ahora son campos con defaultValue + onChange, y sin el evento el estado
    quedaria vacio y el valor se perderia en el proximo re-montaje.
    Esa cadena (DOM -> evento -> estado -> defaultValue) es justo lo que impide que el formulario
    quede a medias despues de un error.
  */
  function setInputValue(name: string, value: string) {
    if (!mapNode.current || !value) return;
    const form = mapNode.current.closest("form");
    const input = form?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (!input || (input.type !== "hidden" && input.value)) return;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function reverseGeocode(point: { latitude: number; longitude: number }) {
    const requestId = geocodeRequestRef.current + 1;
    geocodeRequestRef.current = requestId;
    setGeocoding(true);
    try {
      const params = new URLSearchParams({
        lat: String(point.latitude),
        lon: String(point.longitude)
      });
      const response = await fetch(`/api/reverse-geocode?${params.toString()}`);
      if (!response.ok) throw new Error("No se pudo leer la direccion.");
      const result = (await response.json()) as ReverseGeocodeResult;
      if (geocodeRequestRef.current !== requestId) return;
      setInputValue("venueNeighborhood", result.neighborhood ?? "");
      setInputValue("venueAddress", result.address ?? "");
      setStatus(result.neighborhood || result.address ? "Ubicación tomada y datos sugeridos. Si no es exacta, arrastrá el pin." : "Ubicación tomada. Completá barrio y dirección a mano.");
    } catch {
      if (geocodeRequestRef.current === requestId) {
        setStatus("Ubicación tomada. No se pudo sugerir la dirección; completala a mano.");
      }
    } finally {
      if (geocodeRequestRef.current === requestId) setGeocoding(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      if (!mapNode.current) return;
      const maplibregl = await import("maplibre-gl");
      if (cancelled || !mapNode.current) return;

      maplibreRef.current = maplibregl;

      const map = new maplibregl.Map({
        container: mapNode.current,
        style: ESTILO_MAPA,
        center: [coordinates.longitude, coordinates.latitude],
        zoom: 12.4,
        /* La atribucion estaba APAGADA (`attributionControl: false`), que es una de las dos cosas que
           los terminos del proveedor prohiben. Ahora se muestra, resumida en el boton (i) para que no
           tape el mapa. Aca el mapa es un selector con el pin arrastrable: sigue sin arrastre ni zoom,
           y eso es correcto — la tarea es mover el pin, no pasearse. */
        attributionControl: { compact: true, customAttribution: ATRIBUCION_MAPA },
        dragPan: false,
        dragRotate: false,
        scrollZoom: false,
        touchZoomRotate: false,
        doubleClickZoom: false,
        keyboard: false
      });

      /*
       * EL TOQUE EN EL MAPA, SIN DEPENDER DEL PIPELINE TACTIL DE MAPLIBRE (16/10/2026).
       *
       * DEFECTO MEDIDO EN EL TELEFONO: el copy dice "toca el mapa o arrastra el pin para confirmar
       * la sede", y TOCAR EL MAPA NO HACIA NADA. `latitude` y `longitude` seguian vacias y el estado
       * seguia en "PENDIENTE"; solo funcionaba "Usar mi ubicacion actual". La instruccion principal
       * de la pantalla era inoperante.
       *
       * La causa esta en la configuracion del mapa, tres lineas mas arriba: `touchZoomRotate: false`
       * y `dragPan: false` desarman el manejo tactil, y el evento `click` de MapLibre en movil sale
       * de ese mismo pipeline. En escritorio andaba; en el telefono, no.
       *
       * La solucion no es reencender gestos que no queremos (aqui la tarea es mover el pin, no
       * pasearse por el mapa): es escuchar el toque en el CONTENEDOR y traducir el punto con
       * `map.unproject`, que no depende de ningun gesto. Es el mismo mapa, con un camino de entrada
       * que no se puede desactivar por configuracion.
       */
      const node = mapNode.current;
      const pickPoint = (clientX: number, clientY: number) => {
        const rect = node.getBoundingClientRect();
        const point = map.unproject([clientX - rect.left, clientY - rect.top]);
        puntoManualRef.current = true;
        setMapPoint({
          latitude: Number(point.lat.toFixed(6)),
          longitude: Number(point.lng.toFixed(6))
        });
        setStatus("Ubicación confirmada desde el mapa.");
      };
      const onPickPoint = (event: MouseEvent) => pickPoint(event.clientX, event.clientY);
      node.addEventListener("click", onPickPoint);
      puntoDelMapaRef.current = onPickPoint;
      nodoDelMapaRef.current = node;

      mapRef.current = map;
    }

    mountMap();
    return () => {
      cancelled = true;
      if (nodoDelMapaRef.current && puntoDelMapaRef.current) {
        nodoDelMapaRef.current.removeEventListener("click", puntoDelMapaRef.current);
      }
      puntoDelMapaRef.current = null;
      nodoDelMapaRef.current = null;
      markerRef.current?.remove();
      mapRef.current?.remove();
    };
  }, []);

  /*
   * UBICAR EL DOMICILIO QUE YA ESCRIBIO (17/10/2026).
   *
   * Medido en el telefono: el mapa arrancaba en CABA para una cancha de Villa Allende, y el dueño
   * tenia que arrastrar el pin media provincia. Mientras tanto, la pantalla ya le habia pedido el
   * domicilio — el dato que resuelve exactamente eso — y no lo usaba.
   *
   * Si no la encuentra, NO es un error: muchas canchas de barrio no estan en el mapa. Se dice y se
   * deja el camino de siempre: tocar el mapa. Nunca se bloquea el alta por esto.
   */
  async function locateAddress() {
    const consulta = (direccion ?? "").trim();
    if (consulta.length < 5) {
      setStatus("Escribi la calle y el numero en el paso anterior, y volve a intentar.");
      return;
    }

    setBuscandoDireccion(true);
    setStatus("Buscando la dirección en el mapa...");
    try {
      const params = new URLSearchParams({ q: consulta });
      if (barrio?.trim()) params.set("barrio", barrio.trim());
      const response = await fetch(`/api/geocodificar?${params.toString()}`);
      const result = (await response.json().catch(() => ({}))) as {
        encontrada?: boolean;
        latitude?: number;
        longitude?: number;
        motivo?: string;
        neighborhood?: string;
      };
      if (!response.ok) throw new Error(result.motivo || "No pudimos consultar el mapa.");
      if (!result.encontrada || typeof result.latitude !== "number" || typeof result.longitude !== "number") {
        setStatus(result.motivo || "No encontramos esa dirección. Toca el mapa para marcar la cancha.");
        return;
      }
      setMapPoint({ latitude: result.latitude, longitude: result.longitude });
      setStatus(
        `Ubicada${result.neighborhood ? ` en ${result.neighborhood}` : ""}. Si no es exacta, arrastrá el pin hasta la entrada.`
      );
    } catch (fallo) {
      setStatus(fallo instanceof Error ? fallo.message : "No pudimos consultar el mapa.");
    } finally {
      setBuscandoDireccion(false);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setStatus("Tu navegador no permite tomar tu ubicación. Tocá el mapa para marcar la cancha.");
      return;
    }

    setLocating(true);
    setStatus("Buscando tu ubicacion actual...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = {
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6))
        };
        puntoManualRef.current = true;
        setMapPoint(next);
        setStatus("Ubicación actual tomada. Si no es exacta, arrastrá el pin hasta la entrada.");
        setLocating(false);
      },
      () => {
        setStatus("No se pudo tomar tu ubicación. Tocá el mapa o mové el pin.");
        setLocating(false);
      },
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 12000 }
    );
  }

  /*
    EL DOMICILIO UBICA EL PIN SOLO, MIENTRAS NADIE LO HAYA MOVIDO (18/10/2026).

    El dato que resuelve la ubicacion ya se pide en el paso 1: el domicilio. Pedirlo y despues
    obligar a buscar la dirección a mano en un mapa era trabajo repetido — y con el mapa arrancando
    en otra ciudad, el resultado era un pin en el lugar equivocado.

    Se espera a que la persona deje de escribir (900 ms) para no consultar en cada tecla. Si el
    domicilio cambia, se vuelve a ubicar: el pin sigue lo que dice el campo. En cuanto el punto lo
    pone la persona —toque en el mapa, arrastre del pin, ubicacion actual—, esto se apaga y no
    vuelve a moverlo nunca.

    Si la dirección no se encuentra, no se rompe nada: queda el mensaje y los botones de siempre.
  */
  const domicilioIntentadoRef = useRef("");
  useEffect(() => {
    if (puntoManualRef.current) return;
    const consulta = (direccion ?? "").trim();
    if (consulta.length < 8) return;
    if (domicilioIntentadoRef.current === consulta) return;

    const espera = window.setTimeout(() => {
      domicilioIntentadoRef.current = consulta;
      void locateAddress();
    }, 900);

    return () => window.clearTimeout(espera);
    // `locateAddress` lee las props del componente; con `direccion` y `barrio` en las dependencias
    // ya se re-ejecuta cuando corresponde.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direccion, barrio]);

  return (
    <div className="venue-picker">
      <input name="latitude" type="hidden" value={locationReady ? coordinates.latitude : ""} />
      <input name="longitude" type="hidden" value={locationReady ? coordinates.longitude : ""} />
      <div className="venue-location-tools">
        <button disabled={locating} onClick={useCurrentLocation} type="button">
          {locating ? <LoaderCircle className="button-spinner" size={16} /> : <LocateFixed size={16} />}
          {locating ? "Buscando..." : "Mi ubicación"}
        </button>
        <button disabled={buscandoDireccion} onClick={locateAddress} type="button">
          {buscandoDireccion ? <LoaderCircle className="button-spinner" size={16} /> : <MapPinned size={16} />}
          {buscandoDireccion ? "Ubicando..." : "Mi domicilio"}
        </button>
        {/*
          ESTADO EN CASTELLANO LLANO (18/10/2026).

          Decia "PENDIENTE" / "UBICACION LISTA", en mayusculas y en jerga de sistema: el dueno de
          una cancha de barrio no tiene por que adivinar que significa "pendiente" ni que se supone
          que falta. Ahora dice si el punto esta marcado o no, y nada mas.
        */}
        <span className={locationReady ? "is-ready" : ""}>{geocoding ? "Leyendo la zona" : locationReady ? "Ubicación marcada" : "Sin marcar"}</span>
      </div>
      <div className="venue-picker__map" ref={mapNode} />
      <p>{status}</p>
      <small>La ubicación exacta se guarda por coordenadas, no por el texto de la dirección.</small>
    </div>
  );
}

export function ArenaActions({
  data,
  mode = "all",
  selectedTeamId,
  slotDraft,
  soloAltaDeEquipo = false,
  teamEditorOnly = false,
  puestoPropuesto
}: {
  data: ArenaData;
  mode?: ActionMode;
  selectedTeamId?: string;
  slotDraft?: SlotDraft;
  /*
   * EL PUESTO QUE OFRECE EL ENLACE DE INVITACION (16/10/2026).
   *
   * El club comparte `/?join=...&team=...&puesto=arquero`, y hasta hoy ese dato moria en la tarjeta de
   * WhatsApp: el invitado llegaba al formulario sin saber de que puesto lo invitaban y lo elegia de cero.
   * Aca se muestra la oferta, se puede aceptar o rechazar, y el puesto viaja con el formulario.
   */
  puestoPropuesto?: string;
  /*
   * SOLO EL ALTA DE EQUIPO, Y NADA MAS.
   *
   * El formulario de "Crear equipo" vivia unicamente en el estado VACIO de la pantalla Equipo (y en el
   * panel de edicion, escondido detras de "Editar"). Alguien con equipos no tenia forma de crear otro
   * desde la interfaz. El 08/10/2026 se agrego un acceso siempre visible ("Crear otro equipo") que
   * monta esta consola en este modo: dibuja el alta y NADA de lo demas -ni el selector de equipos, ni
   * el escudo, ni el formulario de jugadores-, para no repetir en pantalla lo que ya esta arriba.
   * Es el mismo formulario de siempre: no hay dos ideas de que es crear un equipo.
   */
  soloAltaDeEquipo?: boolean;
  teamEditorOnly?: boolean;
}) {
  const [message, setMessage] = useState("");
  const router = useRouter();
  const [origin, setOrigin] = useState("");
  const [pageInviteCode, setPageInviteCode] = useState("");
  const [teamInviteHrefById, setTeamInviteHrefById] = useState<Record<string, string>>({});
  const [pendingEnrollId, setPendingEnrollId] = useState("");
  const showTeam = (mode === "all" || mode === "squad") && !soloAltaDeEquipo;
  const resultMatches = data.matches.filter((match) => match.home_team_id && match.away_team_id && match.status !== "final");
  const hasMatches = resultMatches.length > 0;
  const showVenue = mode === "all" || mode === "venue";
  const showResult = hasMatches && (mode === "all" || mode === "result");
  const selfPlayerMode = mode === "self-player";
  const ownedTeams = data.user ? data.teams.filter((team) => team.owner_id === data.user?.id) : [];
  const ownedTeamIds = ownedTeams.map((team) => team.id).join("|");
  const defaultOwnedTeamId = selectedTeamId && ownedTeams.some((team) => team.id === selectedTeamId) ? selectedTeamId : ownedTeams[0]?.id ?? "";
  const [selectedOwnedTeamId, setSelectedOwnedTeamId] = useState(defaultOwnedTeamId);
  const selectedOwnedTeam = ownedTeams.find((team) => team.id === selectedOwnedTeamId) ?? ownedTeams[0] ?? null;
  const selectedOwnedTeamEnrolled = Boolean(
    selectedOwnedTeam &&
    data.activeTournament &&
    data.tournamentTeams.some((row) => row.tournament_id === data.activeTournament?.id && row.team_id === selectedOwnedTeam.id)
  );
  const selectedManagedTeam = selectedTeamId ? data.teams.find((team) => team.id === selectedTeamId) : null;
  const managedTeam = selfPlayerMode ? selectedManagedTeam ?? null : selectedManagedTeam ?? selectedOwnedTeam ?? null;
  const playerTeamId = managedTeam?.id ?? "";
  /*
   * SIN EQUIPO PRO NO SE INVITA (16/10/2026).
   *
   * Pedido del dueno: "si el equipo no pago el pro, no deberia poder estar enviando invitaciones para
   * invitar jugadores a su equipo... deberia estar apagado o no deberia aparecer directamente la plantilla".
   * La razon de fondo: un jugador SOLO existe del todo dentro de un equipo Pro -es lo que le da la foto, la
   * carta y las estadisticas-, asi que dejar entrar gente a un equipo que no pago llena el plantel de fichas
   * a medias que despues hay que arreglar de a una. El orden es: primero el plan, despues los jugadores.
   *
   * Se usa la MISMA regla que el resto de la app -`hasTeamProAccess`, que lee `data.equiposConPro`-: no se
   * inventa una condicion nueva para invitar. Una sola puerta para "este equipo tiene Pro", que es el mismo
   * criterio que ya gobierna la foto, el escudo y las cartas.
   */
  const tieneProElEquipo = hasTeamProAccess(playerTeamId);
  const rosterRule = getRosterRule(data.activeTournament?.field_mode);
  const managedTeamPlayers = data.players.filter((player) => player.team_id === playerTeamId);
  const ownManagedPlayer = data.user ? managedTeamPlayers.find((player) => player.profile_id === data.user?.id) : null;
  /*
   * LO QUE LA PERSONA YA CARGO EN SU FICHA, EN CUALQUIER EQUIPO (16/10/2026).
   *
   * Es la respuesta al pedido del dueño: "la ficha del jugador queda siempre en la app... para que si otro
   * equipo lo invita a jugar no necesite estar cargando siempre su ficha". Llega armado desde el servidor
   * (ver `lib/arena-data.ts`, donde esta el porque de cada fuente), y aca se usa SOLO como ultimo recurso:
   * manda la ficha que la persona ya tiene en ESTE equipo, despues el puesto que ofrece la invitacion, y
   * recien despues lo que traia de antes. Nunca pisa un dato ya decidido.
   */
  const miFicha = data.miFicha;
  /*
   * LA OFERTA DEL ENLACE, Y CUANDO CORRESPONDE MOSTRARLA.
   *
   * Solo mientras la persona ESTA ENTRANDO: si ya tiene ficha en este equipo, el puesto ya es un acuerdo
   * cerrado y volver a ofrecerlo seria ofrecer algo que ya paso. Y el puesto ofrecido viene
   * PRESELECCIONADO, que es la decision importante: si alguien escribe su nombre y guarda sin tocar nada,
   * queda en el puesto que el enlace prometia -exactamente lo que dice el mensaje que recibio-. Rechazarlo
   * es lo unico que puede sacarlo de ahi, y por eso rechazar limpia la eleccion en vez de dejarla puesta.
   */
  const puestoOfrecido = selfPlayerMode && !ownManagedPlayer ? puestoDeLaDireccion(puestoPropuesto) : "";
  const [respuestaAlPuesto, setRespuestaAlPuesto] = useState<"pendiente" | "aceptada" | "rechazada">("pendiente");
  const selectorDePuestoVisible = !puestoOfrecido || respuestaAlPuesto === "rechazada";
  /*
   * UNA SOLA DEFINICION DEL PUESTO POR DEFECTO, Y CON `primerValorConContenido`.
   *
   * Antes habia DOS cadenas parecidas -una aca y otra en el efecto que rearma la ficha- y se separaron: la
   * de aca no miraba `miFicha`, y el efecto si. Peor: las dos usaban `??`, que NO saltea los textos vacios,
   * asi que `puestoOfrecido` -que vale `""` cuando el enlace no ofrece puesto- frenaba la cadena antes de
   * llegar al puesto guardado. En la app desplegada eso se vio asi: el nombre, el apodo y el dorsal llegaban
   * precargados y el puesto llegaba VACIO teniendolo. Ahora hay una sola cadena y el que decide es el
   * ayudante, que saltea lo vacio de verdad y respeta el 0 de un dorsal.
   */
  const defaultPlayerPosition = primerValorConContenido(
    slotDraft?.position,
    ownManagedPlayer?.position,
    puestoOfrecido,
    miFicha?.position
  );
  const defaultPlayerRole = ownManagedPlayer?.role === "captain" ? "captain" : "player";
  const rosterFull = Boolean(playerTeamId && managedTeamPlayers.length >= rosterRule.maxPlayers);
  const showPlayer = !teamEditorOnly && !soloAltaDeEquipo && Boolean(managedTeam) && (mode === "all" || mode === "squad" || mode === "slot" || selfPlayerMode);

  /*
    Cuantos cambios de foto le quedan este mes. Mostrarlo ANTES evita el mal momento de descubrir el
    limite recien al guardar, que es exactamente lo que hoy le pasa al escudo del club.
  */
  const [photoChangesLeft, setPhotoChangesLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!selfPlayerMode || !data.user?.id || !playerTeamId || !hasTeamProAccess(playerTeamId)) {
      setPhotoChangesLeft(null);
      return;
    }
    let activo = true;
    // Se abre el formulario de la ficha: se empieza a cargar el motor del recorte en segundo plano,
    // asi al guardar ya esta listo. Antes se cargaba DURANTE el guardado y sin tope de tiempo.
    precalentarCutout();

    /*
      El dueno del club no tiene limite de cambios de foto (ver el guardado, mas abajo). Mostrarle
      "ya usaste los 3 cambios" seria mentirle, y encima asustaria: parece que la app no va a
      guardar cuando si va a hacerlo.
    */
    if (data.teams.find((equipo) => equipo.id === playerTeamId)?.owner_id === data.user.id) {
      setPhotoChangesLeft(null);
      return () => { activo = false; };
    }

    (async () => {
      try {
        const supabase = await createSupabaseBrowserClient();
        const monthStart = new Date();
        monthStart.setDate(1);
        monthStart.setHours(0, 0, 0, 0);
        const { count } = await supabase
          .from("profile_media_updates")
          .select("id", { count: "exact", head: true })
          .eq("user_id", data.user?.id ?? "")
          .eq("target_type", "player_photo")
          .gte("created_at", monthStart.toISOString());
        if (activo) setPhotoChangesLeft(Math.max(0, 3 - (count ?? 0)));
      } catch {
        if (activo) setPhotoChangesLeft(null);
      }
    })();
    return () => { activo = false; };
  }, [data.user?.id, playerTeamId, selfPlayerMode]);
  const [playerDraft, setPlayerDraft] = useState({
    name: selfPlayerMode ? primerValorConContenido(ownManagedPlayer?.display_name, miFicha?.displayName) : "",
    alias: selfPlayerMode ? primerValorConContenido(ownManagedPlayer?.alias, miFicha?.alias) : "",
    jersey: primerValorConContenido(slotDraft?.jersey, ownManagedPlayer?.jersey_number, miFicha?.jerseyNumber),
    position: defaultPlayerPosition,
    role: defaultPlayerRole as "player" | "captain"
  });
  const [venueBillingPeriod, setVenueBillingPeriod] = useState<"monthly" | "annual">("monthly");
  const [venueSurfaces, setVenueSurfaces] = useState<VenueSurfaceValue[]>([venueSurfaceOptions[0].value]);
  const [venuePhoneCountryIso, setVenuePhoneCountryIso] = useState<SouthAmericanPhoneCountryIso>(southAmericanPhoneCountries[0].iso);
  const [venueDraft, setVenueDraft] = useState({ name: "", address: "", phone: "", neighborhood: "", openHours: "" });
  /*
   * LOS PRECIOS VIVEN EN ESTADO, Y NO ES UN CAPRICHO (16/10/2026).
   *
   * DEFECTO MEDIDO EN EL TELEFONO, con el alta de "Cancha Circuito ADB": se cargaron los dos precios
   * (15000 y 15000), el envio se rechazo por falta de ubicacion, y **los dos precios volvieron a
   * vacio**. Hubo que reescribirlos. Los horarios, en cambio, sobrevivieron.
   *
   * La causa es la diferencia entre esos dos campos y no un error de validacion: los horarios ya
   * estaban atados a `venueDraft` (valor + onChange) y los precios eran inputs SIN control. Y en
   * React 19, un `<form action={fn}>` **resetea el formulario** cuando la action termina —haya
   * salido bien o mal—, asi que todo input sin control vuelve a su defaultValue. El usuario escribe,
   * el formulario le borra, y encima el mensaje habla de la ubicacion: parece que se perdio solo.
   *
   * Con el precio en estado, el reset de React no tiene nada que borrar: el valor lo repone el
   * propio estado en el siguiente render. Es la misma solucion que ya tenian los horarios.
   */
  const [venueFormatPrices, setVenueFormatPrices] = useState<Record<string, string>>({});
  const [venueReserveFee, setVenueReserveFee] = useState("");
  /*
   * La ubicacion la resuelve `VenueLocationPicker` (tiene el mapa y el pin), pero quien decide si se
   * puede publicar es el formulario. Sin este dato hacia arriba, el boton no puede saber que falta:
   * por eso estaba habilitado y el error recien aparecia al enviar, despues de cargar diez campos.
   */
  const [venueLocationReady, setVenueLocationReady] = useState(false);
  /*
   * EL ALTA TIENE DOS PASOS, NO CUATRO (16/10/2026).
   *
   * La pantalla ya decia "01" y prometia un flujo por pasos que no existia: debajo habia un
   * formulario unico de cuatro pantallas de scroll. O sobraba el "01", o faltaban los pasos.
   *
   * Dos y no cuatro, porque el unico corte real del alta es la ubicacion: es lo mas laborioso, es lo
   * unico que BLOQUEA la publicacion, y es lo que necesita explicacion. Todo lo demas —nombre,
   * barrio, WhatsApp, domicilio, formatos, precios, horarios, fotos— es "contar que es tu cancha" y
   * se completa de corrido. Partirlo en cuatro agregaria tres toques sin agregar claridad.
   *
   * El paso se maneja por estado y NO desmontando: las dos secciones viven en el mismo `<form>` con
   * `hidden`, que es el patron que ya usa `components/equipo/alta-de-equipo-pasos.tsx`. Asi el
   * formulario conserva lo cargado al ir y volver, y el envio sigue siendo uno solo.
   */
  const [venueStep, setVenueStep] = useState<1 | 2>(1);
  /*
   * LA CANCHA GUARDADA, Y LA PANTALLA QUE LO DICE (17/10/2026).
   *
   * MEDIDO EN EL TELEFONO: despues de guardar, el formulario quedaba LLENO y con "Guardar" activo.
   * O sea: la app confirmaba el alta con una linea de texto chica y dejaba el formulario intacto,
   * invitando a tocar de nuevo — que es exactamente como se crearon dos canchas identicas.
   *
   * El ref de la accion corta el doble toque SIMULTANEO, pero no el segundo toque diez segundos
   * despues, cuando el primero ya termino. Esta estado cierra el circuito: al guardar, el formulario
   * se va y queda una confirmacion clara. Sin formulario no hay nada que volver a enviar.
   */
  const [canchaGuardada, setCanchaGuardada] = useState<{ id: string; nombre: string; nota?: string } | null>(null);
  const [venueProofReady, setVenueProofReady] = useState(false);
  const [venueImagePreviews, setVenueImagePreviews] = useState<string[]>([]);
  const selectedPhoneCountry = getPhoneCountry(venuePhoneCountryIso);
  const venuePreviewPhone = normalizeVenuePhoneForCountry(venuePhoneCountryIso, venueDraft.phone)
    ? composeInternationalPhone(venuePhoneCountryIso, normalizeVenuePhoneForCountry(venuePhoneCountryIso, venueDraft.phone))
    : "";
  const venueProPlan = mergePaymentPlans(data.billingPlans, data.billingPromotions).find((plan) => plan.code === "featured_venue");
  /* La promocion vigente del plan de canchas (la que lo deja en cero). La usa el envio del alta para
     saber si hay que pedir el link de Maps; el cartel que la anunciaba en la pantalla ya no esta, porque
     el beneficio dejo de ser una promocion por tiempo limitado y paso a ser la regla. */
  const venueFounderPromotion = venueProPlan?.amount === 0 ? venueProPlan.promotion : null;
  // Sugerencias de barrio con datos reales: los barrios donde ya hay canchas.
  // Es lo que hace que el alta sea predictiva en vez de un campo en blanco.
  const venueNeighborhoodSuggestions = Array.from(
    new Set((data.venues ?? []).map((venue) => venue.neighborhood).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b)).slice(0, 12);

  const venueMonthlyAmount = venueProPlan?.amount ?? 0;
  const venueAnnualAmount = venueMonthlyAmount > 0 ? venueMonthlyAmount * 11 : 0;
  const venueSelectedAmount = venueBillingPeriod === "annual" && venueMonthlyAmount > 0 ? venueAnnualAmount : venueMonthlyAmount;
  const venueProofRequired = venueSelectedAmount > 0;
  /*
   * EL BOTON DICE LA VERDAD, Y LA DECIA MAL (16/10/2026).
   *
   * Dos contradicciones medidas en el telefono:
   *
   *  1. El boton se habilitaba con nombre y WhatsApp, pero el envio exigia ademas DOMICILIO y
   *     UBICACION. El usuario cargaba diez campos y se enteraba al final, con un mensaje al pie del
   *     formulario, lejos del control que lo causaba: "Selecciona la ubicacion...".
   *  2. El domicilio estaba dentro de un acordeon rotulado "(opcional)" que ademas decia "si lo dejas
   *     vacio la cancha igual se publica" — y el envio lo RECHAZABA. La pantalla mentia en las dos
   *     direcciones.
   *
   * Cual de las dos se corrige es una decision de producto, y es esta: el domicilio es OBLIGATORIO.
   * Una cancha sin domicilio no se puede ubicar, y el mapa es el producto. Se saca del acordeon y se
   * pide de frente, en vez de relajar la regla para que coincida con un texto.
   *
   * La lista de lo que falta se muestra en el boton, con el motivo. No se deja el boton habilitado
   * para descubrir el error al enviar: en un formulario largo, eso es hacer escribir de nuevo.
   */
  /* Lo minimo para pasar del paso 1 al 2: lo mismo que el envio va a exigir igual. */
  const venuePaso1Listo = Boolean(
    venueDraft.name.trim() &&
    normalizeVenuePhoneForCountry(venuePhoneCountryIso, venueDraft.phone) &&
    venueDraft.address.trim()
  );
  const venueFalta: string[] = [];
  if (!venueDraft.name.trim()) venueFalta.push("el nombre");
  if (!normalizeVenuePhoneForCountry(venuePhoneCountryIso, venueDraft.phone)) venueFalta.push("el WhatsApp");
  if (!venueDraft.address.trim()) venueFalta.push("el domicilio");
  if (!venueLocationReady) venueFalta.push("la ubicación en el mapa");
  if (venueProofRequired && !venueProofReady) venueFalta.push("el comprobante");
  const venueCanSubmit = venueFalta.length === 0;
  /*
    EL BOTON DICE LO QUE HACE; EL AVISO DICE QUE FALTA (18/10/2026).

    Antes el boton cambiaba de nombre segun lo que faltara: "Falta el WhatsApp", "Faltan 2 datos".
    Un boton que se llama "Faltan 2 datos" no es un boton: es un diagnostico. El dueno toca algo
    esperando que pase algo y no pasa nada, porque ademas esta deshabilitado.

    Ahora el boton se llama siempre igual -"Continuar" o "Publicar mi cancha"- y lo que falta se
    dice abajo, en una linea aparte, con las palabras del formulario. Es la misma informacion, en
    el lugar donde se lee.
  */
  const venueFaltaDetalle = venueFalta.length === 1
    ? `Falta ${venueFalta[0]}`
    : `Faltan ${venueFalta.slice(0, -1).join(", ")} y ${venueFalta[venueFalta.length - 1]}`;
  /*
    Lo que pide el paso 1, que es lo mismo que exige el envio menos la ubicacion y el comprobante.
    El aviso del paso 1 tiene que hablar de SUS campos: decir "falta la ubicación" arriba de un
    boton que todavia no lleva a la ubicación confunde mas de lo que ayuda.
  */
  const venueFaltaPaso1 = [
    !venueDraft.name.trim() ? "el nombre" : "",
    !normalizeVenuePhoneForCountry(venuePhoneCountryIso, venueDraft.phone) ? "el WhatsApp" : "",
    !venueDraft.address.trim() ? "el domicilio" : ""
  ].filter(Boolean);
  const venueFaltaPaso1Detalle = venueFaltaPaso1.length === 1
    ? `Falta ${venueFaltaPaso1[0]}`
    : `Faltan ${venueFaltaPaso1.slice(0, -1).join(", ")} y ${venueFaltaPaso1[venueFaltaPaso1.length - 1]}`;
  const jerseyNumberValue = Number(playerDraft.jersey);
  const playerCanSubmit = Boolean(
    playerTeamId &&
    playerDraft.name.trim() &&
    playerDraft.alias.trim() &&
    playerDraft.position.trim() &&
    /^\d{1,3}$/.test(playerDraft.jersey.trim()) &&
    jerseyNumberValue >= 1 &&
    jerseyNumberValue <= 99
  );
  const playerSubmitDisabledLabel = !playerDraft.name.trim()
    ? "Completa nombre"
    : !playerDraft.alias.trim()
      ? "Completa apodo"
      : !playerDraft.jersey.trim()
        ? "Completa dorsal"
        : !/^\d{1,3}$/.test(playerDraft.jersey.trim()) || jerseyNumberValue < 1 || jerseyNumberValue > 99
          ? "Dorsal entre 1 y 99"
          : !playerDraft.position.trim()
            ? "Elegi posicion"
            : "Completa la ficha";

  function toggleVenueSurface(value: VenueSurfaceValue) {
    setVenueSurfaces((current) => {
      if (current.includes(value)) return current.length === 1 ? current : current.filter((item) => item !== value);
      return [...current, value];
    });
  }

  function updateVenueDraft(field: keyof typeof venueDraft, value: string) {
    setVenueDraft((current) => ({ ...current, [field]: value }));
  }

  /*
   * EL CAMBIO DE PASO, CON VIEW TRANSITIONS (16/10/2026).
   *
   * Las View Transitions de mismo documento ya son Baseline: no hace falta una libreria de
   * animacion para que pasar de un paso al otro no sea un salto seco. El navegador fotografia el
   * estado viejo y el nuevo y los funde.
   *
   * `flushSync` no es opcional aca: React agrupa el setState, y si el cambio de paso no esta
   * aplicado al DOM cuando la transicion toma la foto, las dos fotos son la misma y no se ve nada.
   *
   * Todo va con guarda. Un navegador sin la API —o con movimiento reducido, que se respeta por CSS—
   * cambia de paso igual, sin animacion. La transicion es una mejora, nunca un requisito.
   */
  function cambiarPasoDeLaCancha(siguiente: 1 | 2) {
    const documento = document as Document & { startViewTransition?: (callback: () => void) => unknown };
    if (typeof documento.startViewTransition !== "function") {
      setVenueStep(siguiente);
      return;
    }
    documento.startViewTransition(() => {
      flushSync(() => setVenueStep(siguiente));
    });
  }

  function updateVenueImagePreviews(nextPreviews: string[]) {
    setVenueImagePreviews((current) => {
      current.forEach((preview) => URL.revokeObjectURL(preview));
      return nextPreviews;
    });
  }

  useEffect(() => {
    setOrigin(window.location.origin);
    setPageInviteCode(new URLSearchParams(window.location.search).get("invite") ?? "");
  }, []);

  useEffect(() => {
    if (!origin || !selectedOwnedTeam) return;
    let cancelled = false;
    const legacyJoinUrl = data.activeTournament?.slug
      ? `${origin}/?join=${encodeURIComponent(data.activeTournament.slug)}&team=${encodeURIComponent(selectedOwnedTeam.slug)}`
      : `${origin}/?team=${encodeURIComponent(selectedOwnedTeam.slug)}`;

    async function buildHref() {
      let joinUrl = legacyJoinUrl;
      try {
        const response = await fetch("/api/invite-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: "team_player",
            tournamentId: data.activeTournament?.id ?? null,
            teamId: selectedOwnedTeam.id
          })
        });
        const result = (await response.json()) as { invite?: { code?: string }; error?: string };
        if (response.ok && result.invite?.code) {
          joinUrl = `${origin}/i/${encodeURIComponent(result.invite.code)}`;
        }
      } catch {
        // Keep the previous slug link as a fallback for transient API errors.
      }
      const text = `Te invito a sumarte a ${selectedOwnedTeam.name}${data.activeTournament ? ` en ${data.activeTournament.name}` : ""}. Entra a ${joinUrl}, carga tu nombre, dorsal y apodo para quedar en el plantel.`;
      if (!cancelled) {
        setTeamInviteHrefById((current) => ({ ...current, [selectedOwnedTeam.id]: whatsappShareHref(text) }));
      }
    }

    buildHref();
    return () => {
      cancelled = true;
    };
  }, [data.activeTournament, origin, selectedOwnedTeam]);

  useEffect(() => {
    /* Cambiar de equipo rearma la ficha, y con ella la respuesta a la oferta: la oferta de un equipo no es
       la de otro, y arrastrar el "aceptado" de uno al otro daria por respondida una oferta nueva. */
    setRespuestaAlPuesto("pendiente");
    setPlayerDraft({
      name: selfPlayerMode ? primerValorConContenido(ownManagedPlayer?.display_name, miFicha?.displayName) : "",
      alias: selfPlayerMode ? primerValorConContenido(ownManagedPlayer?.alias, miFicha?.alias) : "",
      jersey: primerValorConContenido(slotDraft?.jersey, ownManagedPlayer?.jersey_number, miFicha?.jerseyNumber),
      position: defaultPlayerPosition,
      role: ownManagedPlayer?.role === "captain" ? "captain" : "player"
    });
  }, [
    selfPlayerMode,
    ownManagedPlayer?.id,
    ownManagedPlayer?.display_name,
    ownManagedPlayer?.alias,
    ownManagedPlayer?.jersey_number,
    ownManagedPlayer?.position,
    ownManagedPlayer?.role,
    slotDraft?.jersey,
    slotDraft?.position,
    puestoOfrecido,
    miFicha?.alias,
    miFicha?.displayName,
    miFicha?.jerseyNumber,
    miFicha?.position,
    playerTeamId
  ]);

  useEffect(() => () => {
    venueImagePreviews.forEach((preview) => URL.revokeObjectURL(preview));
  }, [venueImagePreviews]);

  useEffect(() => {
    if (venueMonthlyAmount <= 0 && venueBillingPeriod !== "monthly") setVenueBillingPeriod("monthly");
  }, [venueBillingPeriod, venueMonthlyAmount]);

  useEffect(() => {
    if (!ownedTeams.length) {
      setSelectedOwnedTeamId("");
      return;
    }
    setSelectedOwnedTeamId((current) => {
      if (selectedTeamId && ownedTeams.some((team) => team.id === selectedTeamId)) return selectedTeamId;
      if (current && ownedTeams.some((team) => team.id === current)) return current;
      return ownedTeams[0].id;
    });
  }, [ownedTeamIds, selectedTeamId]);

  /*
    ¿Este equipo tiene Equipo Pro PARA ESTA PERSONA? (16/10/2026)

    Antes esto recorria `data.entitlements` por su cuenta y repetia la regla que ya estaba en
    `lib/arena-data.ts` -y, al ser dos copias, se separaron-. Ahora pregunta a la fuente unica:
    `data.equiposConPro`, que ya incluye los equipos PRO propios Y los que el jugador hereda de un club
    que pago. Es la regla del dueño: "cuando es invitado de un equipo pro, tiene que tener habilitadas las
    funcionalidades de foto". El dueno del equipo ve exactamente lo mismo que antes, porque sus propios
    beneficios siguen entrando en ese conjunto.
  */
  function hasTeamProAccess(teamId: string) {
    return tieneProDeEquipo(data.equiposConPro, teamId);
  }

  function teamInviteHref(team = selectedOwnedTeam) {
    /*
     * SIN EQUIPO PRO NO SE ARMA LA INVITACION (16/10/2026), y aca por la misma razon que en
     * `useTeamPlayerInviteHref`: este es el OTRO constructor de links -la pantalla del club no pasa por aquel
     * hook-, y los dos tienen que cortar igual o la regla dependera de por donde entro el usuario.
     *
     * Se corta en el constructor y no en cada boton: asi ningun punto de la pantalla puede olvidarse.
     */
    if (!origin || !team || !hasTeamProAccess(team.id)) return "";
    if (teamInviteHrefById[team.id]) return teamInviteHrefById[team.id];
    const joinUrl = data.activeTournament?.slug
      ? `${origin}/?join=${encodeURIComponent(data.activeTournament.slug)}&team=${encodeURIComponent(team.slug)}`
      : `${origin}/?team=${encodeURIComponent(team.slug)}`;
    const text = `Te invito a sumarte a ${team.name}${data.activeTournament ? ` en ${data.activeTournament.name}` : ""}. Entra a ${joinUrl}, carga tu nombre, dorsal y apodo para quedar en el plantel.`;
    return whatsappShareHref(text);
  }

  async function getUserId() {
    const supabase = createSupabaseBrowserClient();
    const { data: auth } = await supabase.auth.getUser();
    return { supabase, userId: auth.user?.id };
  }

  async function uploadArenaMedia(
    supabase: ReturnType<typeof createSupabaseBrowserClient>,
    bucket: MediaBucket,
    userId: string,
    fileValue: FormDataEntryValue | null,
    frameOptions?: ImageFrameOptions | null,
    presetOverride?: UploadImagePreset,
    suffix = ""
  ) {
    if (!(fileValue instanceof File) || fileValue.size === 0) return null;

    /*
      Un HEIC no lo puede leer el navegador: se midio en el S23 FE y Chrome no lo decodifica ni
      con `<img>` ni con `createImageBitmap`. Se pasa a WebP antes de optimizar -- y WebP, no JPG,
      porque pesa menos: 105 KB contra 122 KB a la medida de la carta. Para cualquier otro formato
      el archivo vuelve intacto, asi que quien sube un JPG no paga nada.
    */
    const origen = await prepararFotoParaSubir(fileValue);

    /*
      Plan B, el mismo que ya tenian la subida de la tienda y la del perfil del profesor: si el
      optimizador no puede con la imagen, se dibuja en un canvas y se exporta a mano.
      Rescata dos casos reales: fotos enormes (dejan sin memoria a `createImageBitmap`) y archivos
      con metadatos raros. Esta ruta -- la foto del jugador y el escudo -- se habia quedado sin ese
      blindaje, y el usuario terminaba viendo el error crudo del navegador, en ingles:
      "The source image could not be decoded".
    */
    let optimizedFile: File;
    try {
      optimizedFile = await optimizeImageForUpload(origen, presetOverride ?? mediaPresetByBucket[bucket], frameOptions);
    } catch {
      const converted = await convertPhotoWithCanvas({
        background: "#0b1019",
        fallbackName: "foto",
        file: origen,
        size: { width: 640, height: 640 }
      });
      if (!converted) {
        /*
          Ultimo recurso: ninguna de las dos vias pudo leer el archivo.

          El HEIC ya se convierte antes de llegar aca, asi que este mensaje aparece por otra cosa.
          Se incluyen los datos reales del archivo -- nombre, peso y tipo -- para poder
          diagnosticarlo sin adivinar: un tipo vacio fue la pista que costo encontrar el problema
          de las fotos HEIC la primera vez que aparecio.
        */
        /*
         * EL MENSAJE DE ERROR NO LLEVA LOS DATOS DEL ARCHIVO (16/10/2026).
         *
         * Los llevaba -nombre, peso y tipo- con el argumento de "poder diagnosticarlo sin adivinar". El
         * argumento es bueno, el lugar esta mal: eso le mostraba a la persona "269920.jpg, 123 KB, image/jpeg",
         * que es contarle como guardamos las cosas por dentro. El dato va a la consola, que es donde sirve de
         * verdad, y en pantalla queda lo unico que la persona puede hacer al respecto.
         */
        console.error("Fulbito: no se pudo leer la foto", {
          nombre: fileValue.name,
          pesoKB: Math.round(fileValue.size / 1024),
          tipo: fileValue.type
        });
        throw new Error("No pudimos leer esa foto. Probá con otra.");
      }
      optimizedFile = converted;
    }

    const extension = optimizedFile.type === "image/webp" ? "webp" : optimizedFile.name.split(".").pop()?.toLowerCase() || "png";
    const path = `${userId}/${Date.now().toString(36)}-${crypto.randomUUID()}${suffix ? `-${suffix}` : ""}.${extension}`;
    const { error } = await supabase.storage.from(bucket).upload(path, optimizedFile, {
      cacheControl: "31536000",
      contentType: optimizedFile.type || undefined,
      upsert: false
    });
    if (error) {
      // El error crudo de Storage no le dice nada a nadie.
      if (/row-level security|policy|bucket/i.test(error.message)) {
        throw new Error(`El espacio de fotos no aceptó la subida. Fulbito tiene que revisar los permisos del bucket ${bucket}.`);
      }
      throw new Error(`No se pudo subir la foto: ${error.message}`);
    }
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  async function uploadTeamBadgeSet(
    supabase: ReturnType<typeof createSupabaseBrowserClient>,
    userId: string,
    fileValue: FormDataEntryValue | null,
    frameOptions: ImageFrameOptions | null
  ) {
    if (!(fileValue instanceof File) || fileValue.size === 0) return null;
    const baseFrame = neutralImageFrame("none");
    const badgeUrl = await uploadArenaMedia(supabase, "team-badges", userId, fileValue, baseFrame, "team_badge", "badge");
    const iconUrl = await uploadArenaMedia(supabase, "team-badges", userId, fileValue, baseFrame, "team_badge", "icon");
    const cardUrl = await uploadArenaMedia(supabase, "team-badges", userId, fileValue, baseFrame, "team_badge_card", "card");
    return { badgeUrl, iconUrl, cardUrl, frame: frameOptions };
  }

  async function uploadPlayerPhotoSet(
    supabase: ReturnType<typeof createSupabaseBrowserClient>,
    userId: string,
    fileValue: FormDataEntryValue | null,
    frameOptions: ImageFrameOptions | null
  ) {
    if (!(fileValue instanceof File) || fileValue.size === 0) return null;
    /*
      Primero se asegura de que el archivo se pueda LEER.

      El recorte de personas tambien decodifica la foto, asi que con un HEIC fallaba igual que la
      subida. Se convierte UNA sola vez aca y de ese archivo sale todo: el recorte y las tres
      variantes. Se avisa en pantalla porque el paso tarda unos segundos (medido en el S23 FE:
      3,6 s para una foto de 50 MP).
    */
    const origen = await prepararFotoParaSubir(fileValue);
    if (origen !== fileValue) {
      setMessage("Preparando tu foto... puede tardar unos segundos.");
    }

    /*
      El recorte de fondo se calcula UNA sola vez y se aplica a las TRES variantes.
      Antes se aplicaba solo a la carta: la foto de la ficha y el avatar seguian con el fondo
      original, asi que el usuario veia el cambio en un solo lugar y "con fondo". Ahora la persona
      aparece recortada en todos lados: ficha, cancha y carta.
      Corre en el propio telefono: gratis y sin mandar la foto a ningun servicio.
    */
    const recorte = await createPersonCutout(origen);

    const subir = (
      presetNormal: UploadImagePreset,
      presetRecorte: UploadImagePreset,
      sufijo: string,
      marco: ImageFrameOptions | null
    ) =>
      uploadArenaMedia(
        supabase,
        "player-photos",
        userId,
        recorte ?? origen,
        recorte ? null : marco,
        recorte ? presetRecorte : presetNormal,
        sufijo
      );

    const photoUrl = await subir("player_photo", "player_photo_cutout", "photo", frameOptions);
    const avatarUrl = await subir("player_avatar", "player_avatar_cutout", "avatar", frameForDerivative(frameOptions, "none"));
    const cardPhotoUrl = await subir("player_card", "player_card_cutout", "card", frameForDerivative(frameOptions, "none"));
    // Se informa si el recorte entro o no: si no entro, el que llama lo avisa en pantalla en vez de
    // dejar al usuario pensando que la app ignoro su foto.
    return { photoUrl, avatarUrl, cardPhotoUrl, frame: frameOptions, recorteAplicado: Boolean(recorte) };
  }

  async function uploadVenueGallery(
    supabase: ReturnType<typeof createSupabaseBrowserClient>,
    userId: string,
    fileValues: FormDataEntryValue[],
    frameOptions?: ImageFrameOptions | null
  ): Promise<VenueMediaUpload> {
    const files = fileValues
      .filter((fileValue): fileValue is File => fileValue instanceof File && fileValue.size > 0)
      .slice(0, 3);
    if (!files.length) {
      return { coverUrl: null, logoUrl: null, markerUrl: null, cardUrl: null, heroUrl: null, galleryUrls: [], frame: frameOptions ?? null };
    }
    const urls: string[] = [];
    for (const file of files) {
      const url = await uploadArenaMedia(supabase, "venue-photos", userId, file, frameForDerivative(frameOptions, "none"), "venue_photo", "gallery");
      if (url) urls.push(url);
    }
    const primary = files[0];
    const logoUrl = await uploadArenaMedia(supabase, "venue-photos", userId, primary, frameOptions, "venue_logo", "logo");
    const markerUrl = await uploadArenaMedia(supabase, "venue-photos", userId, primary, frameForDerivative(frameOptions, "none"), "venue_marker", "pin");
    const cardUrl = await uploadArenaMedia(supabase, "venue-photos", userId, primary, frameForDerivative(frameOptions, "none"), "venue_card", "card");
    const heroUrl = await uploadArenaMedia(supabase, "venue-photos", userId, primary, frameForDerivative(frameOptions, "none"), "venue_cover", "hero");
    return {
      coverUrl: heroUrl ?? urls[0] ?? null,
      logoUrl,
      markerUrl,
      cardUrl,
      heroUrl,
      galleryUrls: urls,
      frame: frameOptions ?? null
    };
  }

  async function uploadPaymentProof(
    supabase: ReturnType<typeof createSupabaseBrowserClient>,
    userId: string,
    fileValue: FormDataEntryValue | null
  ) {
    if (!(fileValue instanceof File) || fileValue.size === 0) throw new Error("Adjunta el comprobante de transferencia.");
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

  async function createVenueProPaymentRequest({
    supabase,
    userId,
    venueId,
    venueName,
    proofFile,
    amount,
    note,
    googleMapsUrl,
    billingPeriod
  }: {
    supabase: ReturnType<typeof createSupabaseBrowserClient>;
    userId: string;
    venueId: string;
    venueName: string;
    proofFile: FormDataEntryValue | null;
    amount: number;
    note: string;
    googleMapsUrl?: string | null;
    billingPeriod: "monthly" | "annual";
  }) {
    const { data: block, error: blockError } = await supabase
      .from("user_blocks")
      .select("reason")
      .eq("blocked_user_id", userId)
      .maybeSingle();
    if (blockError) throw blockError;
    if (block) throw new Error(block.reason || "Tu cuenta esta bloqueada para enviar nuevos comprobantes.");

    /*
      LA SOLICITUD ES POR CANCHA, NO POR PERSONA (18/10/2026).

      Faltaba `target_id`. El control preguntaba "¿este usuario tiene algun pedido de Cancha Pro
      pendiente?" y con eso alcanzaba para bloquear el alta de la segunda sede: el dueno que ya
      tenia una solicitud en curso no podia registrar ninguna otra, y las que registraba quedaban
      con el sello "En revisión" sin ningun pedido detras.

      Medido en produccion: siete sedes, un solo pedido. Seis canchas con "En revisión" y sin nada
      que revisar, y el panel diciendo "0 con Pro" al mismo tiempo.

      Con `target_id`, cada cancha tiene su propio pedido, su propia fecha y su propia aprobacion.
      Eso es lo que permite bonificar a todas sin perder el registro de por que cada una lo tiene.
    */
    const { data: existingRequest, error: existingError } = await supabase
      .from("payment_requests")
      .select("id")
      .eq("requester_id", userId)
      .eq("plan_code", "featured_venue")
      .eq("target_id", venueId)
      .in("status", ["checkout_pending", "pending_review"])
      .limit(1)
      .maybeSingle();
      if (existingError) throw existingError;
    if (existingRequest) throw new Error("Ya tenes una solicitud de Cancha Pro pendiente. Espera la confirmacion o la cancelacion automatica.");

    const proof = amount > 0 ? await uploadPaymentProof(supabase, userId, proofFile) : { proofPath: null, proofFilename: null };
    const { data: request, error: requestError } = await supabase
      .from("payment_requests")
      .insert({
        requester_id: userId,
        plan_code: "featured_venue",
        target_type: "venue",
        target_id: venueId,
        title: `Cancha destacada${billingPeriod === "annual" && amount > 0 ? " anual" : ""} - ${venueName}`,
        amount,
        proof_path: proof.proofPath,
        proof_filename: proof.proofFilename,
        payer_note: note || `Cancha: ${venueName}`,
        metadata: {
          billing_period: amount > 0 ? billingPeriod : "founder_free",
          coverage_months: billingPeriod === "annual" && amount > 0 ? 12 : 0,
          paid_months: billingPeriod === "annual" && amount > 0 ? 11 : amount > 0 ? 1 : 0,
          monthly_amount: venueMonthlyAmount,
          annual_savings: billingPeriod === "annual" && amount > 0 ? venueMonthlyAmount : 0,
          promotion_id: venueFounderPromotion?.id ?? null,
          promotion_badge: venueFounderPromotion?.badge ?? null,
          free_months: venueFounderPromotion?.freeMonths ?? 0,
          renewal_discount_percent: venueFounderPromotion?.renewalDiscountPercent ?? null,
          renewal_discount_ends_at: venueFounderPromotion?.renewalDiscountEndsAt ?? null,
          google_maps_url: googleMapsUrl || null,
          requires_google_maps: venueFounderPromotion?.requiresGoogleMaps ?? false,
          founder_venue_promo: Boolean(venueFounderPromotion)
        }
      })
      .select()
      .single();
    if (requestError) {
      if (proof.proofPath) await supabase.storage.from("payment-proofs").remove([proof.proofPath]);
      throw requestError;
    }

    const { error: messageError } = await supabase
      .from("payment_messages")
      .insert({
        payment_request_id: request.id,
        sender_id: userId,
        body: note || `Comprobante enviado para Cancha Pro - ${venueName}.`
      });
    if (messageError) throw messageError;
    window.dispatchEvent(new CustomEvent("fulbito:payment-request-created", { detail: request }));
  }

  async function createTeam(formData: FormData) {
    setMessage("");
    const name = String(formData.get("teamName") || "").trim();
    if (!name) return setMessage("El equipo necesita nombre.");
    formData.delete("badgeFile");
    /*
     * EL EQUIPO SE CREA GRATIS. LO QUE SE PAGA ES COMPETIR Y VERSE PRO.
     *
     * Antes esto mandaba al plan de Equipo Pro, asi que para que un equipo EXISTIERA habia que pagar
     * primero. La pared estaba en la puerta, y en un producto que necesita densidad —un equipo solo
     * juega si hay rivales— esa pared impedia justamente la densidad.
     *
     * La linea ahora esta donde importa: el equipo gratis existe, se comparte y juega amistosos.
     * Inscribirse en una copa sigue exigiendo Equipo Pro (lo aplica `/api/tournament-teams`), y el
     * escudo, las fotos y las cartas tambien: las imagenes son el costo real de Supabase, asi que un
     * equipo sin imagenes cuesta cero de almacenar.
     *
     * Si venia de una invitacion a una copa, el equipo se crea igual y se AVISA que para entrar hace
     * falta Equipo Pro. Se ofrece, no se bloquea la entrada.
     */
    try {
      const response = await fetch("/api/teams", { method: "POST", body: formData });
      const result = (await response.json()) as { error?: string; competirRequierePro?: boolean };
      if (!response.ok) return setMessage(result.error || "No se pudo crear el equipo.");
      setMessage(
        result.competirRequierePro
          ? `Listo: "${name}" ya existe. Para inscribirlo en la copa hace falta Equipo Pro.`
          : `Listo: "${name}" ya existe. Carga el plantel y juga amistosos. Equipo Pro le agrega escudo, fotos y cartas.`
      );
      /*
        Refresco de datos, no recarga de pantalla.

        La recarga completa borraba el mensaje de exito y devolvia la pantalla al inicio de la pestaña
        (se perdia lo recien cargado). `router.refresh()` vuelve a pedir los datos del servidor sin
        desmontar la pantalla, asi el mensaje queda a la vista: mismo criterio que el asistente de
        invitacion (`components/invitacion/wizard-de-aceptacion.tsx`). El `setTimeout` se mantiene solo
        para que el mensaje se lea comodo.
      */
      window.setTimeout(() => router.refresh(), 900);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear el equipo.");
    }
  }

  async function updateTeamBadge(formData: FormData) {
    setMessage("");
    const teamId = String(formData.get("teamId") || "");
    const team = ownedTeams.find((item) => item.id === teamId);
    if (!team) return setMessage("Solo podes editar un equipo propio.");
    if (!hasTeamProAccess(team.id)) return setMessage("Activa Equipo Pro para subir escudo premium.");
    const { supabase, userId } = await getUserId();
    if (!userId) return setMessage("Entra con Google para continuar.");
    const badgeFile = formData.get("badgeFile");
    const hasBadgeFile = badgeFile instanceof File && badgeFile.size > 0;
    const hasExistingBadge = Boolean(team.badge_url || team.badge_icon_url || team.badge_card_url);
    const frameOptions = readImageFrameOptions(formData, "badgeFile", { shape: "shield" });
    const primaryColor = String(formData.get("primaryColor") || team.primary_color || "#eec15c").trim();
    if (!hasBadgeFile && !hasExistingBadge) return setMessage("Elegí el escudo. Después vas a poder acomodarlo sin elegirlo de nuevo.");
    let badgeSet: Awaited<ReturnType<typeof uploadTeamBadgeSet>> = null;
    if (hasBadgeFile) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const { count, error: limitError } = await supabase
        .from("profile_media_updates")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("target_type", "team_badge")
        .eq("target_id", team.id)
        .gte("created_at", monthStart.toISOString());
      if (limitError) return setMessage(limitError.message);
      /*
        Mismo criterio que la foto del jugador: el limite no traba al dueno del club.

        Es quien administra la imagen del club y, si se equivoca con el escudo, no tiene ninguna
        forma de arreglarlo hasta el mes siguiente: el conteo vive en `profile_media_updates`, una
        tabla que por politica de la base NADIE puede borrar (esta hecho asi para que el limite no se
        pueda burlar). Un bloqueo duro ahi no protege de nada, solo deja al club sin poder corregir.
      */
      const esDuenoDelClub = team.owner_id === userId;
      if ((count ?? 0) >= 3 && !esDuenoDelClub) {
        return setMessage("Este club ya cambio el escudo 3 veces este mes. Podes volver a cambiarlo el mes que viene.");
      }
      try {
        badgeSet = await uploadTeamBadgeSet(supabase, userId, badgeFile, frameOptions);
      } catch (error) {
        return setMessage(error instanceof Error ? error.message : "No se pudo subir el escudo.");
      }
      if (!badgeSet?.badgeUrl) return setMessage("Selecciona una imagen para el escudo.");
    }
    const updatePayload: {
      badge_frame: ImageFrameOptions;
      primary_color: string;
      badge_url?: string | null;
      badge_icon_url?: string | null;
      badge_card_url?: string | null;
    } = {
      badge_frame: frameOptions,
      primary_color: primaryColor
    };
    if (badgeSet) {
      updatePayload.badge_url = badgeSet.badgeUrl;
      updatePayload.badge_icon_url = badgeSet.iconUrl;
      updatePayload.badge_card_url = badgeSet.cardUrl;
    }
    const { error } = await supabase
      .from("teams")
      .update(updatePayload)
      .eq("id", team.id);
    if (!error && hasBadgeFile) {
      await supabase.from("profile_media_updates").insert({
        user_id: userId,
        target_type: "team_badge",
        target_id: team.id
      });
    }
    if (!error) window.setTimeout(() => router.refresh(), 800);
    setMessage(error ? error.message : hasBadgeFile ? "Escudo premium actualizado." : "Formato del escudo actualizado en toda la app.");
  }

  async function enrollOwnedTeam() {
    setMessage("");
    const team = selectedOwnedTeam;
    if (!team) return setMessage("Primero crea o elegi un equipo.");
    if (!data.activeTournament?.id) return setMessage("No hay copa activa para inscribir el equipo.");
    setPendingEnrollId(team.id);
    try {
      const response = await fetch("/api/tournament-teams", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId: data.activeTournament.id, teamId: team.id, inviteCode: pageInviteCode || null })
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) return setMessage(result.error || "No se pudo inscribir el equipo.");
      window.setTimeout(() => router.refresh(), 900);
      setMessage(`${team.name} quedo inscripto en ${data.activeTournament.name}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo inscribir el equipo.");
    } finally {
      setPendingEnrollId("");
    }
  }

  /*
   * DOS TOQUES, DOS CANCHAS (17/10/2026).
   *
   * MEDIDO, no supuesto: al probar el alta en el telefono quedaron DOS canchas identicas ("Cancha
   * Dos Pasos", 25 segundos de diferencia, cada una con su ficha de organizador). No fue un doble
   * click del script: fue que **el formulario no tenia ninguna guarda de envio en curso**. El boton
   * solo se deshabilitaba cuando faltaban datos, asi que una vez completo aceptaba todos los toques
   * que llegaran, y cada uno insertaba una cancha.
   *
   * Dos capas, porque cada una tapa un agujero distinto:
   *
   *   1. ACA, con un ref. Es sincronico y se pone ANTES de cualquier await, asi que corta el segundo
   *      toque aunque React todavia no haya re-renderizado. Es la capa que de verdad evita el
   *      duplicado.
   *   2. En el boton, con `useFormStatus`. Es la capa que lo VE el usuario: el boton queda bloqueado
   *      y dice "Guardando...", en vez de parecer que no paso nada y invitar a tocar de nuevo.
   *
   * No alcanza con una sola: la del boton llega un render tarde, y la del ref no da feedback.
   */
  const enviandoCanchaRef = useRef(false);

  /*
   * EL ENLACE DE MAPS LO ARMA LA APP, DESDE EL PIN (17/10/2026).
   *
   * Aca vivia una contradiccion que se comia el alta entera. El formulario decidio —con razon— no
   * exigir el enlace: no tiene ese campo, y muchisimas canchas de barrio ni estan cargadas en Google
   * Maps. Pero el trigger `validate_payment_request_promotion` de la base lo SIGUE exigiendo cuando
   * la promo lo pide, y levanta "Para esta promo necesitamos el enlace de Google Maps de la cancha."
   *
   * Resultado medido en el telefono: la cancha SE CREABA, la solicitud de Cancha Pro se rechazaba
   * SIEMPRE, y el aviso hablaba de un comprobante que no existia. Dos lados de la misma regla —el JS
   * y el trigger— con criterios distintos, y el usuario pagando la diferencia.
   *
   * Se arregla por el lado que no le pide nada: la persona YA marco el pin, y de dos numeros sale un
   * enlace de Maps valido y verificable —mejor que un link de lugar, porque apunta a la coordenada
   * exacta—. Si ademas pego uno suyo, se respeta el suyo.
   */
  function enlaceDeMapas(datos: FormData) {
    const escrito = String(datos.get("googleMapsUrl") || "").trim();
    if (escrito) return escrito;
    const latitudCruda = String(datos.get("latitude") || "").trim();
    const longitudCruda = String(datos.get("longitude") || "").trim();
    if (!latitudCruda || !longitudCruda) return "";
    const latitud = Number(latitudCruda);
    const longitud = Number(longitudCruda);
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) return "";
    return `https://www.google.com/maps?q=${latitud.toFixed(6)},${longitud.toFixed(6)}`;
  }

  async function createVenue(formData: FormData) {
    if (enviandoCanchaRef.current) return;
    enviandoCanchaRef.current = true;
    try {
      await crearCanchaSinGuardaDeEnvio(formData);
    } finally {
      enviandoCanchaRef.current = false;
    }
  }

  async function crearCanchaSinGuardaDeEnvio(formData: FormData) {
    setMessage("");
    const name = String(formData.get("venueName") || "").trim();
    if (!name) return setMessage("La cancha necesita nombre.");
    /* La cancha entra por el camino completo y no por el reducido. El alta ya no ofrece elegir plan —todas
     las sedes entran con todo incluido—, asi que el valor por defecto es el completo: si el formulario
     no manda el campo (una version vieja de la app que todavia este abierta en un telefono), la sede se
     crea igual con fotos, precios y horarios, y no a medias.
     La rama reducida sigue viva a proposito: una app instalada que no se actualizo puede mandar
     "simple", y crear esa sede es mejor que rechazarla. */
  const selectedVenueMode = String(formData.get("venueMode") || "pro") === "simple" ? "simple" : "pro";
    const latitudeValue = String(formData.get("latitude") || "");
    const longitudeValue = String(formData.get("longitude") || "");
    const latitude = Number(latitudeValue);
    const longitude = Number(longitudeValue);
    if (!latitudeValue || !longitudeValue || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return setMessage("Selecciona la ubicacion de la cancha con el boton o el mapa.");
    }
    const { supabase, userId } = await getUserId();
    if (!userId) return setMessage("Entra con Google para continuar.");
    const selectedModes = normalizeVenueSurfaces(formData.getAll("venueSurface"));
    const phoneCountryIso = String(formData.get("phoneCountryIso") || "AR");
    const phoneCountry = getPhoneCountry(phoneCountryIso);
    const phoneNational = normalizeVenuePhoneForCountry(phoneCountry.iso, String(formData.get("venuePhoneNational") || ""));
    if (!phoneNational) return setMessage("Carga un WhatsApp de contacto para recibir consultas de reserva.");
    const address = String(formData.get("venueAddress") || "").trim();
    if (!address) return setMessage("Carga el domicilio para ubicar bien la cancha en el mapa.");
    const formatPrices = selectedVenueMode === "pro" ? readVenueFormatPrices(formData, selectedModes) : {};
    let venueMedia: VenueMediaUpload = {
      coverUrl: null,
      logoUrl: null,
      markerUrl: null,
      cardUrl: null,
      heroUrl: null,
      galleryUrls: [],
      frame: null
    };
    /*
     * UNA SOLICITUD PENDIENTE NO PUEDE IMPEDIR QUE LA CANCHA EXISTA (17/10/2026).
     *
     * MEDIDO EN EL TELEFONO, y es el bloqueo mas grave que aparecio: la cuenta tenia una solicitud de
     * Cancha Pro en `pending_review` —la que deja el alta anterior, porque la aprueba una persona— y
     * a partir de ahi **no pudo crear ninguna cancha mas**. El alta se abortaba ANTES de insertar, con
     * "Ya tenes una solicitud de Cancha Pro pendiente", y la cancha no llegaba a existir.
     *
     * Es un orden equivocado: la cancha es el objeto principal, el beneficio es secundario. Un tramite
     * administrativo pendiente no puede dejar a alguien sin poder publicar su sede.
     *
     * Ahora la solicitud pendiente se anota y se sigue: la cancha se crea igual, no se duplica la
     * solicitud, y la pantalla lo explica. Lo unico que sigue bloqueando es la cuenta sancionada.
     */
    let proYaEnCurso = false;
    if (selectedVenueMode === "pro") {
      if (!venueProPlan) return setMessage("Cancha Pro no esta disponible en este momento.");
      /* El enlace de Maps se arma desde el pin: ver `enlaceDeMapas()` mas abajo. */
      const googleMapsUrl = enlaceDeMapas(formData);
      if (googleMapsUrl && !/^https?:\/\/(www\.)?(google\.[^/]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(googleMapsUrl)) return setMessage("El enlace de Google Maps no parece valido.");
      const proofFile = formData.get("venueProofFile");
      if (venueProofRequired && (!(proofFile instanceof File) || proofFile.size === 0)) return setMessage("Adjunta el comprobante para enviar la solicitud Pro.");
      const { data: block, error: blockError } = await supabase
        .from("user_blocks")
        .select("reason")
        .eq("blocked_user_id", userId)
        .maybeSingle();
      if (blockError) return setMessage(blockError.message);
      if (block) return setMessage(block.reason || "Tu cuenta esta bloqueada para enviar nuevos comprobantes.");
      /*
        ACA HABIA UN CHEQUEO POR PERSONA, ANTES DE QUE LA CANCHA EXISTA (18/10/2026).

        Preguntaba "¿este usuario ya tiene un pedido de Cancha Pro?" y, si la respuesta era si, no
        enviaba el de esta cancha. Como la cancha todavia no tiene id, no habia forma de distinguir
        una sede de otra: la segunda quedaba sin pedido para siempre.

        Se saca. El control vive despues, en `enviarSolicitudCanchaPro`, donde ya existe el id de la
        cancha y se puede comparar contra ESA cancha y no contra la persona.
      */
      proYaEnCurso = false;
      try {
        venueMedia = await uploadVenueGallery(supabase, userId, formData.getAll("venueGalleryFiles"), readImageFrameOptions(formData, "venueGalleryFiles", { shape: "rounded" }));
      } catch (error) {
        return setMessage(error instanceof Error ? error.message : "No se pudieron subir las fotos de la cancha.");
      }
    }
    const payload = {
      owner_id: userId,
      name,
      slug: `${slugify(name)}-${Date.now().toString(36)}`,
      neighborhood: String(formData.get("venueNeighborhood") || "").trim() || "Barrio sin cargar",
      address,
      surface: selectedModes.join(","),
      field_modes: selectedModes,
      format_prices: formatPrices,
      phone: composeInternationalPhone(phoneCountry.iso, phoneNational),
      phone_country_iso: phoneCountry.iso,
      phone_country_code: phoneCountry.dialCode,
      phone_national: phoneNational || null,
      latitude,
      longitude,
      price_per_hour: selectedVenueMode === "pro" ? primaryVenuePrice(formatPrices, selectedModes) : 0,
      inscription_fee: selectedVenueMode === "pro" ? Number(formData.get("reserveFee") || 0) : 0,
      cover_url: venueMedia.coverUrl,
      logo_url: venueMedia.logoUrl,
      marker_url: venueMedia.markerUrl,
      card_url: venueMedia.cardUrl,
      hero_url: venueMedia.heroUrl,
      gallery_urls: venueMedia.galleryUrls,
      media_frame: venueMedia.frame,
      open_hours: selectedVenueMode === "pro" ? String(formData.get("openHours") || "").trim() || null : null,
      google_maps_url: selectedVenueMode === "pro" ? enlaceDeMapas(formData) || null : null,
      verification_note: selectedVenueMode === "pro" ? "Alta enviada para validacion Cancha Pro." : null,
      status: selectedVenueMode === "pro" ? "pending_pro" : "listed"
    };
    const { data: venue, error } = await supabase.from("venues").insert(payload).select().single();
    if (error || !venue) return setMessage(error?.message || "No se pudo registrar la cancha.");
    window.dispatchEvent(new CustomEvent("fulbito:venue-created", { detail: venue }));
    if (selectedVenueMode === "pro" && !proYaEnCurso) {
      try {
        await createVenueProPaymentRequest({
          supabase,
          userId,
          venueId: venue.id,
          venueName: venue.name,
          proofFile: formData.get("venueProofFile"),
          amount: venueSelectedAmount,
          note: [
            String(formData.get("payerNote") || "").trim() || `Cancha: ${venue.name}`,
            enlaceDeMapas(formData) ? `Google Maps: ${enlaceDeMapas(formData)}` : "",
            venueSelectedAmount > 0
              ? venueBillingPeriod === "annual"
                ? `Pago anual: 12 meses de Cancha Pro pagando 11 (${formatPaymentMoney(venueSelectedAmount)})`
                : `Pago mensual: ${formatPaymentMoney(venueSelectedAmount)}`
              : ""
          ].filter(Boolean).join(" / "),
          googleMapsUrl: enlaceDeMapas(formData) || null,
          billingPeriod: venueBillingPeriod
        });
      } catch (paymentError) {
        /*
         * EL MENSAJE TIENE QUE DECIR EL MOTIVO (16/10/2026).
         *
         * Medido en el telefono: al guardar la cancha aparecia "La cancha se guardo, pero no se pudo
         * enviar el comprobante" — sin decir por que, y sin que hubiera comprobante que enviar (el
         * plan fundacional es de importe cero). La causa de fondo: supabase-js **no lanza**, devuelve
         * `{ error }`, y ese objeto no es una instancia de `Error`, asi que caia siempre en el texto
         * generico y el motivo real quedaba invisible para quien lo sufre y para quien lo depura.
         */
        const motivo = paymentError instanceof Error
          ? paymentError.message
          : String((paymentError as { message?: string } | null)?.message || "no se pudo crear la solicitud");
        /*
         * LA CANCHA YA EXISTE: NO SE DEJA A NADIE EN EL FORMULARIO (17/10/2026).
         *
         * Antes esto hacia `setMessage` y RETORNABA con el formulario montado y lleno, y la cancha ya
         * creada en la base. Esa combinacion —objeto creado + formulario que invita a reenviar— es la
         * receta exacta de las canchas duplicadas. Ahora se cierra igual, y el motivo se lee adentro
         * de la tarjeta de confirmacion.
         */
        setVenueProofReady(false);
        setCanchaGuardada({
          id: venue.id,
          nombre: name,
          nota: `La solicitud de Cancha Pro no se envió: ${motivo}`
        });
        window.setTimeout(() => router.refresh(), 400);
        return;
      }
      setVenueProofReady(false);
      setCanchaGuardada({ id: venue.id, nombre: name });
      window.setTimeout(() => router.refresh(), 400);
      return;
    }
    setCanchaGuardada({
      id: venue.id,
      nombre: name,
      nota: proYaEnCurso
        ? "Ya tenías una solicitud de Cancha Pro en curso, así que se mantiene esa. Tu cancha quedó publicada igual."
        : undefined
    });
    window.setTimeout(() => router.refresh(), 400);
  }

  /*
   * VOLVER A EMPEZAR, SIN RECARGAR LA PANTALLA.
   *
   * "Sumar otra cancha" limpia el formulario y lo devuelve al paso 1. Es lo mismo que hacia el
   * usuario recargando, pero sin perder el resto de la pantalla ni volver a pedir los datos.
   */
  function resetearCancha() {
    setCanchaGuardada(null);
    setVenueStep(1);
    setVenueDraft({ name: "", address: "", phone: "", neighborhood: "", openHours: "" });
    setVenueFormatPrices({});
    setVenueReserveFee("");
    setVenueImagePreviews([]);
    setVenueLocationReady(false);
    setVenueProofReady(false);
    setMessage("");
  }

  async function submitResult(formData: FormData) {
    setMessage("");
    const matchId = String(formData.get("matchId") || "");
    if (!matchId) return setMessage("No hay un partido real para cargar resultado.");
    const { supabase, userId } = await getUserId();
    if (!userId) return setMessage("Entra con Google para continuar.");
    const role = data.user?.roles[0] ?? "captain";
    /*
     * DEFINICION POR PENALES, OPCIONAL.
     *
     * Se piden los dos lados o ninguno. Media definicion (un 4 y el otro vacio) no dice quien
     * paso, y la base la rechaza a proposito: mejor un mensaje claro aca que un error de
     * escritura sin explicacion. Los campos vacios se guardan como null y no como 0, porque
     * "no hubo penales" y "hubo 0 penales" son cosas distintas.
     */
    const homePenaltiesRaw = String(formData.get("homePenalties") ?? "").trim();
    const awayPenaltiesRaw = String(formData.get("awayPenalties") ?? "").trim();
    const penalesLocal = homePenaltiesRaw !== "";
    const penalesVisitante = awayPenaltiesRaw !== "";
    if (penalesLocal !== penalesVisitante) {
      return setMessage("Para definir por penales hacen falta los dos resultados: local y visitante.");
    }
    const hayPenales = penalesLocal && penalesVisitante;

    const { error } = await supabase.from("match_result_submissions").insert({
      match_id: matchId,
      submitted_by: userId,
      source_role: role,
      home_score: Number(formData.get("homeScore") || 0),
      away_score: Number(formData.get("awayScore") || 0),
      home_penalties: hayPenales ? Number(homePenaltiesRaw) : null,
      away_penalties: hayPenales ? Number(awayPenaltiesRaw) : null,
      note: String(formData.get("note") || "").trim()
    });
    setMessage(error ? error.message : "Resultado enviado para validacion.");
  }

  async function createPlayer(formData: FormData) {
    setMessage("");
    const displayName = String(formData.get("playerName") || "").trim();
    const alias = String(formData.get("alias") || "").trim();
    const jerseyRaw = String(formData.get("jerseyNumber") || "").trim();
    const jerseyNumber = Number(jerseyRaw);
    const position = String(formData.get("position") || "").trim();
    /*
      El id del equipo NO se puede leer solo del formulario: el campo `playerTeamId` es un <select>
      que se dibuja en una sola rama del formulario, asi que para un equipo Pro llegaba VACIO y la
      subida de la foto se salteaba en silencio. Ese era el motivo real de "cambio la foto y no pasa
      nada". Se usa el valor del formulario si esta, y si no el que ya tiene el componente.
    */
    const teamId = String(formData.get("playerTeamId") || "") || playerTeamId;
    const selfRegister = String(formData.get("selfRegister") || "") === "1";
    if (!displayName || !teamId || !alias || !jerseyRaw || !position) {
      return setMessage("Completa nombre, apodo, dorsal y posicion para guardar la ficha.");
    }
    if (!Number.isInteger(jerseyNumber) || jerseyNumber < 1 || jerseyNumber > 99) {
      return setMessage("El dorsal tiene que ser un numero entre 1 y 99.");
    }
    const { supabase, userId } = await getUserId();
    if (!userId) return setMessage("Entra con Google para continuar.");
    const currentTeam = data.teams.find((team) => team.id === teamId);
    const requestedRole = String(formData.get("playerRole") || "player") === "captain" ? "captain" : "player";
    const memberRole = requestedRole === "captain" && selfRegister && currentTeam?.owner_id === userId ? "captain" : "player";
    const existingSelfPlayer = selfRegister ? data.players.find((player) => player.team_id === teamId && player.profile_id === userId) : null;
    const currentCount = data.players.filter((player) => player.team_id === teamId).length;
    if (!existingSelfPlayer && currentCount >= rosterRule.maxPlayers) {
      return setMessage(`Plantel completo para ${rosterRule.label}: ${rosterRule.starters} titulares + ${rosterRule.substitutes} suplentes.`);
    }
    const photoFile = formData.get("playerPhoto");
    const wantsPhotoUpload = photoFile instanceof File && photoFile.size > 0;
    /*
      Los dos motivos por los que una foto no se cambia ahora SE AVISAN, en vez de fallar en silencio:
      - sin Equipo Pro, antes la foto se ignoraba y el jugador no se enteraba de nada;
      - con los 3 cambios del mes usados, antes se abortaba la ficha ENTERA y se perdian los otros
        datos (nombre, dorsal, posicion).
      En los dos casos se guarda el resto y se explica que paso con la foto.
    */
    let photoWarning = "";
    /*
      Los 3 cambios de foto del mes son un LIMITE del plan, no un aviso.

      Antes el mensaje decia "quedo la foto anterior" y la foto se subia igual: el texto mentia y el
      limite no existia. Es el mismo tipo de contradiccion que ya aparecio con el recorte de fondo,
      asi que se corrige el comportamiento y no el texto.
    */
    let sinCambiosDisponibles = false;
    /*
      El dueno del club queda fuera del limite de 3 cambios.

      Por que: es quien administra el plantel y necesita poder corregir una foto mala (una foto
      cortada, un jugador que se fue, el escudo). El limite existe para evitar el abuso de los
      jugadores, no para trabar al club.

      Y hay un motivo duro: el conteo se apoya en `profile_media_updates`, una tabla que por
      politica de la base NADIE puede borrar, ni su propio dueno -- esta hecho asi a proposito,
      para que el limite no se pueda burlar. Sin esta salida, un conteo equivocado deja al club sin
      poder tocar la foto hasta el mes siguiente.
    */
    const esDuenoDelClub = Boolean(currentTeam && currentTeam.owner_id === userId);
    if (selfRegister && wantsPhotoUpload) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const { count, error: limitError } = await supabase
        .from("profile_media_updates")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("target_type", "player_photo")
        .gte("created_at", monthStart.toISOString());
      if (limitError) return setMessage(limitError.message);
      if ((count ?? 0) >= 3 && !esDuenoDelClub) {
        sinCambiosDisponibles = true;
        photoWarning = " Ya usaste los 3 cambios de foto de este mes: la foto quedo como estaba.";
      }
    }
    let photoSet: Awaited<ReturnType<typeof uploadPlayerPhotoSet>> = null;
    if (hasTeamProAccess(teamId) && !sinCambiosDisponibles) {
      try {
        photoSet = await uploadPlayerPhotoSet(supabase, userId, photoFile, readImageFrameOptions(formData, "playerPhoto", { shape: "circle", zoom: 1.08 }));
        if (photoSet && !photoSet.recorteAplicado) {
          // La foto entro, pero sin fondo transparente. Se dice, en vez de dejar al usuario
          // pensando que la app ignoro el recorte.
          photoWarning = " Tu foto se guardó, pero quedó con el fondo de atrás: probá de nuevo en un minuto.";
        }
      } catch (error) {
        return setMessage(error instanceof Error ? error.message : "No se pudo subir la foto del jugador.");
      }
    } else if (wantsPhotoUpload && !photoWarning) {
      photoWarning = " La foto no se cambio: para subir fotos hace falta Equipo Pro.";
    }
    const resolvedPhotoUrl = photoSet?.photoUrl ?? (selfRegister ? existingSelfPlayer?.photo_url ?? null : null);
    const payload = {
      team_id: teamId,
      profile_id: selfRegister ? userId : null,
      role: memberRole,
      display_name: displayName,
      alias,
      jersey_number: jerseyNumber,
      position,
      photo_url: resolvedPhotoUrl,
      avatar_url: photoSet?.avatarUrl ?? (selfRegister ? existingSelfPlayer?.avatar_url ?? existingSelfPlayer?.photo_url ?? null : null),
      card_photo_url: photoSet?.cardPhotoUrl ?? (selfRegister ? existingSelfPlayer?.card_photo_url ?? existingSelfPlayer?.photo_url ?? null : null),
      photo_frame: photoSet?.frame ?? (selfRegister ? existingSelfPlayer?.photo_frame ?? null : null)
    };
    /*
      Antes de guardar: si el club ya habia cargado a mano una ficha con el MISMO nombre y apodo, y
      esa ficha todavia no tiene cuenta, se RECLAMA en vez de crear otra.

      Caso real: el club creo "Lorenzo #1" el 9/6 y el usuario registro su ficha el 16/6. Como la
      fila vieja tenia `profile_id` nulo, el upsert por (team_id, profile_id) no la reconocio y creo
      una SEGUNDA ficha. Desde ahi el equipo tuvo dos jugadores iguales: el plantel mostraba la
      nueva y la cancha la vieja, asi que la foto "cambiaba en un solo lugar" y el resto seguia con
      la de antes.

      La comparacion se hace en memoria y no con `ilike` a proposito: un apodo con "_" o "%" es un
      comodin en SQL y reclamaria una ficha ajena. El equipo tiene pocas filas, asi que traerlas y
      comparar exacto (sin distinguir mayusculas) es barato y no se equivoca.
    */
    if (selfRegister && !existingSelfPlayer && displayName && alias) {
      const normalizar = (valor: string | null | undefined) => (valor ?? "").trim().toLowerCase();
      const { data: sinDueno } = await supabase
        .from("team_members")
        .select("id, display_name, alias")
        .eq("team_id", teamId)
        .is("profile_id", null);
      const candidata = (sinDueno ?? []).find(
        (ficha) => normalizar(ficha.display_name) === normalizar(displayName) && normalizar(ficha.alias) === normalizar(alias)
      );
      if (candidata) {
        await supabase.from("team_members").update({ profile_id: userId }).eq("id", candidata.id);
      }
    }

    const { data: savedPlayer, error } = selfRegister
      ? await supabase.from("team_members").upsert(payload, { onConflict: "team_id,profile_id" })
        .select("id")
        .single()
      : await supabase.from("team_members").insert(payload);
    const savedPlayerId = savedPlayer?.id ?? existingSelfPlayer?.id ?? null;
    if (!error && memberRole === "captain" && savedPlayerId) {
      await supabase
        .from("team_members")
        .update({ role: "player" })
        .eq("team_id", teamId)
        .eq("role", "captain")
        .neq("id", savedPlayerId);
    }
    if (!error && selfRegister && photoSet?.photoUrl) {
      await supabase.from("profile_media_updates").insert({
        user_id: userId,
        target_type: "player_photo",
        target_id: savedPlayerId
      });
    }
    if (!error && selfRegister && !existingSelfPlayer && pageInviteCode) {
      await supabase.rpc("record_invite_acceptance", {
        invite_code: pageInviteCode,
        accepted_team_id: teamId,
        accepted_tournament_id: data.activeTournament?.id ?? null,
        acceptance_metadata: { action: "player_joined", player_id: savedPlayerId }
      });
    }
    /*
     * LA IDENTIDAD QUEDA EN LA CUENTA, NO SOLO EN EL EQUIPO (16/10/2026).
     *
     * `team_members` guarda la ficha DE ESTE EQUIPO, y por eso hoy la identidad muere con el equipo: si
     * el jugador se va, o el club se borra, se van el nombre, el apodo, la posicion y la foto, y la
     * proxima invitacion lo obliga a cargar todo otra vez. `profiles` YA tiene los campos que hacen
     * falta -`display_name`, `avatar_url`, `favorite_position`-, y el repo ya usa este mismo upsert al
     * crear un enlace de invitacion (`app/api/invite-links/route.ts`): no se inventa un lugar nuevo.
     *
     * Palabras del dueno: "la ficha del jugador queda siempre en la app... para que si otro equipo lo
     * invita a jugar no necesite estar cargando siempre su ficha".
     *
     * SOLO con `selfRegister`: la identidad es de la persona. Una ficha que carga el club no puede
     * reescribirle el perfil a nadie que no sea su dueno.
     *
     * Y no puede tumbar la ficha: si el perfil no se escribe, lo que la persona vino a hacer -su ficha
     * en ESTE equipo- ya quedo guardado arriba.
     *
     * SE ACTUALIZA, NO SE HACE UPSERT, y no es un detalle: el `upsert` de PostgREST viaja como
     * `insert ... on conflict do update`, y `public.profiles` NO tiene politica de INSERT -solo de select
     * y de update-. Medido en produccion el 16/10/2026 contra la cuenta real: `POST /rest/v1/profiles`
     * devolvia 403 mientras la ficha del equipo se guardaba con 201, asi que la identidad nunca llegaba a
     * la cuenta. No hace falta el insert: la fila existe SIEMPRE, la crea el trigger
     * `app_private.handle_new_user` al dar de alta la cuenta. Con `update` alcanza la politica que ya
     * existe, "users can update own profile" (`id = auth.uid()`).
     *
     * Y el error se mira y se registra: supabase-js NO lanza, devuelve `{ error }`, asi que un `try/catch`
     * no ve el 403 y el fallo se vuelve invisible. Es la leccion de este mismo caso -el mismo que ya esta
     * anotado en `app/api/live/events/auto-create/route.ts`.
     *
     * `avatar_url` se omite cuando no hay foto nueva: omitirla en un update PRESERVA la que ya estaba.
     */
    if (!error && selfRegister) {
      /*
       * AL PERFIL VA LA CARA RECORTADA, NO LA FOTO ENTERA, y la diferencia no es cosmetica.
       *
       * `avatar_url` significa "la cara": `playerAvatarImage` la prefiere POR ESO -esta cortada para verse
       * chica-. La foto entera es `photo_url`, y es la que prefieren la carta y el editor. Escribir la foto
       * entera en `avatar_url` guardaba un dato con el nombre de otro, y el dia que alguien la use como
       * avatar iba a meter un cuerpo entero dentro de un circulo de 40 pixeles.
       *
       * Si el recorte de fondo no se pudo hacer, va la foto: mejor una cara con fondo que ninguna cara.
       */
      const caraParaElPerfil = photoSet?.avatarUrl || photoSet?.photoUrl || "";
      const { error: perfilError } = await supabase
        .from("profiles")
        .update({
          display_name: displayName,
          favorite_position: position || null,
          ...(caraParaElPerfil ? { avatar_url: caraParaElPerfil } : {}),
        })
        .eq("id", userId);
      if (perfilError) {
        console.error("Fulbito: no se pudo guardar la identidad del jugador en su perfil", userId, perfilError.message);
      } else {
        /*
         * EL APODO Y EL DORSAL VAN EN UN SEGUNDO `update`, Y NO ES UN DESCUIDO.
         *
         * `profiles` no tenia estas dos columnas: las agrega la migracion `20261016190000`. Si viajaran en
         * el MISMO `update` que el nombre, mientras la migracion no este aplicada la escritura entera
         * fallaria -el nombre y el puesto incluidos-, que es justo lo que hoy funciona. Van aparte: si las
         * columnas todavia no existen, lo unico que falta es el apodo y el dorsal, y la identidad ya quedo
         * guardada arriba.
         *
         * El error de "esa columna no existe todavia" es el estado ESPERADO antes de la migracion, asi que no
         * se registra como fallo: ver `COLUMNA_TODAVIA_INEXISTENTE`, arriba, con las dos formas en que el
         * error puede llegar. Cualquier otro codigo si se registra: ese seria un fallo de verdad.
         *
         * El dorsal vacio se guarda como `null`, no como 0: `Number("")` es 0, y un 0 guardado como si fuera
         * un dorsal es un dato que nadie cargo.
         */
        const { error: extraError } = await supabase
          .from("profiles")
          .update({ alias: alias || null, jersey_number: jerseyRaw ? jerseyNumber : null })
          .eq("id", userId);
        if (extraError && !COLUMNA_TODAVIA_INEXISTENTE.has(extraError.code ?? "")) {
          console.error("Fulbito: no se pudo guardar el apodo y el dorsal en el perfil", userId, extraError.message);
        }
      }
    }
    if (!error) window.setTimeout(() => router.refresh(), 800);
    setMessage((error ? error.message : selfRegister ? "Tu ficha quedo guardada en el plantel." : "Jugador agregado al plantel.") + photoWarning);
  }

  const nextMatch = resultMatches[0];
  const selectedBadgeUrl = selectedOwnedTeam?.badge_card_url || selectedOwnedTeam?.badge_icon_url || selectedOwnedTeam?.badge_url || null;

  const actionContent = (
    <>
      <div className="action-grid">
        {showTeam && selectedOwnedTeam ? (
          <article className={`action-card action-card--locked ${teamEditorOnly ? "action-card--team-editor-intro" : ""}`}>
            <ShieldPlus />
            <h3>{teamEditorOnly ? "Editar identidad del club" : "Elegir equipo propio"}</h3>
            <p>
              {teamEditorOnly
                ? `Actualiza el escudo de ${selectedOwnedTeam.name}. Fulbito genera la version principal, el icono y la carta, para que se vea bien en el mapa, la liga, el equipo y las cartas.`
                : `${selectedOwnedTeam.name} esta asociado a tu cuenta. ${data.activeTournament ? `Lo podes inscribir en ${data.activeTournament.name}.` : "Elegilo para gestionar plantel."} Esta copa permite ${rosterRule.starters} titulares + ${rosterRule.substitutes} suplentes.`}
            </p>
            {ownedTeams.length > 1 && !teamEditorOnly ? (
              <select value={selectedOwnedTeam.id} onChange={(event) => setSelectedOwnedTeamId(event.target.value)}>
                {ownedTeams.map((team) => (
                  <option key={team.id} value={team.id}>{team.name} / {team.short_name}</option>
                ))}
              </select>
            ) : null}
            {!teamEditorOnly ? <div className="team-invite-actions">
              {data.activeTournament ? (
                <button className="inline-enroll-button" disabled={selectedOwnedTeamEnrolled || pendingEnrollId === selectedOwnedTeam.id} onClick={enrollOwnedTeam} type="button">
                  {pendingEnrollId === selectedOwnedTeam.id ? <LoaderCircle className="button-spinner" size={16} /> : null}
                  {selectedOwnedTeamEnrolled ? "Equipo inscripto" : pendingEnrollId === selectedOwnedTeam.id ? "Inscribiendo" : data.activeTournament ? `Inscribir en ${data.activeTournament.name}` : "Inscribir en esta copa"}
                </button>
              ) : null}
              {/* El link de invitacion del panel del club tambien depende del plan: sin Equipo Pro no hay
                  plantel que llenar, y sumar jugadores a un equipo que no pago deja fichas a medias. */}
              {tieneProElEquipo && teamInviteHref(selectedOwnedTeam) ? (
                <a className="inline-whatsapp-button" href={teamInviteHref(selectedOwnedTeam)} rel="noreferrer" target="_blank">
                  Invitar jugadores por WhatsApp
                </a>
              ) : null}
            </div> : null}
          </article>
        ) : null}

        {(showTeam || soloAltaDeEquipo) && !teamEditorOnly ? <form action={createTeam} className={selectedOwnedTeam ? "action-card action-card--secondary" : "action-card"}>
          <ShieldPlus />
          <h3>{selectedOwnedTeam || soloAltaDeEquipo ? "Crear otro equipo" : "Crear equipo"}</h3>
          <p>{data.activeTournament ? `Se crea ahora. Para inscribirlo en ${data.activeTournament.name} hace falta Equipo Pro. ` : ""}El equipo se crea al instante y sin pagar, con nombre, sigla y barrio. Competir en un torneo y las fotos son de Equipo Pro.</p>
          <input name="teamName" placeholder="Nombre del club" required />
          <input name="shortName" maxLength={4} placeholder="Sigla" />
          <input name="neighborhood" placeholder="Barrio" />
          <input name="primaryColor" type="color" defaultValue="#eec15c" />
          {/* La categoria, solo si la cuenta tiene un club. Un equipo de amigos no la ve: el
              componente no dibuja nada y el formulario queda como estaba. */}
          <TeamCategoryPicker />
          <div className="pro-lock-note">
            <strong>Equipo Pro activa el escudo</strong>
            <span>Para cuidar Supabase, las imagenes del club quedan dentro de Equipo Pro.</span>
          </div>
          <SubmitButton idle="Guardar equipo" pending="Creando equipo" />
        </form> : null}

        {showTeam && selectedOwnedTeam && hasTeamProAccess(selectedOwnedTeam.id) ? (
          <form action={updateTeamBadge} className="action-card action-card--premium" id="team-badge-editor">
            <ShieldPlus />
            <h3>{teamEditorOnly ? "Subir nuevo escudo" : "Escudo premium"}</h3>
            <p>{selectedOwnedTeam.name} tiene Equipo Pro activo. Elegi la imagen, ajusta forma, zoom y posicion. Limite: 3 cambios por mes.</p>
            <input name="teamId" type="hidden" value={selectedOwnedTeam.id} />
            {/* La lista de formatos en el `accept` escondia las HEIC del telefono: la app las sabe leer y convertir, el selector no tiene por que filtrarlas. */}
              {/* El helper decia "JPG, PNG, WebP, HEIC o AVIF. Hasta 5 MB.": cinco formatos y un peso. La
                  persona elige una imagen del escudo, no un formato de archivo. El selector acepta todas. */}
              <MediaField accept="image/*" currentSrc={selectedBadgeUrl} helper="La imagen del escudo, lo mas clara posible." initialFrame={selectedOwnedTeam.badge_frame} label="Escudo del equipo" name="badgeFile" variant="crest" />
            <input name="primaryColor" type="color" defaultValue={selectedOwnedTeam.primary_color || "#eec15c"} />
            <SubmitButton idle="Actualizar escudo" pending="Guardando escudo" />
          </form>
        ) : null}

        {showTeam && teamEditorOnly && selectedOwnedTeam && !hasTeamProAccess(selectedOwnedTeam.id) ? (
          /*
           * TAL CUAL LA VERSION PRO.
           *
           * Aca hubo una tarjeta con boton "Activar Equipo Pro" —una accion que el formulario del
           * escudo en Pro NO tiene— y una version anterior que ademas lo titulaba "Escudo del club".
           * El texto de la version Pro dice lo mismo (que se habilita con Equipo Pro y que queda con
           * el limite de 3 cambios por mes) sin inventar una accion que en Pro no existe: la pantalla
           * de pago se abre desde donde ya se abria.
           */
          <article className="action-card action-card--locked">
            <ShieldPlus />
            <h3>Escudo bloqueado</h3>
            <p>La carga de escudo, icono y carta del club usa storage de Supabase. Se habilita con Equipo Pro y queda protegida por el limite de 3 cambios por mes.</p>
          </article>
        ) : null}

        {showVenue ? canchaGuardada ? (
          <section aria-live="polite" className="venue-ok">
            <CheckCircle2 aria-hidden size={22} />
            <div className="venue-ok__texto">
              {/*
                EL TITULO DECIA "QUEDO EN REVISION" Y EL TEXTO "YA ESTA PUBLICADA" (18/10/2026).

                Lo que queda en revision es la BONIFICACION de Cancha Pro, no la cancha: la cancha
                se publica al instante. Un titulo que dice "en revision" justo arriba de "ya esta
                publicada" deja al dueno sin saber si su cancha se ve o no, que es exactamente lo
                que vino a resolver.

                Y la accion principal no era "sumar otra cancha": despues de publicar, lo que sigue
                es ver como quedo y compartirla. "Sumar otra" queda como secundaria.
              */}
              <strong>Tu cancha ya está publicada</strong>
              <p>{canchaGuardada.nombre} ya se ve en Canchas, con su mapa y su WhatsApp.</p>
              {canchaGuardada.nota ? (
                <p className="venue-ok__nota">{canchaGuardada.nota}</p>
              ) : (
                <p>La bonificación fundacional de Cancha Pro queda en revisión; te avisamos cuando esté aprobada.</p>
              )}
            </div>
            <a className="venue-ok__gestionar" href="/mis-canchas">Gestionar mi cancha</a>
            <button className="venue-ok__otra" onClick={resetearCancha} type="button">
              Sumar otra cancha
            </button>
          </section>
        ) : (
          <form action={createVenue} className="action-card action-card--venue" data-paso={venueStep === 1 ? "01" : "02"}>
          <MapPinned />
          <input name="venueMode" type="hidden" value="pro" />
          <h3>Publicá tu cancha</h3>
          <p>Dos pasos: los datos de la cancha y después dónde está. Las fotos, los precios y los horarios van en el paso 2, cuando quieras.</p>
          {/*
            PASO 1: QUE ES TU CANCHA.

            Las dos secciones viven en el MISMO formulario con `hidden`, no en dos pantallas
            separadas. Es el mismo patron de `components/equipo/alta-de-equipo-pasos.tsx`, y tiene una
            razon concreta: los campos siguen montados, asi que ir y volver no pierde nada y el envio
            sigue siendo uno solo.

            `view-transition-name` le da al navegador un solo elemento que fundir entre paso y paso.
          */}
          <section className="venue-step" hidden={venueStep !== 1} style={{ viewTransitionName: "venue-step" }}>
          <section className="venue-surface-panel" aria-label="Formato de cancha">
            {venueSurfaces.map((surface) => <input key={surface} name="venueSurface" type="hidden" value={surface} />)}
            <span>Formato de cancha</span>
            <div className="venue-surface-options">
              {venueSurfaceOptions.map((option) => (
                <button
                  aria-pressed={venueSurfaces.includes(option.value)}
                  className={venueSurfaces.includes(option.value) ? "is-active" : ""}
                  key={option.value}
                  onClick={() => toggleVenueSurface(option.value)}
                  type="button"
                >
                  <strong>{option.label}</strong>
                  <small>{option.detail}</small>
                </button>
              ))}
            </div>
          </section>
          <section className="venue-quick-form" aria-label="Datos de la cancha">
            <header>
              <strong>Lo esencial</strong>
              <small>Paso 1 de 2</small>
            </header>
            {/*
              LABELS QUE NO SE VAN CON LO ESCRITO (17/10/2026).

              Medido en el telefono: los cuatro campos del paso 1 solo tenian placeholder. Al empezar a
              escribir, el texto desaparecia y ya no se sabia que campo era — molesto en cuatro campos,
              peor al volver del paso 2 con todo cargado.
            */}
            <label className="venue-field">
              <span>Nombre de la cancha</span>
              <input aria-label="Nombre de la cancha" autoComplete="organization" name="venueName" onChange={(event) => updateVenueDraft("name", event.target.value)} placeholder="Como la conoce la gente" required value={venueDraft.name} />
            </label>
            <label className="venue-field">
              <span>Barrio o zona</span>
              <input aria-label="Barrio o zona" autoComplete="address-level3" defaultValue={venueDraft.neighborhood} list="venue-neighborhood-options" name="venueNeighborhood" onChange={(event) => updateVenueDraft("neighborhood", event.target.value)} placeholder="Te sugerimos los que ya usan" />
            </label>
            <datalist id="venue-neighborhood-options">
              {venueNeighborhoodSuggestions.map((option) => <option key={option} value={option} />)}
            </datalist>
            <span className="venue-field__label">WhatsApp de la cancha</span>
            <div className="venue-phone-input">
              <FlagCountrySelect name="phoneCountryIso" value={venuePhoneCountryIso} onChange={setVenuePhoneCountryIso} />
              <input aria-label="Numero de WhatsApp" autoComplete="tel-national" name="venuePhoneNational" inputMode="tel" onChange={(event) => updateVenueDraft("phone", event.target.value)} placeholder={`WhatsApp ${selectedPhoneCountry.placeholder}`} required value={venueDraft.phone} />
              <small>Fulbito arma el prefijo {selectedPhoneCountry.dialCode}. En Argentina podes escribirlo con o sin 9.</small>
            </div>
            {/*
              EL DOMICILIO SALE DEL ACORDEON Y PASA A SER OBLIGATORIO (16/10/2026).

              Estaba escondido dentro de un `<details>` rotulado "(opcional)", con un texto que
              invitaba a saltearlo ("si lo dejas vacio la cancha igual se publica"). Y el envio lo
              RECHAZABA. Se corrige por el lado que sirve al producto: una cancha sin domicilio no
              se puede ubicar, y el mapa es el producto. Se pide de frente.
            */}
            <label className="venue-quick-form__address">
              <span>Domicilio de la cancha</span>
              <input
                aria-label="Domicilio de la cancha"
                autoComplete="street-address"
                name="venueAddress"
                onChange={(event) => updateVenueDraft("address", event.target.value)}
                placeholder="Calle y número"
                required
                value={venueDraft.address}
              />
              <small>Es lo que permite ubicar la cancha en el mapa.</small>
            </label>
            <article className="venue-preview-card" aria-live="polite">
              <span>Asi va a aparecer en Canchas</span>
              <strong>{venueDraft.name.trim() || "Tu cancha"}</strong>
                        <small>{venueDraft.address.trim() || "El domicilio que cargues arriba"}</small>
              <em>{normalizeVenuePhoneForCountry(venuePhoneCountryIso, venueDraft.phone) ? "WhatsApp listo para que te escriban" : "Falta tu WhatsApp"}</em>
            </article>
          </section>
            {/*
              "CONTINUAR" NO DEJA AVANZAR CON EL PASO VACIO (16/10/2026).

              Medido en el telefono sobre el build anterior: se podia pasar al paso 2 sin nombre, sin
              WhatsApp y sin domicilio, y recien ahi el boton de guardar decia "Faltan 3 datos" — o
              sea, habia que volver. El aviso existia, pero en el paso equivocado.

              El paso 1 pide exactamente lo mismo que va a exigir el envio: nombre, WhatsApp y
              domicilio. Con eso completo, se avanza. Sin eso, el boton lo dice.
            */}
            <button
              className="venue-step-next"
              disabled={!venuePaso1Listo}
              onClick={() => cambiarPasoDeLaCancha(2)}
              type="button"
            >
              Continuar
            </button>
            {venuePaso1Listo ? null : (
              <p aria-live="polite" className="venue-step-hint">{venueFaltaPaso1Detalle}</p>
            )}
          </section>
          {/*
            PASO 2: DONDE ESTA Y COMO SE MUESTRA.

            Este es el UNICO corte real del alta. La ubicacion es lo mas laborioso, lo unico que
            BLOQUEA la publicacion, y lo que necesita explicacion. Todo lo anterior se completa de
            corrido; cortarlo en cuatro pasos habria agregado tres toques sin agregar claridad.
          */}
          <section className="venue-step" hidden={venueStep !== 2} style={{ viewTransitionName: "venue-step" }}>
          <VenueLocationPicker barrio={venueDraft.neighborhood} direccion={venueDraft.address} onReadyChange={setVenueLocationReady} />
          {venueProPlan ? (
            <section className="venue-pro-inline">
              <div className="venue-pro-inline__headline">
                <div>
                  <strong>Cancha PRO</strong>
                  <span>Foto, precios visibles, mapa destacado y carteleria LED.</span>
                </div>
                <b>{venueSelectedAmount > 0 ? `${formatPaymentMoney(venueSelectedAmount)} ${venueBillingPeriod === "annual" ? "/ anual" : "/ mes"}` : "Bonificada"}</b>
              </div>
              <VenueGalleryField previews={venueImagePreviews} onPreviewsChange={updateVenueImagePreviews} />
              <section className="venue-format-price-list">
                <span>Precio por formato seleccionado</span>
                {venueSurfaces.map((surface) => {
                  const option = venueSurfaceOptions.find((item) => item.value === surface);
                  return (
                    <label key={surface}>
                      <small>{option?.label ?? surface}</small>
                      {/*
                        EL PRECIO DICE LA UNIDAD SIN QUE HAYA QUE ADIVINARLA (18/10/2026).

                        El campo decia "Precio 5 vs 5" y nada mas: ni moneda ni por cuanto. El
                        aria-label si decia "por hora", pero eso lo escucha un lector de pantalla, no
                        el dueno. Ahora el $ y el /hora estan a la vista, siempre, aunque el campo
                        este vacio.
                      */}
                      <span className="venue-price-input">
                        <span aria-hidden="true" className="venue-price-input__signo">$</span>
                        <input
                          aria-label={`Precio por hora ${option?.label ?? surface}`}
                          inputMode="numeric"
                          name={`price_${surface}`}
                          onChange={(event) => setVenueFormatPrices((actual) => ({ ...actual, [surface]: event.target.value }))}
                          placeholder="Por hora"
                          value={venueFormatPrices[surface] ?? ""}
                        />
                        <span aria-hidden="true" className="venue-price-input__unidad">/hora</span>
                      </span>
                    </label>
                  );
                })}
              </section>
              {/*
                HORARIOS Y SEÑA CON NOMBRE A LA VISTA (18/10/2026).

                Los dos eran inputs sueltos que se explicaban SOLO con el placeholder. Es el mismo
                defecto que ya se habia corregido en los campos del paso 1: al empezar a escribir,
                el texto desaparece y el campo queda sin nombre. "Lun a Dom 17 a 01" se lee como un
                ejemplo de lo que hay que escribir, no como el titulo del campo.
              */}
              <div className="creator-inline venue-pro-extra-fields">
                <label className="venue-field">
                  <span>Horarios visibles</span>
                  <input aria-label="Horarios visibles de la cancha" defaultValue={venueDraft.openHours} name="openHours" onChange={(event) => updateVenueDraft("openHours", event.target.value)} placeholder="Lun a Dom, 17 a 01" />
                </label>
                <label className="venue-field">
                  <span>Seña sugerida (opcional)</span>
                  <input
                    aria-label="Sena o reserva sugerida"
                    inputMode="numeric"
                    name="reserveFee"
                    onChange={(event) => setVenueReserveFee(event.target.value)}
                    placeholder="Ej. 15000"
                    value={venueReserveFee}
                  />
                </label>
              </div>
            </section>
          ) : (
            <div className="pro-lock-note">
              <strong>Cancha Pro no disponible</strong>
              <span>No encontramos el plan activo. Fulbito debe revisar la configuracion.</span>
            </div>
          )}
          {/* Un boton comun, y no el deslizable. Para publicar una cancha no hace falta arrastrar una bolita
              para confirmar: ese gesto se usa para lo que no se puede deshacer, y publicar tu propia
              cancha se puede editar despues. Pedir un gesto extra para algo reversible es friccion que no
              compra nada. */}
          <div className="venue-step-nav">
            <button className="venue-step-back" onClick={() => cambiarPasoDeLaCancha(1)} type="button">
              Volver
            </button>
          </div>
          <VenueSaveButton canSubmit={venueCanSubmit} />
          {venueCanSubmit ? null : (
            <p aria-live="polite" className="venue-step-hint">{venueFaltaDetalle}</p>
          )}
          </section>
          </form>
        ) : null}

        {showPlayer && rosterFull && !selfPlayerMode ? (
          <article className="action-card action-card--locked">
            <UserPlus />
            <h3>Plantel completo</h3>
            <p>{managedTeam?.name} ya tiene {managedTeamPlayers.length}/{rosterRule.maxPlayers} jugadores para {rosterRule.label}: {rosterRule.starters} titulares + {rosterRule.substitutes} suplentes.</p>
            {teamInviteHref() ? <a className="inline-whatsapp-button" href={teamInviteHref()} rel="noreferrer" target="_blank">Compartir equipo</a> : null}
          </article>
        ) : null}

        {/*
          EL DUEÑO INVITA, NO CARGA FICHAS DE OTROS.

          Aca habia un formulario manual —"Agregar jugador" en la cancha, "Cargar VOL 5" en el
          puesto— con el que el dueño cargaba la ficha de cualquier otro. Eso deja fichas sin dueño:
          la carta, la foto y las estadisticas quedan de nadie, y el jugador no puede editarlas
          despues porque la app no lo reconoce.

          El alta de un jugador es SIEMPRE su propia ficha: el club manda el link, el jugador la
          completa y queda en el plantel. Por eso el formulario queda solo para `selfPlayerMode`
          (mi ficha) y los otros dos modos ofrecen la invitacion.
        */}
        {showPlayer && !selfPlayerMode && !rosterFull ? (
          <article className={`action-card ${tieneProElEquipo ? "" : "action-card--locked"}`}>
            <UserPlus />
            <h3>{mode === "slot" ? `Invitar para ${slotDraft?.label ?? "este puesto"}` : "Invitar jugadores"}</h3>
            {/*
              SIN EQUIPO PRO NO SE INVITA (16/10/2026).
              Pedido del dueno: "si el equipo no pago el pro, no deberia poder estar enviando invitaciones...
              deberia estar apagado o no deberia aparecer". Y tiene una razon de fondo: los jugadores SOLO
              existen dentro de un equipo Pro -es lo que les da la foto, la carta y las estadisticas-, asi que
              dejar entrar gente a un equipo que no pago llena el plantel de fichas a medias que despues hay
              que arreglar de a una. El orden es: primero el plan, despues los jugadores.
              El link no se dibuja y en su lugar se dice que falta: esconderlo sin explicar deja al dueno
              buscando un boton que nunca va a aparecer.
            */}
            <p>{tieneProElEquipo
              ? "Cada jugador carga su propia ficha: le mandas el link, completa nombre, apodo, dorsal y posicion, y queda en el plantel. El club no carga fichas de otros."
              : "Para sumar jugadores primero el club tiene que activar Equipo Pro: es lo que habilita la foto, la carta y las estadisticas de cada uno. Activalo y volve aca: el link de invitacion aparece en cuanto el plan este activo."}</p>
            {/* En el puesto, el link ya lo dibuja la pantalla justo abajo; aca no se repite. */}
            {mode === "slot" || !tieneProElEquipo || !teamInviteHref() ? null : (
              <a className="inline-whatsapp-button" href={teamInviteHref()} rel="noreferrer" target="_blank">Invitar por WhatsApp</a>
            )}
          </article>
        ) : null}

        {showPlayer && selfPlayerMode ? <form action={createPlayer} className="action-card action-card--self-player">
          <UserPlus />
          <h3>{ownManagedPlayer ? "Editar mi ficha" : "Completar mi ficha"}</h3>
          <p>
            {hasTeamProAccess(playerTeamId)
              ? ownManagedPlayer
                    ? "Cambiá tu nombre, apodo, dorsal, posición y acomodá tu foto."
                : "Carga tu nombre, apodo, dorsal, posicion y foto para quedar en el plantel."
              : "Carga tu nombre, apodo, dorsal y posicion. La foto se habilita si el club activa Equipo Pro."}
          </p>
          {/* El contador de fotos, ANTES de intentar: hoy el limite recien se descubre al guardar. */}
          {selfPlayerMode && photoChangesLeft !== null ? (
            <p className="player-photo-counter">
              {photoChangesLeft > 0
                ? `Te quedan ${photoChangesLeft} ${photoChangesLeft === 1 ? "cambio" : "cambios"} de foto este mes.`
                : "Ya usaste los 3 cambios de foto de este mes. El mes que viene se renuevan."}
            </p>
            ) : null}
            {/*
              EL MARCADOR QUE DISTINGUE "CARGO MI FICHA" DE "CARGO LA FICHA DE OTRO".

              `createPlayer` decide con esta marca: si el jugador se carga a si mismo, guarda
              `profile_id: userId` (la ficha queda atada a una cuenta). Si no viene la marca, guarda
              `profile_id: null`, o sea una ficha SIN DUENO cargada por el dueno del equipo.

              Esta linea existia y se perdio al reformatear este bloque el 28/9 (commit a63e389). Sin
              ella, la marca NUNCA llega y todo se guarda como si el dueno cargara a otro: el camino
              "mi ficha" queda muerto aunque la pantalla lo siga ofreciendo.
            */}
            {selfPlayerMode ? <input name="selfRegister" type="hidden" value="1" /> : null}
            <select name="playerTeamId" defaultValue={playerTeamId}>
            {managedTeam ? <option value={managedTeam.id}>{managedTeam.name}</option> : null}
          </select>
          <input name="playerName" onChange={(event) => setPlayerDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Nombre y apellido" value={playerDraft.name} />
          <input name="alias" onChange={(event) => setPlayerDraft((current) => ({ ...current, alias: event.target.value }))} placeholder="Apodo" value={playerDraft.alias} />
          <input name="jerseyNumber" inputMode="numeric" onChange={(event) => setPlayerDraft((current) => ({ ...current, jersey: event.target.value.replace(/\D/g, "").slice(0, 2) }))} placeholder="Dorsal" value={playerDraft.jersey} />
          {/*
            EL PUESTO OFRECIDO, CON SU RESPUESTA (16/10/2026).

            El campo oculto vive ACA y no dentro del selector: el selector se esconde cuando el invitado ya
            respondio la oferta, y si el input viviera adentro, el puesto no viajaria al guardar.

            El que llega por un enlace de puesto YA dijo que si al tocar el mensaje, pero lo dijo en WhatsApp,
            no aca: por eso la oferta se muestra y se responde en pantalla, en vez de dar el puesto por
            aceptado en silencio. Y mientras no responda, el puesto ofrecido viene puesto en la ficha.
          */}
          <input name="position" type="hidden" value={playerDraft.position} />
          {puestoOfrecido ? (
            <div className="player-position-offer">
              <span className="player-position-offer__ceja">Te invitan como</span>
              <strong className="player-position-offer__puesto">{puestoOfrecido}</strong>
              {respuestaAlPuesto === "pendiente" ? (
                <>
                  <p>Si aceptas, tu ficha queda con ese puesto.</p>
                  <div className="player-position-offer__acciones">
                    <button
                      onClick={() => {
                        setPlayerDraft((current) => ({ ...current, position: puestoOfrecido }));
                        setRespuestaAlPuesto("aceptada");
                      }}
                      type="button"
                    >
                      Acepto el puesto
                    </button>
                    <button
                      onClick={() => {
                        /* Rechazar LIMPIA el puesto, y eso es lo que lo hace un rechazo de verdad: el
                           puesto ofrecido viene preseleccionado, asi que si quedara puesto, "prefiero otro"
                           no preferiria nada. */
                        setPlayerDraft((current) => ({ ...current, position: "" }));
                        setRespuestaAlPuesto("rechazada");
                      }}
                      type="button"
                    >
                      Prefiero otro puesto
                    </button>
                  </div>
                </>
              ) : respuestaAlPuesto === "aceptada" ? (
                <p className="player-position-offer__resuelto">
                  Vas de {puestoOfrecido}.{" "}
                  <button onClick={() => setRespuestaAlPuesto("rechazada")} type="button">
                    Cambiar
                  </button>
                </p>
              ) : (
                <p className="player-position-offer__resuelto">Elegi tu puesto mas abajo.</p>
              )}
            </div>
          ) : null}
          {selectorDePuestoVisible ? (
            <PlayerPositionPicker value={playerDraft.position} onChange={(position) => setPlayerDraft((current) => ({ ...current, position }))} />
          ) : null}
          {selfPlayerMode && managedTeam?.owner_id === data.user?.id ? (
            <PlayerRolePicker value={playerDraft.role} onChange={(role) => setPlayerDraft((current) => ({ ...current, role }))} />
          ) : (
            <input name="playerRole" type="hidden" value={ownManagedPlayer?.role ?? "player"} />
          )}
          {selfPlayerMode ? (
            <div className="player-form-rules">
              Tu cuenta puede tener una sola ficha en este club. Si ya existe, Fulbito actualiza esa misma ficha. No podes modificar fichas de otros jugadores.
            </div>
          ) : null}
          {hasTeamProAccess(playerTeamId) ? (
            <>
              <PlayerPhotoGuide />
            <MediaField
              accept="image/*"
              currentSrc={selfPlayerMode ? ownManagedPlayer?.photo_url || ownManagedPlayer?.card_photo_url || ownManagedPlayer?.avatar_url || null : null}
                helper={selfPlayerMode && ownManagedPlayer ? "Tocá tu foto para agrandarla, achicarla o centrar tu cara. También podés elegir otra." : "De frente, con buena luz y la cara bien visible."}
                initialFrame={selfPlayerMode ? ownManagedPlayer?.photo_frame : null}
                label={selfPlayerMode && ownManagedPlayer ? "Foto actual de mi ficha" : "Foto para carta premium"}
                name="playerPhoto"
                variant="avatar"
              />
            </>
          ) : (
            /* TAL CUAL LA VERSION PRO: mismo lugar del cargador de fotos, mismo texto y sin boton. */
            <div className="pro-lock-note">
              <strong>Fotos bloqueadas en modo gratis</strong>
              <span>Activa Equipo Pro para subir rostros, generar cartas y compartir fichas premium.</span>
            </div>
          )}
          <SubmitButton
            disabled={!playerCanSubmit}
            disabledLabel={playerSubmitDisabledLabel}
            idle={ownManagedPlayer ? "Actualizar mi ficha" : "Guardar mi ficha"}
            pending="Guardando jugador"
          />
        </form> : null}

        {showResult ? <form action={submitResult} className="action-card">
          <Flag />
          <h3>Enviar resultado</h3>
          <p>El marcador queda pendiente hasta validacion de cancha, veedor u organizador.</p>
          <select name="matchId" defaultValue={nextMatch?.id}>
            {resultMatches.map((match) => (
              <option key={match.id} value={match.id}>
                {match.homeTeam?.short_name ?? "LOC"} vs {match.awayTeam?.short_name ?? "VIS"} - {match.round_name}
              </option>
            ))}
          </select>
          <div className="score-fields">
            <input name="homeScore" inputMode="numeric" placeholder="Local" />
            <input name="awayScore" inputMode="numeric" placeholder="Visitante" />
          </div>
          {/*
            Penales: solo hacen falta en eliminatorias, y solo si el partido termino empatado. Se
            muestran siempre y no se esconden segun la fase: esconder un campo obliga al veedor a
            darse cuenta de que la fase cambio, y el que esta en la cancha no tiene por que saber
            la diferencia entre una zona y una llave. Vacios = no hubo penales.
          */}
          <div className="score-fields">
            <input name="homePenalties" inputMode="numeric" placeholder="Penales local" />
            <input name="awayPenalties" inputMode="numeric" placeholder="Penales visitante" />
          </div>
          <input name="note" placeholder="Nota del veedor" />
          <SubmitButton idle="Enviar a validacion" pending="Enviando resultado" />
        </form> : null}

        {(mode === "result" && !hasMatches) ? (
          <article className="action-card action-card--locked">
            <Flag />
            <h3>Sin partidos para cargar</h3>
            <p>Cuando crees o te sumes a un torneo, aca aparece el acta para enviar resultados.</p>
          </article>
        ) : null}
      </div>
      {message ? <p className="console-message">{message}</p> : null}
    </>
  );
  const drawerLabel = mode === "squad"
    ? "Crear o elegir equipo"
    : mode === "result"
      ? "Cargar resultado"
      : "Acciones disponibles";

  return (
    <section className={`action-console action-console--${mode}${teamEditorOnly ? " action-console--team-editor" : ""}`} id="acciones">
      {mode === "all" ? (
        <>
          <div className="section-heading">
            <p className="eyebrow">Acciones reales</p>
            <h2>Consola segun rol</h2>
            <p>Estas acciones ya escriben contra Supabase cuando hay sesion activa y permisos RLS.</p>
          </div>
          {actionContent}
        </>
      ) : mode === "slot" || mode === "venue" || mode === "self-player" || teamEditorOnly || soloAltaDeEquipo ? (
        actionContent
      ) : (
        <details className="action-drawer">
          <summary>{drawerLabel}</summary>
          {actionContent}
        </details>
      )}
    </section>
  );
}

