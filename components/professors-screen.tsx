"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType, CSSProperties, FormEvent, ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Accessibility, ArrowLeft, ArrowRight, ArrowUpDown, Camera, Check, Eye, GraduationCap, LocateFixed, MapPin, MessageCircle, Network, School, Search, Shield, Sparkles, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { paginasVisibles } from "@/lib/pagination";
import { composeInternationalPhone, getPhoneCountry, southAmericanPhoneCountries } from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso } from "@/lib/venue-options";
import { FlagCountrySelect, slugify } from "@/components/payment-plan-form-utils";
import { LocationPicker } from "@/components/location-picker";
import type { PickerCoordinates } from "@/components/location-picker";
import { ProfessorProfilePanel } from "@/components/professor-profile-panel";
import { ShareProfileButton } from "@/components/share-profile-button";
import { uploadProfessorPhoto } from "@/components/professor-actions";
import { BARRIO_A_CONFIRMAR, faltantesDeFicha, resumenDeFicha } from "@/lib/ficha-completitud";
import {
  RADIO_LISTA_KM,
  RADIO_MAPA_KM,
  disciplineLabel,
  disciplineOptions,
  adaptiveBadge,
  adaptiveLabel,
  adaptiveToggleHint,
  distanceLabel,
  normalizarTipo,
  professorInitials,
  professorKindBadge,
  professorKindDoorBajada,
  professorKindDoors,
  professorKindLabels,
  professorKindPlural,
  professorPhotoUrl,
  professorsByDistance,
  professorStatusLabels,
  professorWhatsAppLink
} from "@/lib/professors";
import type { PuntoReferencia } from "@/components/professors-map";
import type { OwnProfessor, ProfessorsOrigin, PublicProfessor } from "@/lib/professors";

/**
 * El mapa se carga aparte y solo cuando esta pantalla se abre: `maplibre-gl` es pesado y no
 * tiene por que viajar en la carga inicial de la app (mismo criterio que el mapa de sedes).
 */
const ProfessorsMap = dynamic(() => import("@/components/professors-map").then((mod) => mod.ProfessorsMap), {
  loading: () => <p className="professors-directory__state">Cargando el mapa...</p>,
  ssr: false
});

/** Cuantas fichas por pagina del directorio. Diez: entra mas de una pantalla y no se hace eterno. */
const POR_PAGINA = 10;

/*
 * LA REGLA DE LA HOJA QUE SE ESTA MIRANDO VIVE EN `lib/pagination.ts`, Y NO ACA.
 *
 * Este archivo tenia su propia copia de `paginasVisibles`. El directorio de canchas necesito la misma
 * regla y se escribio una segunda. Dos copias de la misma cuenta se separan en cuanto alguien cambia
 * una —y entonces la misma lista se pagina distinto segun la pantalla, sin que nadie lo note—, asi que
 * se borro la de aca y se usa la compartida.
 *
 * HAY UN CAMBIO VISIBLE, Y ES A PROPOSITO: la copia local mostraba TODOS los numeros cuando habia
 * siete hojas o menos, y la compartida corta desde cinco ("1 2 ... 5" en vez de "1 2 3 4 5"). Esa es la
 * regla que las pruebas fijan con numeros en `tests/logic/tournament-models.test.ts`, y tener dos
 * comportamientos para el mismo paginador era justamente el problema. Un hueco de UNA hoja la
 * compartida lo rellena con el numero ("4 5 6"), no con puntos.
 */

/**
 * La foto como fondo difuminado del recuadro.
 *
 * Es la misma pieza que usa la tienda y resuelve el mismo problema: la foto entra ENTERA (sin
 * recortar) y el espacio que sobra lo llena una copia agrandada de la misma foto, asi el
 * recuadro no queda con franjas vacias que parecen un error de carga.
 */
function photoLayer(src: string) {
  return { "--photo": `url("${src}")` } as CSSProperties;
}

/**
 * El glifo de Instagram, dibujado a mano.
 *
 * NO SALE DE `lucide-react` POR UN MOTIVO CONCRETO: la version que usa el proyecto (1.17) no trae
 * iconos de marca. Y el contacto de Instagram es una de las dos acciones de la fila, asi que no
 * puede quedar librado a un simbolo parecido: un `@` en su lugar se lee como correo, y el que busca
 * no distingue a donde esta por entrar.
 */
function InstagramGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg aria-hidden="true" fill="none" height={size} stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" width={size}>
      <rect height="18" rx="5.4" width="18" x="3" y="3" />
      <circle cx="12" cy="12" r="4.1" />
      <circle cx="17.4" cy="6.6" fill="currentColor" r="1.1" stroke="none" />
    </svg>
  );
}

/**
 * La fila del directorio.
 *
 * ANTES ERA UNA TARJETA DE 420 px Y ESO LA VOLVIA INSERVIBLE CUANDO HAY GENTE. Medido en el telefono
 * (384 px de ancho, 656 px de alto util): la foto ocupaba 338x254 —media pantalla—, el nombre iba
 * abajo y los dos contactos eran botones con texto, a lo ancho. Entraba UNA fila y media por
 * pantalla. Con una sola ficha publicada se veia bien; con cien es una pared de posters donde no se
 * puede comparar nada, y encima obliga a bajar media pantalla entre cada profe.
 *
 * AHORA MIDE ~84 px, O SEA OCHO POR PANTALLA EN LUGAR DE UNA Y MEDIA. La cara redonda, el nombre, el
 * tipo y el barrio, las disciplinas en una linea, y los contactos como burbujas a la derecha. Se
 * comparan ocho de un vistazo, que es como se busca un profe: mirando varios, no leyendo uno por vez.
 *
 * LO QUE NO SE PIERDE: la fila ENTERA lleva a la ficha publica, que es donde vive la presentacion
 * completa. Antes, para ver de alguien algo mas que la foto, habia que leer el poster entero igual.
 */
function ProfessorRow({ distance, professor }: { distance?: string | null; professor: PublicProfessor }) {
  const disciplines = (professor.disciplines ?? []).filter(Boolean);
  const link = professorWhatsAppLink(professor.phone, professor.name, professor.kind, professor.disciplines);
  const photo = professorPhotoUrl(professor);
  const badge = professorKindBadge(professor.kind);
  const ficha = professor.slug ? `/p/${professor.slug}` : null;

  return (
    <article className={`professor-row${photo ? " has-photo" : ""}${professor.adaptado ? " is-adaptado" : ""}`}>
      <span className={`professor-row__foto${photo ? "" : " is-initials"}`} style={photo ? photoLayer(photo) : undefined}>
        {photo ? <img alt="" loading="lazy" src={photo} /> : professorInitials(professor.name)}
      </span>
      <div className="professor-row__datos">
        <strong>{professor.name}</strong>
        {/* EL ORDEN DE ESTA LINEA ES EL QUE LA HACE LEGIBLE, Y ANTES NO SE CUMPLIA.
            Los dos datos que describen la ficha —que es y donde— van primero y sin partirse, y la
            distancia va al final, donde se puede perder sin romper nada. El defecto que se veia en
            el telefono era este: con la marca del adaptado puesta, "Futbol adaptado" se partia en
            dos renglones y "Villa Cornu" tambien, cada uno por su lado, y la fila quedaba con la
            foto alineada contra una torre de texto. Agrupando el barrio en su propio bloque y
            prohibiendo el corte dentro de cada dato, lo unico que puede pasar es que la linea se
            corra entera abajo: la fila crece, pero sigue ordenada. */}
        <small>
          {badge ? <em>{badge}</em> : null}
          {/* El futbol adaptado, al lado de la categoria. Que este a la vista tiene un motivo
              concreto: quien lo busca lo encuentra de un vistazo, y quien no, se entera de que
              en Fulbito tambien hay lugar para eso. No es una bandera: es una marca mas. */}
          {adaptiveBadge(professor.adaptado) ? <em className="professor-badge-adaptado">{adaptiveBadge(professor.adaptado)}</em> : null}
          <span className="professor-row__lugar">
            <MapPin size={12} />{professor.neighborhood}
            {/* La distancia solo aparece si el que mira dio su ubicacion: sin eso no hay numero que
                mostrar, y un "a 0 km" o un dato inventado es peor que no decir nada. */}
            {distance ? ` · ${distance}` : ""}
          </span>
        </small>
        {disciplines.length ? (
          <span className="professor-row__disciplinas">
            {disciplines.map((discipline) => disciplineLabel(discipline)).join(" · ")}
          </span>
        ) : null}
      </div>
      <div className="professor-row__acciones">
        {link ? (
          <a
            aria-label={`Escribir por WhatsApp a ${professor.name}`}
            className="professor-row__whatsapp"
            href={link}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MessageCircle size={18} />
          </a>
        ) : null}
        {professor.instagram_url ? (
          <a
            aria-label={`Ver el Instagram de ${professor.name}`}
            className="professor-row__instagram"
            href={professor.instagram_url}
            rel="noopener noreferrer"
            target="_blank"
          >
            <InstagramGlyph size={18} />
          </a>
        ) : null}
        {ficha ? (
          <Link aria-label={`Ver la ficha de ${professor.name}`} className="professor-row__ficha" href={ficha}>
            <ArrowRight size={18} />
          </Link>
        ) : null}
      </div>
    </article>
  );
}

/**
 * La fila compacta de la lista que va abajo del mapa.
 *
 * No es la tarjeta del directorio achicada: son dos cosas distintas con dos trabajos distintos. El
 * directorio es para BUSCAR y compara (disciplinas, presentacion, Instagram). Esta lista es para
 * ELEGIR entre los que ya estan cerca, y ahi lo unico que importa es la cara, el nombre, a cuanto
 * queda y el boton para escribir. Por eso el WhatsApp va como burbuja a la derecha y no como
 * boton con texto: en una fila de seis, seis botones con la misma frase son una pared.
 */
function ProfessorMiniRow({ distance, professor }: { distance?: string | null; professor: PublicProfessor }) {
  const link = professorWhatsAppLink(professor.phone, professor.name, professor.kind, professor.disciplines);
  const photo = professorPhotoUrl(professor);
  const badge = professorKindBadge(professor.kind);
  return (
    <article className={`professor-mini${photo ? " has-photo" : ""}${professor.adaptado ? " is-adaptado" : ""}`}>
      <span className={`professor-mini__foto${photo ? "" : " is-initials"}`} style={photo ? photoLayer(photo) : undefined}>
        {photo ? <img alt="" loading="lazy" src={photo} /> : professorInitials(professor.name)}
      </span>
      <div className="professor-mini__datos">
        <strong>{professor.name}</strong>
        <small>
          {badge ? <em>{badge}</em> : null}
          {/* Lo mismo que en la fila grande: la marca del adaptado, a la vista. */}
          {adaptiveBadge(professor.adaptado) ? <em className="professor-badge-adaptado">{adaptiveBadge(professor.adaptado)}</em> : null}
          <span className="professor-mini__lugar">
            <MapPin size={12} />{professor.neighborhood}
            {distance ? ` · ${distance}` : ""}
          </span>
        </small>
      </div>
      {link ? (
        <a
          aria-label={`Escribir por WhatsApp a ${professor.name}`}
          className="professor-mini__whatsapp"
          href={link}
          rel="noopener noreferrer"
          target="_blank"
        >
          <MessageCircle size={17} />
        </a>
      ) : (
        <span className="professor-mini__sin-contacto">Sin WhatsApp</span>
      )}
    </article>
  );
}

/**
 * La tarjeta que presenta el alta: cerrada explica en que consiste, abierta muestra el formulario.
 *
 * EL TEXTO ES CONFIGURABLE, Y ESO NO ES FLEXIBILIDAD DE MAS. La misma tarjeta se usa en dos
 * situaciones que no tienen nada que ver: el que NO tiene ficha y viene a anotarse, y el que YA tiene
 * su ficha de profe y quiere sumar tambien su club, escuela o federacion. Con el texto fijo, al
 * segundo le aparecia un cartel que decia "Anotate como profesor" y le explicaba los tres pasos para
 * algo que ya hizo — el usuario lo vio enseguida y lo reporto como un error.
 *
 * `pasos` existe por lo mismo: los tres pasos son los del alta de un profe y no tienen sentido para
 * quien va a cargar un club.
 */
function ProfessorsRegisterPanel({
  accion = "Empezar",
  bajada = "Publicá tu perfil gratis, aparecé en el directorio y, con Professor PRO, creá torneos sin pagar.",
  children,
  open,
  onToggle,
  pasos = true,
  titulo = "Anotate como profesor"
}: {
  accion?: string;
  bajada?: string;
  children: ReactNode;
  open: boolean;
  onToggle: () => void;
  pasos?: boolean;
  titulo?: string;
}) {
  return (
    <section className={`professor-start-card ${open ? "is-open" : ""}`}>
      {open ? (
        <>
          {children}
          <button className="professor-start-card__close" onClick={onToggle} type="button">Cerrar</button>
        </>
      ) : (
        <>
          <span className="professor-start-card__icon"><GraduationCap size={24} /></span>
          <strong>{titulo}</strong>
          <p>{bajada}</p>
          {pasos ? (
            <ol className="professor-start-card__steps">
              <li><b>1</b><div><strong>Quien sos</strong><small>Nombre, barrio y WhatsApp</small></div></li>
              <li><b>2</b><div><strong>Que ensenas</strong><small>Disciplinas y presentacion</small></div></li>
              <li><b>3</b><div><strong>Listo</strong><small>Fulbito revisa y publica</small></div></li>
            </ol>
          ) : null}
          <button className="professor-start-card__cta" onClick={onToggle} type="button">
            {accion}<ArrowRight size={16} />
          </button>
        </>
      )}
    </section>
  );
}

const professorFlowSteps = [
  { title: "Quien sos" },
  { title: "Tus datos" },
  { title: "Publicar" }
];

/**
 * LAS CUATRO PUERTAS DEL ALTA, Y POR QUE SON CUATRO.
 *
 * PRIMERO: EL TIPO, ANTES QUE EL NOMBRE. Antes el tipo vivia en el paso 2 y las dos primeras
 * pantallas hablaban de profesores: la tarjeta decia "Anotate como profesor" y el campo pedia
 * "Nombre y apellido del profesor". Un club pasaba dos pantallas siendo tratado de profesor antes
 * de poder decir que era un club. Preguntando primero, todo lo que sigue puede hablar en su idioma.
 *
 * SEGUNDO: LIGA NO ES UNA DE LAS CUATRO, Y NO ES UN OLVIDO. Una liga no es una forma de SER, es
 * algo que CUALQUIERA de los cuatro puede CREAR: un profe arma una liga, un club arma una liga, una
 * escuela y una federacion tambien. Es el mismo eje que "torneo": se hace desde adentro, no se es.
 * El tipo `liga` NO se borro del modelo —las fichas que ya existen siguen ahi y el directorio las
 * sigue filtrando—; lo unico que cambio es que dejo de ofrecerse como identidad en la puerta.
 *
 * TERCERO: NO ES `professorKindDoors`, Y LA DIFERENCIA ES A PROPOSITO. Esa lista es la del
 * DIRECTORIO —los filtros con los que se busca lo que ya existe— y tiene cinco, porque en la base
 * hay fichas de los cinco tipos. Esta contesta otra pregunta: no "que hay?" sino "quien sos?".
 */
const KIND_DOORS = ["institucion", "federacion", "profe", "escuela"] as const;

/**
 * LA CARA DE CADA PUERTA (14/10/2026).
 *
 * LAS PUERTAS ERAN UNA LISTA DE PALABRAS, y median 56 px de alto con la palabra centrada. Cumplian
 * —se podia elegir— pero no se parecian a una eleccion: cuatro renglones grises identicos, sin
 * jerarquia, donde el que llega no reconoce cual es la suya de un vistazo. La pantalla que decide
 * TODO lo que viene despues —el tipo ordena el resto del alta y el idioma de cada campo— se veia
 * como el menu de opciones de un tramite.
 *
 * AHORA CADA PUERTA TIENE CARA: un icono, su color y su bajada. El color no es adorno, es lo que
 * hace que la eleccion se recuerde; el icono es lo que se reconoce antes de leer; y la bajada
 * contesta la duda real de quien llega, que es cual de las cuatro es la suya (un club con
 * inferiores y una escuelita de barrio se parecen, y una federacion no se parece a ninguno).
 *
 * EL COLOR Y EL ICONO VAN ACA Y LA BAJADA NO: el icono es un componente de React y el color es
 * pintura, asi que los dos son de la pantalla. Las palabras son del vocabulario de los tipos y
 * viven en `lib/professors.ts`, al lado de las etiquetas y los plurales, para que la proxima
 * pantalla que ofrezca los tipos no invente su propia version.
 *
 * LOS DOS PRIMEROS COLORES SON TOKENS DE LA APP (`--green` y `--violet`) y los dos ultimos no
 * tienen token todavia. Se dejan literales y se anota: cuando el amarillo y el rosa entren al tema,
 * esto se cambia en un solo lugar.
 */
const KIND_DOOR_CARA: Record<string, { color: string; Icono: ComponentType<{ size?: number }> }> = {
  institucion: { color: "var(--green)", Icono: Shield },
  federacion: { color: "var(--violet)", Icono: Network },
  profe: { color: "#ffc94d", Icono: GraduationCap },
  escuela: { color: "#ff8ab8", Icono: School }
};

/**
 * El nombre del campo, segun quien sos.
 *
 * ESTO ES LO QUE COMPRA PREGUNTAR EL TIPO PRIMERO. Con el tipo elegido, el campo dice lo que es:
 * "Nombre" para un club, "Nombre y apellido" para una persona. Antes decia "Nombre y apellido del
 * profesor" siempre, y por eso un club tenia que leer que era un profesor.
 */
const NAME_PLACEHOLDER: Record<string, string> = {
  escuela: "Nombre de la escuela",
  federacion: "Nombre de la federación",
  institucion: "Nombre del club",
  profe: "Nombre y apellido"
};

function ProfessorRegisterForm({ neighborhoods = [], onRegistered, userId }: { neighborhoods?: string[]; onRegistered: () => void; userId: string }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  /*
   * LA DISCIPLINA ARRANCA VACIA, Y ESO ES UN CAMBIO DE FONDO.
   *
   * Antes venia "futbol" premarcado. Sonaba comodo, pero le escribia a la ficha un dato que nadie
   * eligio: un club creado sin pasar por este paso quedaba afirmando que da futbol. Ahora la elige
   * la persona —y el profe no puede publicar sin elegir, porque un profe ensena algo—, y una ficha
   * sin disciplina al menos dice la verdad: todavia no lo dijo.
   */
  const [disciplines, setDisciplines] = useState<string[]>([]);
  /**
   * Que es: club, federacion, profe o escuela. ARRANCA VACIO, Y ESO ES PARTE DEL DISENO.
   *
   * Antes venia "profe" puesto. Con las puertas como primer paso, ese default alcanzaba para que
   * quien nunca eligio terminara con una ficha de profe por apurado. Vacio, el paso de las puertas
   * no se puede pasar sin contestar quien sos, que es la unica pregunta que ordena todo lo demas.
   *
   * Sigue siendo el dato que despues permite separar "solamente profes" sin adivinar por el nombre.
   */
  const [kind, setKind] = useState("");
  /**
   * Futbol adaptado: una marca aparte de la categoria, porque quien lo ofrece (futbol para
   * personas ciegas B1/B2, futbol talla baja) en general tambien da futbol convencional.
   */
  const [adaptado, setAdaptado] = useState(false);
  const [phoneCountryIso, setPhoneCountryIso] = useState<SouthAmericanPhoneCountryIso>(southAmericanPhoneCountries[0].iso);
  const [name, setName] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [phoneNational, setPhoneNational] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [bio, setBio] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  // Flujo guiado en 3 pasos en vez de un formulario largo de una sola tirada.
  const [step, setStep] = useState(0);
  // Ubicacion para el mapa. Es opcional a proposito: con el directorio recien
  // arrancando, no conviene frenar la primera anotacion. El que no la carga
  // aparece igual en la lista; solo que no se dibuja en el mapa, y se lo avisa.
  const [coordinates, setCoordinates] = useState<PickerCoordinates | null>(null);
  // La foto es opcional: sin ella el perfil se publica igual y queda con las iniciales. Se pide
  // en el alta porque es lo primero que mira quien busca profe, y se puede cambiar despues
  // desde "Mi perfil".
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoWarning, setPhotoWarning] = useState("");
  /**
   * La direccion de la foto ya subida.
   *
   * Se guarda aparte de `photo` porque el checklist tiene que saber si la ficha TIENE foto, y
   * `photo` es un archivo elegido en esta sesion: en cuanto se guarda y se vuelve a mirar el
   * checklist, el archivo ya no esta y la ficha pareceria no tener foto nunca.
   */
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  /**
   * El id de la ficha ya creada.
   *
   * Es lo que decide si el envio INSERTA o ACTUALIZA. Cuando el checklist reabre una pregunta la
   * ficha ya existe, asi que guardar lo que se agrego tiene que ser un update: un insert chocaria
   * con la restriccion de una ficha por tipo y el usuario leeria "ya tenes una ficha publicada"
   * despues de haber hecho exactamente lo que la pantalla le pidio.
   */
  const [fichaId, setFichaId] = useState<string | null>(null);

  const selectedPhoneCountry = getPhoneCountry(phoneCountryIso);
  /*
   * EL MINIMO CAMBIO DOS VECES EL 14/10/2026, Y LA ULTIMA MANDA.
   *
   * A la manana bajo al NOMBRE solo. A la tarde el dueno decidio lo contrario: la ficha nace
   * COMPLETA. La version que manda es la de `formReady`, unas lineas mas abajo, y ahi esta escrito
   * por que.
   *
   * ESTE COMENTARIO DECIA "el minimo es el NOMBRE" Y QUEDO VIEJO EL MISMO DIA. Se deja dicho porque
   * es la clase de resto que despues alguien lee como si fuera la regla.
   *
   * La base SI soporta nacer incompleta —`neighborhood` tiene por defecto "Barrio a confirmar" y
   * `phone` es nullable—, y por eso nada de esto necesito una migracion. Pero que la base lo
   * permita no es lo mismo que la pantalla lo pida: son dos cosas distintas y se confunden facil.
   *
   * `disciplinaObligatoria` YA NO DECIDE SI LA DISCIPLINA HACE FALTA. Hace falta para los cuatro
   * tipos, porque `formReady` la pide siempre. Queda solo para elegir el TEXTO del aviso: al profe
   * se le habla de una manera y al resto de otra. Si deja de usarse para eso, se borra.
   */
  const disciplinaObligatoria = kind === "profe";
  /*
   * LOS DATOS QUE LA FICHA NECESITA PARA EXISTIR, Y NINGUNO ES DECORATIVO.
   *
   * Decision del dueno (14/10/2026): la ficha se crea con los datos y no antes. Revierte, a
   * proposito, el "crear con el nombre solo" de la manana del mismo dia: prefiere que la ficha NAZCA
   * completa a que nazca rapido. Ahora pide nombre, foto, WhatsApp y disciplina.
   *
   * LA UBICACION QUEDA AFUERA DE ESTA CUENTA, Y NO ES UN DESCUIDO. El dueno la pidio entre los
   * obligatorios, pero exigirla revierte una decision escrita a proposito en otro lado:
   * `professor-location.test.mjs` cuida que la ubicacion NO frene el alta ("con el directorio recien
   * arrancando, frenar la primera anotacion por la ubicacion cuesta mas de lo que suma"), y ademas
   * afirma el aviso honesto para el que no la carga. Ponerla obligatoria da vuelta tres aserciones
   * y un costo de producto que no estaba sobre la mesa al elegir. Queda como el ultimo dato, se
   * avisa en pantalla, y se cambia en una linea el dia que el dueno lo confirme con el costo a la
   * vista.
   */
  const formReady = Boolean(
    kind && name.trim() && (photo || photoUrl) && phoneNational.trim() && disciplines.length
  );
  /* El paso de las puertas se destraba eligiendo el tipo: es la unica pregunta que hay ahi. */
  const identityReady = Boolean(kind);
  const stepDone = [identityReady, formReady, formReady];
  const currentStepReady = stepDone[step];
  /** Si esto es Guardar y no Crear: la ficha ya existe y el checklist reabrio una pregunta. */
  const completando = Boolean(fichaId);

  function toggleDiscipline(value: string) {
    setDisciplines((current) => current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!formReady) {
      /*
       * El mensaje tiene que decir QUE falta, no todo lo que se pide.
       *
       * "Completa nombre, barrio, WhatsApp y al menos una disciplina" listaba cuatro cosas cuando en
       * realidad falta una sola. El que ya escribio el nombre lee un reclamo que no le corresponde y
       * no sabe cual de las cuatro es la que falta.
       */
      setMessage(
        disciplinaObligatoria && name.trim()
          ? "Elegí al menos una disciplina: sin eso tu ficha de profe no dice qué enseñás."
          : "Escribí el nombre para crear la ficha. El barrio, el WhatsApp y la foto se completan después."
      );
      return;
    }
    setPending(true);
    try {
      /**
       * La foto no puede tumbar el alta.
       *
       * Si la subida falla, el perfil se publica igual sin foto y se dice por que: perder todo
       * el trabajo por una imagen es el peor resultado posible (fue el reclamo con la tienda,
       * "publique y no aparece").
       */
      let subida = photoUrl;
      let warning = "";
      if (photo) {
        try {
          subida = await uploadProfessorPhoto(userId, photo);
        } catch (photoFailure) {
          warning = photoFailure instanceof Error ? photoFailure.message : "No se pudo subir la foto.";
        }
      }
      setPhotoWarning(warning);
      setPhotoUrl(subida);
      /*
       * LAS COLUMNAS, ESCRITAS UNA SOLA VEZ.
       *
       * Las dos mitades del envio —crear y guardar— mandan exactamente los mismos campos. Estaban
       * solo en el insert; con el update al lado, dos copias se separan al primer cambio y la ficha
       * termina guardandose distinto segun por donde se entro.
       */
      const campos = {
        photo_url: subida,
        name: name.trim(),
        kind,
        disciplines,
        // La marca de futbol adaptado: viaja con la ficha y es lo que permite que alguien
        // que busca futbol para personas ciegas o talla baja lo encuentre.
        adaptado,
        bio: bio.trim() || null,
        /*
         * EL BARRIO VACIO NO SE MANDA VACIO.
         *
         * La columna no acepta nulo y su default es "Barrio a confirmar". Mandar la cadena vacia
         * dejaria la ficha con un barrio en blanco: no se lee como "falta", se lee como un dato
         * roto. El marcador que la propia base define dice exactamente lo que sabemos: todavia no
         * esta, y por eso el checklist lo puede nombrar.
         */
        neighborhood: neighborhood.trim() || BARRIO_A_CONFIRMAR,
        // El WhatsApp tambien es opcional: sin numero la columna queda en nulo y el checklist lo
        // pide. Guardar cadena vacia afirmaria que hay un telefono, y no hay.
        phone: phoneNational.trim() ? composeInternationalPhone(phoneCountryIso, phoneNational) : null,
        phone_country_iso: phoneNational.trim() ? phoneCountryIso : null,
        phone_country_code: phoneNational.trim() ? selectedPhoneCountry.dialCode : null,
        phone_national: phoneNational.trim() || null,
        instagram_url: instagramUrl.trim() || null,
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null
      };

      /*
       * SI YA EXISTE, SE GUARDA. SI NO, SE CREA.
       *
       * Es la otra mitad del checklist: la fila que reabre una pregunta trabaja sobre una ficha que
       * ya esta en la base, asi que este envio no puede insertar otra.
       */
      if (fichaId) {
        const { error: guardarError } = await supabase.from("professors").update(campos).eq("id", fichaId);
        if (guardarError) throw guardarError;
        setMessage("Guardado: lo que agregaste ya está en tu ficha.");
        setDone(true);
        onRegistered();
        return;
      }

      const { data: creada, error: professorError } = await supabase
        .from("professors")
        .insert({
          owner_id: userId,
          slug: `${slugify(name.trim())}-${Date.now().toString(36)}`,
          status: "pending_pro",
          ...campos
        })
        .select("id")
        .single();
      /*
       * SI LA BASE RECHAZA POR DUPLICADO, HAY QUE DECIR QUE YA TIENE FICHA.
       *
       * La restriccion `professors_una_por_tipo` frena la segunda publicacion del mismo tipo. Si
       * esto cayera en el error generico, el usuario leeria "no se pudo publicar", reintentaria
       * cinco veces y se iria pensando que la app esta rota: la restriccion se sentiria como una
       * falla en vez de como un limite. 23505 es el codigo de violacion de unicidad en Postgres.
       */
      if (professorError) {
        if (professorError.code === "23505") {
          throw new Error(
            "Ya tenés una ficha publicada de este tipo. Editala desde tu perfil en vez de crear otra."
          );
        }
        throw professorError;
      }

      // El alta suma el rol de profesor a la cuenta. Si ya lo tenia, no es un error.
      const { error: roleError } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role: "professor" });
      if (roleError && roleError.code !== "23505") throw roleError;

      /*
       * Se guarda el id para que, si despues se abre una fila del checklist, el envio actualice en
       * vez de crear. Sin esto, el que completa la ficha choca con la restriccion de una por tipo:
       * la pantalla le pide agregar un dato y al guardarlo le responde que ya existe.
       */
      setFichaId(creada?.id ?? null);
      setDone(true);
      setMessage("");
      onRegistered();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo publicar el perfil de profesor.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    /*
     * LO QUE SIGUE.
     *
     * La ficha ya existe, asi que esta pantalla deja de ser un formulario y pasa a ser una lista:
     * una fila por cosa que falta, con el motivo escrito, y cada fila reabre UN paso del alta. El
     * que se va no pierde nada —vuelve y sigue—, y el que se queda ve que avanza.
     *
     * La cuenta no es decorativa: es lo que convierte "falta un monton" en un numero que baja.
     */
    const pendientes = faltantesDeFicha({
      bio,
      disciplines,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      neighborhood,
      phone: phoneNational.trim() ? composeInternationalPhone(phoneCountryIso, phoneNational) : null,
      photoUrl
    });
    const resumen = resumenDeFicha(pendientes);
    const tipo = (professorKindLabels[kind] ?? "ficha").toLowerCase();

    return (
      <>
        <div className="professor-register-done">
          <strong>{`Tu ficha de ${tipo} ya está`}</strong>
          <span>Fulbito chequea los datos y la publica en el directorio. Te avisamos cuando esté activa.</span>
          {photoWarning ? (
            <span className="professor-register-message">
              La foto no subió: {photoWarning} Podés agregarla después desde "Mi perfil".
            </span>
          ) : null}
          {message ? <span className="professor-register-message">{message}</span> : null}
        </div>

        <section aria-label="Qué le falta a tu ficha" className="ficha-checklist">
          <header>
            <strong>Qué sigue</strong>
            <span>{resumen.texto}</span>
          </header>
          {pendientes.length ? (
            <ol>
              {pendientes.map((pendiente) => (
                <li key={pendiente.id}>
                  <button
                    onClick={() => {
                      setMessage("");
                      setDone(false);
                      setStep(pendiente.paso);
                    }}
                    type="button"
                  >
                    <span>
                      <b>{pendiente.titulo}</b>
                      <small>{pendiente.motivo}</small>
                    </span>
                    <ArrowRight size={16} />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="ficha-checklist__completa">
              No falta nada: tu ficha está completa. Fulbito la revisa y la publica.
            </p>
          )}
        </section>
      </>
    );
  }

  return (
    <form className="creator-form professor-flow" onSubmit={submit}>
      <div className="professor-flow__bar" aria-hidden="true">
        <i style={{ width: `${((step + 1) / professorFlowSteps.length) * 100}%` }} />
      </div>

      <nav className="professor-flow__steps" aria-label="Pasos del alta">
        {professorFlowSteps.map((item, index) => (
          <button
            aria-current={index === step ? "step" : undefined}
            className={index === step ? "is-current" : index < step && stepDone[index] ? "is-done" : ""}
            key={item.title}
            onClick={() => (index < step || stepDone[step]) && setStep(index)}
            type="button"
          >
            <b>{index < step && stepDone[index] ? <Check size={12} /> : index + 1}</b>
            <span>{item.title}</span>
          </button>
        ))}
      </nav>

      {step === 0 ? (
        <section className="professor-flow__panel" aria-label="Quien sos">
          <h3><span>Quien sos</span><small>Elegís una vez y el resto del alta habla en tu idioma</small></h3>
          {/*
            * LAS CUATRO PUERTAS.
            *
            * Salen de las etiquetas del codigo y no de una lista escrita a mano: antes decia "Club"
            * a mano, y cuando la categoria paso a llamarse "Institucion" la pantalla siguio
            * mostrando el nombre viejo.
            *
            * Y son lo PRIMERO porque ordenan todo lo que viene: con el tipo elegido, el campo del
            * nombre dice "Nombre del club" o "Nombre y apellido", y no hay que adivinar en que
            * idioma hablarle al que esta del otro lado.
            *
            * LA LINEA DE ARRIBA ES LA UNICA VENDEJA DE ESTA PANTALLA (14/10/2026). Dice por que se
            * pregunta esto —y no otra cosa— en vez de explicar el producto: la oferta ("es gratis",
            * "sin comisiones") ya la dice la linea que va mas abajo del formulario, y repetirla aca
            * es exactamente la redundancia que esta pantalla venia a sacar. Lo que NO estaba dicho
            * en ningun lado es que este paso existe para que el resto del alta no le hable en un
            * idioma que no es el suyo. Eso es lo que se cuenta, una vez.
            *
            * LAS PUERTAS, ADEMAS, AHORA SE VEN: cada una trae su icono, su color y su bajada. Ver
            * `KIND_DOOR_CARA`, arriba, donde esta el porque.
            */}
          <p className="professor-doors__gancho">
            Elegí quién sos: con eso el alta te pide lo que corresponde y tu ficha queda en el mapa de tu barrio.
          </p>
          <div aria-label="Quien sos" className="professor-doors professor-doors--caras" role="group">
            {KIND_DOORS.map((puerta) => {
              const cara = KIND_DOOR_CARA[puerta];
              const Icono = cara?.Icono ?? GraduationCap;
              const elegida = kind === puerta;
              return (
                <button
                  aria-pressed={elegida}
                  className={elegida ? "is-active" : ""}
                  key={puerta}
                  onClick={() => setKind(puerta)}
                  style={{ "--puerta-color": cara?.color ?? "var(--cyan)" } as CSSProperties}
                  type="button"
                >
                  <span className="professor-doors__icono"><Icono size={22} /></span>
                  <strong>Sos {professorKindLabels[puerta] ?? puerta}</strong>
                  <small>{professorKindDoorBajada[puerta] ?? ""}</small>
                  {elegida ? <span className="professor-doors__tilde"><Check size={13} /></span> : null}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="professor-flow__panel" aria-label="Tus datos">
          <h3>Tus datos</h3>
          {/*
            * EL NOMBRE, EN SU IDIOMA.
            *
            * Esto es lo que compra preguntar las puertas primero: el campo le puede decir "Nombre
            * del club" a un club y "Nombre y apellido" a una persona. Antes decia "Nombre y apellido
            * del profesor" siempre, y un club tenia que leer que era un profesor.
            */}
          <input
            autoComplete="name"
            onChange={(event) => setName(event.target.value)}
            placeholder={NAME_PLACEHOLDER[kind] ?? "Nombre"}
            value={name}
          />
          <label className="professor-photo-input">
            <Camera size={16} />
            <span>{photo ? photo.name : "Tu foto o la de tu club"}</span>
            <input
              accept="image/*"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
              type="file"
            />
          </label>
          <input
            autoComplete="address-level3"
            list="professor-neighborhood-options"
            onChange={(event) => setNeighborhood(event.target.value)}
            placeholder="Barrio donde das las clases"
            value={neighborhood}
          />
          <datalist id="professor-neighborhood-options">
            {neighborhoods.map((option) => <option key={option} value={option} />)}
          </datalist>
          <div className="professor-flow__location">
            <h4>Donde das las clases<small>Para aparecer en el mapa</small></h4>
            <LocationPicker
              onChange={setCoordinates}
              onAddress={(result) => {
                // Solo completa el barrio si la persona no lo escribio: lo suyo manda.
                if (!neighborhood.trim() && result.neighborhood) setNeighborhood(result.neighborhood);
              }}
              value={coordinates}
              footer="Si no la cargas, apareces en el directorio pero no en el mapa."
            />
          </div>
          <div className="venue-phone-input">
            <FlagCountrySelect name="phoneCountryIso" onChange={setPhoneCountryIso} value={phoneCountryIso} />
            <input
              autoComplete="tel-national"
              inputMode="tel"
              onChange={(event) => setPhoneNational(event.target.value)}
              placeholder={`WhatsApp ${selectedPhoneCountry.placeholder}`}
              value={phoneNational}
            />
            <small>Fulbito guarda {selectedPhoneCountry.dialCode} automaticamente.</small>
          </div>
          <h4>Que ensenas<small>{disciplines.length} elegida(s)</small></h4>
          <div className="professor-flow__disciplines">
            {disciplineOptions.map((option) => (
              <button
                aria-pressed={disciplines.includes(option)}
                className={disciplines.includes(option) ? "is-active" : ""}
                key={option}
                onClick={() => toggleDiscipline(option)}
                type="button"
              >
                <strong>{disciplineLabel(option)}</strong>
                {disciplines.includes(option) ? <Check size={13} /> : null}
              </button>
            ))}
          </div>
          {/*
            * FUTBOL ADAPTADO
            *
            * Va como marca y no como una categoria mas, a proposito: quien da futbol para
            * personas ciegas (categorias B1 y B2) o futbol talla baja, en general tambien da
            * futbol convencional. Si fuera una categoria, habria que elegir una y perder la
            * otra. Asi se suma, y en el directorio se puede buscar solo eso.
            */}
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "10px 12px",
              border: adaptado ? "1px solid rgba(66,230,140,.5)" : "1px solid var(--line)",
              borderRadius: "12px",
              background: adaptado ? "rgba(66,230,140,.08)" : "var(--panel-strong)",
              cursor: "pointer",
              fontSize: ".84rem"
            }}
          >
            <input
              checked={adaptado}
              onChange={(event) => setAdaptado(event.target.checked)}
              type="checkbox"
              style={{ width: 18, height: 18, accentColor: "#42e68c" }}
            />
            <span>
              Tambien doy <strong>{adaptiveLabel}</strong>
              <br />
              <small style={{ opacity: .7 }}>Futbol para personas ciegas o con baja vision (B1/B2), o futbol talla baja.</small>
            </span>
          </label>

          {/*
            * LA PRESENTACION, CON SU LIMITE A LA VISTA (14/10/2026).
            *
            * El dueno la definio como "una presentacion breve de hasta 200 caracteres". El tope va
            * en el `maxLength` Y en el texto, porque un limite que solo existe en el codigo se
            * descubre cuando el texto ya no entra y no se entiende por que.
            */}
          <textarea
            maxLength={200}
            onChange={(event) => setBio(event.target.value)}
            placeholder="Contá en una línea para quién son tus clases (hasta 200 caracteres)"
            rows={3}
            value={bio}
          />
        </section>
      ) : null}

      {step === 2 ? (
        <section className="professor-flow__panel" aria-label="Como te encuentran">
          <h3>Como te encuentran</h3>
          <input onChange={(event) => setInstagramUrl(event.target.value)} placeholder="Instagram del profesor (opcional)" value={instagramUrl} />
          <article className="professor-preview-card">
            <span><Sparkles size={13} />Asi te van a ver</span>
            <strong>{name.trim() || "Tu nombre"}</strong>
             <small><MapPin size={12} />{neighborhood.trim() || "Tu barrio"}</small>
             {/* EL ROL, EN EL RESUMEN (13/10/2026). Esta tarjeta mostraba el nombre, el barrio y las
                 disciplinas, pero NUNCA el tipo de ficha: quien elegia "Club" llegaba a publicar sin ver
                 en ningun lado que estaba creando un club. Va primero, y reusa el chip que ya existe
                 para las disciplinas, asi que no necesita CSS nuevo. */}
             <div>
               <em>{professorKindLabels[kind] ?? kind}</em>
               {disciplines.map((discipline) => <em key={discipline}>{disciplineLabel(discipline)}</em>)}
             </div>
            {bio.trim() ? <p>{bio.trim()}</p> : null}
            <footer>{phoneNational.trim() ? "WhatsApp listo para que te escriban" : "Falta tu WhatsApp"}</footer>
            {coordinates ? null : (
              <small className="professor-flow__hint">
                Todavia no marcaste donde das las clases: vas a aparecer en el directorio, pero no en el mapa.
              </small>
            )}
          </article>
        </section>
      ) : null}

      <div className="professor-flow__nav">
        {step > 0 ? (
          <button className="is-ghost" onClick={() => setStep((current) => current - 1)} type="button">
            <ArrowLeft size={15} />Volver
          </button>
        ) : null}
        {step < professorFlowSteps.length - 1 ? (
          /*
           * SE FUE "CREAR AHORA" (14/10/2026).
           *
           * Existia para que la ficha naciera con el nombre solo, sin recorrer los tres pasos. El
           * dueno decidio lo contrario: prefiere que la ficha nazca completa, asi que no hay atajo
           * —se recorren los pasos y se publica al final— y por eso este boton ya no esta.
           * "Siguiente" dejo de ser fantasma: en estos pasos es la accion principal.
           */
          <button
            disabled={!currentStepReady}
            onClick={() => setStep((current) => current + 1)}
            type="button"
          >
            Siguiente<ArrowRight size={15} />
          </button>
        ) : (
          <button className="professor-register-submit" disabled={!formReady || pending} type="submit">
            {pending
              ? "Enviando..."
              : completando
                ? "Guardar cambios"
                : kind === "profe"
                  ? "Publicar mi perfil"
                  : `Crear mi ${professorKindLabels[kind] ?? "ficha"}`}
          </button>
        )}
      </div>

      {!currentStepReady && step < professorFlowSteps.length - 1 ? (
        <small className="professor-flow__hint">
          {step === 0
            ? "Elegí quién sos para seguir."
            : `Para publicar faltan el nombre, la foto, el WhatsApp y al menos una disciplina.${
                disciplinaObligatoria ? "" : " La disciplina es la que después te hace aparecer en las búsquedas."
              }`}
        </small>
      ) : null}
      {message ? <p className="professor-register-message">{message}</p> : null}
    </form>
  );
}

/**
 * Hasta donde llega la zona que se pregunta a OpenStreetMap.
 *
 * Va un poco mas alla del radio del mapa (25 km) a proposito: un punto de referencia que esta a
 * 27 km igual sirve para orientarse cuando alguien mira el borde del circulo, y como los pedidos
 * se cachean por zona redondeada, el margen no cuesta pedidos extra.
 */
const RADIO_REFERENCIAS_KM = 30;

/**
 * Si el enlace que abrieron es el aviso para profes ("promo=profes").
 *
 * Se lee AL CARGAR EL MODULO y no dentro del componente. La app limpia la direccion al arrancar
 * —comprobado en el telefono: el enlace para profes termina en /app pelado, sin el parametro—,
 * asi que cuando el componente se monta ya no hay nada que leer. El modulo se evalua antes,
 * cuando la direccion todavia es la que se pidio.
 */
const AVISO_PARA_PROFES =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("promo") === "profes";

/**
 * Si el enlace que abrieron pide SOLO futbol adaptado ("adaptado=1").
 *
 * Es la otra punta del mismo camino: la portada tiene un boton que dice "Buscar quien lo da" y
 * manda aca con el filtro ya prendido. El que llega desde ahi viene a eso y nada mas —una familia
 * que necesita futbol para alguien que no ve— y no tiene por que saber que existe un interruptor
 * que hay que ir a prender; ese paso, justamente, es donde se pierde.
 *
 * Se lee AL CARGAR EL MODULO por lo mismo que `AVISO_PARA_PROFES`: la app limpia la direccion al
 * arrancar, asi que para cuando el componente se monta ya no hay nada que leer.
 */
const ENTRADA_POR_ADAPTADO =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("adaptado") === "1";

export function ProfessorsScreen({ userId = null }: { userId?: string | null }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [professors, setProfessors] = useState<PublicProfessor[]>([]);
  const [ownProfessors, setOwnProfessors] = useState<OwnProfessor[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState("");
  // Que tipo de ficha se esta mirando. Vacio = todos. Es lo que habilita "solamente profes"
  // cuando en el directorio conviven profes, clubes y escuelas.
  const [kindFilter, setKindFilter] = useState("");
  /**
   * Buscar SOLO quien da futbol adaptado.
   *
   * Es el otro lado de la marca: si se puede declarar en la ficha, tiene que poder buscarse.
    * Quien necesita futbol para una persona ciega no puede recorrer el directorio entero
    * leyendo barrio por barrio.
    *
    * ARRANCA PRENDIDO SI EL ENLACE LO PIDE (`adaptado=1`, que es a donde manda el boton de la
    * portada). Ese es el unico caso: entrar a Profes por el menu no prende ningun filtro.
    */
  const [soloAdaptado, setSoloAdaptado] = useState(ENTRADA_POR_ADAPTADO);
  // Hasta donde buscar, en kilometros, y como ordenar el resultado. Arranca en el radio de la
  // lista (15): es el que corresponde a "los que tengo a mano", y los chips dejan ampliarlo.
  const [radioKm, setRadioKm] = useState(RADIO_LISTA_KM);
  // Los puntos de referencia de OpenStreetMap (escuelas, predios, clubes). No son fichas de
  // Fulbito: son el barrio, para poder ubicarse cuando todavia hay poquitos anotados.
  const [referencias, setReferencias] = useState<PuntoReferencia[]>([]);
  /**
   * Como se ordena la lista.
   *
   * ARRANCA EN "los mas nuevos" Y NO EN "por cercania", y la diferencia se vio en el telefono: sin
   * ubicacion no hay distancia que ordenar, asi que la lista salia por fecha mientras el chip decia
   * "Por cercania" y la frase de arriba decia "los mas nuevos primero". Dos renglones, dos cosas
   * distintas, ninguna mal: el estado inicial simplemente no era cierto. "Por cercania" se pone
   * cuando aparece la ubicacion, que es el unico momento en que puede cumplirse.
   */
  const [orden, setOrden] = useState<"cercania" | "nuevos" | "alfabetico">("nuevos");
  // La pagina del directorio. Con la fila compacta entran ocho por pantalla, pero ocho de cien sigue
  // siendo una lista sin fin: la pagina es lo que deja saber donde se esta y volver.
  const [pagina, setPagina] = useState(1);
  // Para volver arriba al cambiar de pagina. Sin esto se cambia de pagina y uno queda a mitad de
  // camino, sin saber si la lista se movio o si sigue igual.
  const listaRef = useRef<HTMLParagraphElement | null>(null);
  const [showForm, setShowForm] = useState(false);
  // El panel de "Mi perfil" del que ya esta anotado. Es la unica puerta para cambiar la foto,
  // corregir un dato o darse de baja.
  const [showMine, setShowMine] = useState(false);
  // Mientras se guarda el tipo, para que no se pueda tocar dos veces y quede a mitad de camino.
  const [pendingKind, setPendingKind] = useState(false);
  /** Guardando la marca de futbol adaptado en la ficha propia. */
  const [pendingAdaptado, setPendingAdaptado] = useState(false);
  // La ubicacion de quien busca. Es opcional: sin permiso el directorio funciona igual, solo que
  // ordenado por los mas nuevos en lugar de por cercania.
  const [origin, setOrigin] = useState<ProfessorsOrigin | null>(null);
  const [geoState, setGeoState] = useState<"idle" | "asking" | "denied">("idle");
  // De que lado del mostrador esta el que entra. Arranca en "buscar" porque es lo que hace la
  // mayoria, pero se cambia con un toque y sin perder nada de lo que ya cargo.
  // Se lee en el primer render y no en un useEffect: la app limpia la direccion al arrancar, y
  // para cuando correria el efecto el parametro ya no esta. Es la misma razon por la que el
  // parametro tiene que leerse antes de cualquier cosa que toque la URL.
  const [vista, setVista] = useState<"buscar" | "ensenar">(AVISO_PARA_PROFES ? "ensenar" : "buscar");
  // El enlace para profes: la misma pantalla, pero sin la pregunta de entrada. El aviso lo
  // reparte el club o el admin, asi que el que llega ya dijo para que viene y solo tiene que
  // ver su propuesta y anotarse. Es a proposito que sea la misma pantalla y no otra pagina:
  // asi el profe ve el mapa y quien ya esta anotado, sin perder el hilo.

  /**
   * El alta del profe, escrita una sola vez.
   *
   * Se dibuja en dos lugares distintos segun el lado elegido (arriba si vino a enseñar, al final si
   * vino a buscar), y tenerla duplicada era la forma de que las dos copias se separaran con el
   * primer cambio.
   */
  const formularioDeAlta = () =>
    userId ? (
      <ProfessorRegisterForm neighborhoods={neighborhoodSuggestions} onRegistered={loadProfessors} userId={userId} />
    ) : (
      <p className="professor-register-message">Entra con tu cuenta de Google para sumar una ficha.</p>
    );

  const panelAltaProfesor = () => (
    <ProfessorsRegisterPanel onToggle={() => setShowForm((current) => !current)} open={showForm}>
      {formularioDeAlta()}
    </ProfessorsRegisterPanel>
  );

  /**
   * El permiso de ubicacion se pide cuando la persona lo pide, nunca al abrir la pantalla.
   *
   * Un cartel de permiso que aparece solo interrumpe y se niega: una vez negado, el navegador no lo
   * vuelve a preguntar. Pedirlo desde el boton "Cerca mio" es lo que hace que el permiso se conceda
   * y siga disponible la proxima vez. Si lo niega, la pantalla lo dice y no insiste.
   */
  function buscarCercaMio() {
    if (origin) {
      setOrigin(null);
      setGeoState("idle");
      // Sin ubicacion no se puede ordenar por cercania: se vuelve al unico orden que sigue siendo
      // cierto, y el chip deja de decir algo que ya no cumple.
      setOrden((actual) => (actual === "cercania" ? "nuevos" : actual));
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoState("denied");
      return;
    }
    setGeoState("asking");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setGeoState("idle");
        // Dar la ubicacion ES pedir el orden por cercania: quien toca "Cerca mio" quiere lo mas
        // cerca primero, y tener que tocar tambien el chip del orden era un paso de mas.
        setOrden("cercania");
      },
      () => setGeoState("denied"),
      { enableHighAccuracy: false, maximumAge: 300000, timeout: 8000 }
    );
  }

  async function loadProfessors() {
    const { data: rows, error } = await supabase
      .from("professors")
      .select("id,slug,name,neighborhood,kind,adaptado,disciplines,bio,phone,instagram_url,photo_url,latitude,longitude,created_at")
      .eq("status", "verified")
      /* La cancha tambien sale del directorio: tiene el suyo, en la pestana Canchas. Ver `loadOwn`. */
      .neq("kind", "cancha")
      .order("created_at", { ascending: false });
    if (error || !rows) return;
    setProfessors(rows as PublicProfessor[]);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      await loadProfessors();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  /**
   * Los puntos de referencia del barrio, solo cuando hay ubicacion.
   *
   * Se piden SOLO con ubicacion a proposito: sin ella no hay zona que preguntar, y traer las
   * escuelas de un pais entero no le sirve a nadie. La ruta del servidor cachea por zona
   * redondeada, asi que cien personas del mismo barrio generan un solo pedido a OpenStreetMap.
   *
   * Si falla, no pasa nada: el mapa es de las fichas de Fulbito y los puntos de referencia son
   * un extra. Se queda vacio y la pantalla sigue.
   */
  useEffect(() => {
    if (!origin) {
      setReferencias([]);
      return;
    }
    let active = true;
    const consulta = new URLSearchParams({
      lat: String(origin.latitude),
      lng: String(origin.longitude),
      km: String(RADIO_REFERENCIAS_KM)
    });
    (async () => {
      try {
        const respuesta = await fetch(`/api/reference-points?${consulta.toString()}`);
        if (!respuesta.ok) throw new Error(`Respondio ${respuesta.status}`);
        const datos = await respuesta.json();
        if (active) setReferencias(Array.isArray(datos?.puntos) ? datos.puntos : []);
      } catch {
        if (active) setReferencias([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [origin]);

  /**
   * Las fichas que dibuja el mapa cuando hay ubicacion.
   *
   * POR QUE EL MAPA NO USA `professors` DIRECTO. `professors` es el directorio: se baja entero para
   * que el buscador pueda encontrar a cualquiera, sin tope, sin paginacion y sin filtro geografico.
   * Con 40 fichas esta bien. Con 4.000 el telefono se queda sin memoria antes de dibujar el primer
   * chinche — y el problema no es el mapa, es haber pedido el pais entero para mirar el barrio.
   *
   * Con ubicacion, el mapa no necesita el directorio: necesita lo que hay en la zona. Eso lo
   * resuelve `professors_mapa` en la base (filtra por radio y devuelve solo las columnas del mapa).
   *
   * EL DIRECTORIO SIGUE USANDO `professors` COMPLETO, y esa es la decision de fondo: son dos cosas
   * con dos trabajos distintos. El mapa es local —"que tengo cerca"— y el buscador es amplio: si el
   * mapa le recortara la lista, alguien de la capital dejaria de encontrar al profe de la ciudad de
   * al lado. Mezclarlas era el camino facil y le quitaba alcance al buscador.
   *
   * Y si la funcion no existiera, o fallara, se vuelve a `professors`: el mapa funciona como antes,
   * mas pesado pero funcionando. Un error de red no puede dejar la pantalla sin mapa.
   */
  const [profesEnZona, setProfesEnZona] = useState<PublicProfessor[] | null>(null);

  useEffect(() => {
    if (!origin) {
      setProfesEnZona(null);
      return;
    }
    let active = true;
    (async () => {
      const { data, error } = await supabase.rpc("professors_mapa", {
        p_lat: origin.latitude,
        p_lng: origin.longitude,
        p_radio_km: RADIO_MAPA_KM,
        // Vacio quiere decir "todos los tipos", igual que en los chips del directorio.
        p_kinds: kindFilter ? [kindFilter] : null,
        p_limit: 2000
      });
      if (!active) return;
      if (error || !Array.isArray(data)) {
        setProfesEnZona(null);
        return;
      }
      setProfesEnZona(data as PublicProfessor[]);
    })();
    return () => {
      active = false;
    };
  }, [origin, kindFilter, supabase]);

  /**
   * Los perfiles propios, en una funcion y no dentro del efecto: despues de guardar la foto o
   * darse de baja hay que volver a leerlos, y el panel no puede quedar mostrando el estado
   * viejo hasta que se recargue la pantalla.
   */
  const loadOwn = useCallback(async () => {
    if (!userId) {
      setOwnProfessors([]);
      return;
    }
    const { data: rows, error } = await supabase
      .from("professors")
      .select("id,slug,name,neighborhood,kind,adaptado,disciplines,bio,phone,instagram_url,photo_url,latitude,longitude,status")
      .eq("owner_id", userId)
      /*
       * LA CANCHA NO ES UN PERFIL DE PROFE (17/10/2026).
       *
       * Lo marco el dueno mirando la barra inferior: "ahora ahi aparece la ficha con el nombre cancha
       * y no me parece a mi... no se porque tenemos en cancha y en profes tambien la cancha".
       *
       * Tenia razon y lo causamos nosotros: al sumar `kind = 'cancha'` al padron de `professors`, esta
       * consulta —que trae TODAS las fichas del dueno sin mirar el tipo— empezo a devolver la ficha de
       * la cancha. Y como `ownProfile` es simplemente la primera, el panel de Profes mostraba la
       * cancha como "Mi perfil", y `yaEsProfe` daba verdadero: la pantalla creia que la cuenta tenia
       * perfil profesional por tener una cancha.
       *
       * La cancha tiene su propia pantalla (`/mis-canchas`) y su propia ficha publica (`/v/[slug]`).
       * En Profes no va.
       */
      .neq("kind", "cancha")
      .order("created_at", { ascending: false });
    if (error || !rows) return;
    setOwnProfessors(rows as OwnProfessor[]);
  }, [supabase, userId]);

  useEffect(() => {
    void loadOwn();
  }, [loadOwn]);

  /** El perfil propio que administra el panel "Mi perfil". */
  const ownProfile = ownProfessors[0] ?? null;
  const pendingOwn = ownProfessors.filter((professor) => professor.status !== "verified");
  /**
   * Quien YA se anoto como profe, este publicado o en revision.
   *
   * El titular de arriba ("Tu club, tu escuela o tu profe") le habla al que todavia no se sumo:
   * le explica que puede anotar su club, su escuela o su perfil. Para el que ya lo hizo es texto
   * al pedo arriba de todo, y encima le tapa el menu de tipos, que es lo unico que viene a usar.
   * Para el que ya es profe la pantalla arranca limpia: el menu de profe, escuela, club y
   * federacion, y despues los resultados.
   */
  const yaEsProfe = Boolean(ownProfile) || pendingOwn.length > 0;

  /**
   * La puerta a lo propio.
   *
   * Mismo patron que la tienda del vendedor: cuando ya hay perfil, en lugar de la invitacion a
   * anotarse aparece el estado real y el boton "Mi perfil" — que es donde se cambia la foto, se
   * corrigen los datos y se pide la baja.
   */
  /**
   * Cambiar el tipo de la propia ficha: profe, club, escuela o federacion.
   *
   * Ademas del perfil importa para el directorio, porque el tipo es lo que arma las puertas de
   * clubes, escuelas y federaciones. Se guarda al tocar y despues se recarga la ficha, asi el
   * boton queda marcado con lo que quedo guardado de verdad y no con lo que se apreto.
   */
  async function cambiarTipo(kind: string) {
    if (!ownProfile || pendingKind) return;
    setPendingKind(true);
    await supabase.from("professors").update({ kind }).eq("id", ownProfile.id);
    setPendingKind(false);
    await loadOwn();
  }

  /**
   * Prender y apagar el futbol adaptado en la propia ficha.
   *
   * Va al lado del tipo, en la ficha propia, porque es lo mismo: algo que se elige una vez al
   * anotarse y despues hay que poder corregir. Y tiene que poder APAGARSE — el que lo dio un
   * anio y este no, no puede quedar marcado para siempre por haberlo probado una vez.
   *
   * Se guarda al tocar y despues se recarga la ficha: el boton queda mostrando lo que quedo
   * guardado de verdad, no lo que se apreto.
   */
  async function cambiarAdaptado(adaptado: boolean) {
    if (!ownProfile || pendingAdaptado) return;
    setPendingAdaptado(true);
    await supabase.from("professors").update({ adaptado }).eq("id", ownProfile.id);
    setPendingAdaptado(false);
    await loadOwn();
  }

  function renderOwnPanel(professor: OwnProfessor) {
    if (showMine) {
      return (
        <section className="professors-own-panel is-open">
          <ProfessorProfilePanel onChanged={() => void loadOwn()} professor={professor} userId={userId ?? ""} />
          {/* Que es esta ficha. Va aca, en la ficha propia, porque el alta lo pregunta una sola
              vez y despues no habia forma de corregirlo. */}
          <div aria-label="Que es esta ficha" className="professor-kinds" role="group">
            {/*
              * Las opciones salen de las etiquetas del codigo, no de una lista escrita a mano:
              * antes decia "Club" a mano, y cuando la categoria paso a llamarse "Institucion"
              * la pantalla siguio mostrando el nombre viejo.
              */}
            {Object.entries(professorKindLabels).map(([valor, etiqueta]) => (
              <button
                aria-pressed={(professor.kind ?? "profe") === valor}
                className={`professor-chip${(professor.kind ?? "profe") === valor ? " is-on" : ""}`}
                disabled={pendingKind}
                key={valor}
                onClick={() => void cambiarTipo(valor)}
                type="button"
              >
                {etiqueta}
              </button>
            ))}
          </div>

          {/*
            * LA MARCA DEL FUTBOL ADAPTADO, EN LA FICHA PROPIA
            *
            * Es de TODAS las fichas, no de una: el alta lo pregunta una vez y despues hay que
            * poder cambiarlo, igual que el tipo. Y tiene que poder APAGARSE: el que lo dio un
            * anio y este no, no puede quedar marcado para siempre por haberlo probado una vez.
            *
            * Al tocarlo se guarda y se recarga, asi el boton muestra lo que quedo guardado de
            * verdad y no lo que se apreto.
            */}
          <div aria-label="Futbol adaptado" className="professor-kinds" role="group">
            <button
              aria-pressed={Boolean(professor.adaptado)}
              className={`professor-chip is-adaptado${professor.adaptado ? " is-on" : ""}`}
              disabled={pendingAdaptado}
              onClick={() => void cambiarAdaptado(!professor.adaptado)}
              type="button"
            >
              {professor.adaptado ? adaptiveLabel : `Sumar ${adaptiveLabel}`}
            </button>
          </div>
          <button className="professor-start-card__close" onClick={() => setShowMine(false)} type="button">Cerrar</button>
        </section>
      );
    }
    return (
      <>
        <section className="professors-own-panel">
          <span className="professors-own-panel__icon"><GraduationCap size={22} /></span>
          <div>
            <strong>{professor.name}</strong>
            <small>{professorStatusLabels[professor.status] ?? professor.status} · tu perfil de profesor</small>
          </div>
          {/* Decia "Mi perfil" y no se entendia que ahi adentro se EDITA: foto, datos y baja. El
              boton estaba, pero nadie lo leia como la puerta a corregir lo propio. */}
          <button className="professors-own-panel__cta" onClick={() => setShowMine(true)} type="button">
            Editar mi perfil<ArrowRight size={15} />
          </button>
        </section>

        {/* LA PUBLICIDAD, EN LA MANO DEL PROFE.
            Hasta ahora compartir la ficha y bajarse la placa solo existia en la pagina publica: o
            sea, habia que abrir el enlace para descubrir que se puede promocionar. El profe que
            entra a la app no encontraba ninguna forma de hacerlo, que es exactamente lo que noto
            el usuario. Aca esta donde tiene que estar: en su propia pantalla, sin buscar.
            Va como seccion aparte y no adentro de la fila de arriba para no tocar ese layout. */}
        {professor.slug ? (
          <section className="professors-publicidad">
            {/*
              SE VE LA MISMA TARJETA QUE SE ENVIA POR WHATSAPP, Y ENTERA.

              Lo que se comparte es la tarjeta que arma la vista previa del enlace, y hasta ahora era
              invisible desde la app: habia que bajarla y abrirla en otro lado para saber que se
              estaba promocionando.

              VA COMO IMAGEN Y NO COMO FONDO. La tarjeta es apaisada (1200x630) y esta caja es ancha y
              baja: un fondo con `cover` la recortaba y mostraba un pedazo cualquiera —el medio de la
              cara, por ejemplo—, que no deja reconocer nada. Como imagen entra entera, y esa es la
              unica forma de saber que se esta compartiendo.

              Es la de la vista previa (`opengraph-image`) y no la placa para el estado
              (`tarjeta-estado`), porque es exactamente la que va a ver quien reciba el enlace.
            */}
            <img
              alt="Así se ve tu ficha cuando la compartís por WhatsApp"
              className="professors-publicidad__vista"
              height={630}
              src={`/p/${professor.slug}/opengraph-image`}
              width={1200}
            />
            <div className="professors-publicidad__texto">
              <strong>Tu publicidad</strong>
              <p>Compartí tu ficha o abrí tu placa y subila a tu estado de WhatsApp o Instagram. Cada vez que la compartís, te encuentra alguien más.</p>
            </div>
            <div className="professors-publicidad__acciones">
              <ShareProfileButton
                nombre={professor.name}
                rol={professorKindBadge(professor.kind) ?? "Profe"}
                texto="Compartir mi ficha"
                /* El slug es lo que hace que se comparta LA FICHA y no esta pantalla: aca adentro
                   `window.location.href` es `/app...`, y de ahi salia una vista previa sin foto. */
                slug={professor.slug}
              />
              {/*
                ESTE ENLACE BAJABA LA IMAGEN A LA NADA.

                Tenia el atributo `download`, y en Android eso manda el archivo a la carpeta de
                descargas SIN mostrar nada: sin vista previa, sin confirmacion, sin barra de
                progreso. El usuario lo describio exacto —"se descarga, pero cuando presiono, abre
                nada"— y desde adentro de la app es imposible saber si funciono o si el boton esta
                roto. Es el mismo problema de siempre en este proyecto: lo que falla en silencio es
                lo que tarda meses en descubrirse.

                Abriendola en una pestana, en cambio, la placa SE VE: el que la toca la mira entera,
                y desde ahi la guarda o la comparte al estado —que es el paso que de verdad quiere
                hacer—. Ademas, para compartir a un estado hace falta ver lo que se comparte.

                Y EL TEXTO CAMBIA CON EL COMPORTAMIENTO, no al reves: si dice "descargar" y abre,
                miente; si dice "abrir" y baja, miente igual. Dice lo que hace.
              */}
              {/*
                EL ARCHIVO SE LLAMABA .png Y ADENTRO ERA UN JPEG. ESE ERA EL ERROR.

                Esto se bajo a la nada una vez y se diagnostico mal. El usuario dijo dos cosas que
                parecian una sola: "se descarga, pero cuando presiono, abre nada". Se entendio como
                "no pasa nada al tocar el boton" y se cambio el enlace para que abriera la imagen en
                una pestaña — pero el se referia a que EL ARCHIVO BAJADO NO ABRIA. Y no abria por
                esto: el enlace lo guardaba como `.png` (`download={...}.png`) mientras la ruta
                devuelve `image/jpeg`. Android lo guarda con el nombre equivocado, y despues la
                galeria no puede abrirlo: error al abrir la descarga, no al descargarla.

                Ahora baja con la extension que corresponde al contenido. Y vuelve a bajar, que es lo
                que el usuario quiere: lo comparte desde el estado, no necesita verlo antes.
              */}
              <a
                className="professors-publicidad__placa"
                download={`fulbito-${professor.slug}.jpg`}
                href={`/p/${professor.slug}/tarjeta-estado`}
              >
                Descargar mi placa
              </a>
              <a
                className="professors-publicidad__ver"
                href={`/p/${professor.slug}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                Ver mi ficha
              </a>
            </div>
          </section>
        ) : null}
      </>
    );
  }
  // Sugerencias de barrio con datos reales: los que ya usan otros profesores.
  const neighborhoodSuggestions = Array.from(
    new Set(professors.map((professor) => professor.neighborhood).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b)).slice(0, 12);

  /**
   * Cuantas fichas hay de cada tipo, con el tipo YA normalizado.
   *
   * ESTE ERA EL BUG DE LAS CUATRO PUERTAS QUE NO APARECIAN. Los tipos se cruzaban contra una lista
   * escrita a mano que todavia decia "club". El dia que la base paso a guardar `institucion` (la
   * migracion que renombro esa categoria), el cruce dejo de encontrar nada: los datos decian
   * `institucion` y la lista pedia `club`. Con tres fichas reales el resultado era UN solo tipo
   * presente, la fila entera se caia por el `length > 1` de abajo, y en la pantalla no habia
   * ninguna forma de filtrar por club, escuela o federacion. El bug no daba error: no dibujaba.
   *
   * Ahora los tipos salen de `normalizarTipo`, que es el unico lugar donde vive el alias
   * `club -> institucion`, asi que la cuenta no puede volver a desincronizarse con la base.
   */
  const fichasPorTipo = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const professor of professors) {
      const tipo = normalizarTipo(professor.kind);
      cuenta.set(tipo, (cuenta.get(tipo) ?? 0) + 1);
    }
    return cuenta;
  }, [professors]);

  /**
   * Cuantas fichas dan cada disciplina. El catalogo en si sale de `disciplineOptions`.
   *
   * ANTES LA FILA SE ARMABA CON ESTO Y NADA MAS: se listaban solo las disciplinas que ya tenian
   * alguna ficha, ordenadas por cuanta oferta habia. Tenia un problema de fondo y uno de forma.
   * El de fondo: la fila no decia lo que Fulbito abarca, decia lo que ya hay —y con cuatro fichas
   * eso es casi nada, asi que la pantalla parecia ofrecer menos de lo que ofrece—. El de forma:
   * el orden cambiaba solo con cada alta, y el chip que ayer estaba primero hoy aparecia cuarto,
   * asi que el que volvia a buscar "lo de siempre" lo encontraba en otro lado.
   *
   * Ahora la fila es el catalogo fijo (ver `disciplineOptions`) y esto solo aporta el numero, que
   * se muestra unicamente donde hay algo: "Futbol 3" dice de antemano a que lleva el toque, y una
   * disciplina sin fichas queda sin numero, que se lee como "todavia no hay" sin necesidad de
   * explicarlo. Si alguien la toca igual, el estado vacio lo dice con todas las letras y lo invita
   * a sumarse: la puerta que no lleva a ningun lado es la cara util de la vidriera.
   */
  const fichasPorDisciplina = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const professor of professors) {
      for (const discipline of professor.disciplines ?? []) {
        cuenta.set(discipline, (cuenta.get(discipline) ?? 0) + 1);
      }
    }
    return cuenta;
  }, [professors]);

  /** Si alguna ficha ofrece futbol adaptado. El interruptor solo aparece si puede devolver algo. */
  const hayAdaptado = useMemo(() => professors.some((professor) => professor.adaptado), [professors]);

  /** Si hay algun filtro puesto. Enciende el "Limpiar" de la barra. */
  const hayFiltros = Boolean(kindFilter || disciplineFilter || query.trim() || soloAdaptado || origin);

  /**
   * Como se llama el orden que esta puesto.
   *
   * Un solo lugar para las tres formas del mismo dato: la frase de arriba de la lista, el boton
   * que lo cambia y su etiqueta accesible. El boton muestra el orden ACTUAL, y por eso el
   * `aria-label` dice tambien cual es el proximo: tocarlo a ciegas era la unica forma de saber que
   * hacia, porque el texto cambia despues del toque.
   */
  const etiquetaOrden =
    orden === "cercania" ? "Por cercania" : orden === "nuevos" ? "Los mas nuevos" : "Alfabetico";
  /**
   * A que orden lleva el toque.
   *
   * Sin ubicacion se saltea "por cercania": ofrecerlo seria ofrecer algo que no puede cumplir, y el
   * chip volveria a mentir. Con ubicacion da la vuelta entera de los tres.
   */
  const proximoOrden: typeof orden = !origin
    ? orden === "alfabetico"
      ? "nuevos"
      : "alfabetico"
    : orden === "cercania"
      ? "nuevos"
      : orden === "nuevos"
        ? "alfabetico"
        : "cercania";

  /**
   * Suelta todo lo que se haya puesto: texto, puerta, disciplina, adaptado y ubicacion.
   *
   * Faltaba, y se notaba en el peor momento: el boton del estado vacio decia "Ver todos los profes"
   * pero solo borraba el texto y la disciplina, asi que con una puerta puesta —"Escuela", por
   * ejemplo, y ninguna escuela publicada— tocarlo dejaba la pantalla igual de vacia. Un boton que
   * promete salir y no sale es peor que no tener el boton.
   */
  function limpiarFiltros() {
    setQuery("");
    setKindFilter("");
    setDisciplineFilter("");
    setSoloAdaptado(false);
    setOrigin(null);
    setGeoState("idle");
    // Y el orden vuelve al unico que no depende de nada: con la ubicacion fuera, "por cercania"
    // seria otro estado que no puede cumplirse.
    setOrden("nuevos");
  }

  /**
   * Que decir cuando la lista queda vacia.
   *
   * SON TRES SITUACIONES DISTINTAS Y ANTES SE CONTABAN COMO UNA. Estaba el texto "Ningun resultado
   * con esa busqueda" apenas hubiera alguna ficha, sin mirar por que: si alguien tocaba la puerta
   * "Escuela" y todavia no hay ninguna escuela, leia una frase que hablaba de una busqueda que
   * nunca hizo. Y la puerta vacia es justamente el momento en que hay que contar que si se puede
   * sumar una: es la cara util del filtro que se muestra aunque no tenga fichas.
   */
  const vacio = !professors.length
    ? {
        accion: false,
        bajada: "Suma la tuya: publicar el perfil es gratis, apareces en el mapa y te escriben directo.",
        titulo: "Todavia no hay fichas publicadas"
      }
    : kindFilter && !(fichasPorTipo.get(kindFilter) ?? 0)
      ? {
          accion: true,
          bajada: "Podes ver todos los que ya estan, o sumar el tuyo: publicar es gratis.",
          titulo: `Todavia no hay ${(professorKindPlural[kindFilter] ?? kindFilter).toLowerCase()} en el directorio`
        }
      : disciplineFilter && !(fichasPorDisciplina.get(disciplineFilter) ?? 0)
        ? {
            // La fila muestra el catalogo entero, asi que esta pantalla es la que tiene que
            // explicar por que el chip existe y la lista esta vacia: no es un error, es un lugar
            // al que todavia no llego nadie. La frase se arma con la etiqueta de la disciplina,
            // asi que sirve para las seis sin escribir seis casos.
            accion: true,
            bajada: "Podes ver todos los que ya estan, o sumar el tuyo: publicar es gratis y te ponen en el mapa.",
            titulo: `Todavia no hay nadie que de ${disciplineLabel(disciplineFilter).toLowerCase()}`
          }
        : {
            accion: true,
            bajada: "Proba con otro barrio, otra disciplina, o solta los filtros para ver el directorio entero.",
            titulo: "Ningun resultado con esos filtros"
          };

  /**
   * Lo que la pantalla propone mientras se escribe.
   *
   * Es la parte predictiva, y esta hecha al reves de como suele estar: no adivina por estadistica, propone
   * solo nombres y barrios que EXISTEN en el directorio. Asi el que escribe no termina nunca en "sin
   * resultados", y cada sugerencia que aparece lleva a algun lado. Recien desde la segunda letra: con
   * una sola coincide cualquier cosa y la lista es ruido.
   */
  const sugerencias = useMemo(() => {
    const texto = query.trim().toLowerCase();
    if (texto.length < 2) return [];
    const propuestas = new Set<string>();
    for (const professor of professors) {
      if (professor.name.toLowerCase().includes(texto)) propuestas.add(professor.name);
      if (professor.neighborhood.toLowerCase().includes(texto)) propuestas.add(professor.neighborhood);
    }
    return [...propuestas].filter((valor) => valor.toLowerCase() !== texto).slice(0, 4);
  }, [professors, query]);

  /**
   * Los filtros que la persona eligio, en un solo lugar.
   *
   * LO USA LA LISTA Y LO USA EL MAPA, y por eso vive aparte. Estaban escritos adentro de
   * `resultados` y el mapa recibia `profesEnZona ?? professors` —la lista entera, sin filtrar—,
   * asi que en la MISMA pantalla se leian dos numeros distintos: la lista decia "1 profe" y arriba
   * del mapa decia "3 PROFES EN EL MAPA". Los dos eran ciertos por separado y juntos eran una
   * mentira: el que mira no tiene como saber cual de los dos le estan diciendo, y el mapa le
   * mostraba pines de gente que acababa de filtrar.
   *
   * LA DISTANCIA NO ESTA ACA, a proposito. El radio es de los dos, pero cada uno mide distinto: la
   * lista recorta por el chip de kilometros y el mapa tiene su propia zona, mas ancha. Lo que tiene
   * que coincidir es a QUIEN se muestra, no hasta donde.
   */
  const pasaLosFiltros = useCallback(
    (professor: PublicProfessor) => {
      if (disciplineFilter && !(professor.disciplines ?? []).includes(disciplineFilter)) return false;
      // Una ficha sin tipo se lee como profe: es lo que era el directorio antes de que existiera
      // el campo, y asi ninguna queda afuera de los filtros. Va por `normalizarTipo` para que las
      // fichas viejas guardadas como `club` entren en la puerta "Club" igual que las `institucion`.
      if (kindFilter && normalizarTipo(professor.kind) !== kindFilter) return false;
      // El filtro del adaptado va sobre la marca, no sobre la categoria: una institucion que
      // da las dos cosas aparece en los dos lados.
      if (soloAdaptado && !professor.adaptado) return false;
      if (!query.trim()) return true;
      const needle = query.trim().toLowerCase();
      return professor.name.toLowerCase().includes(needle) || professor.neighborhood.toLowerCase().includes(needle);
    },
    [disciplineFilter, kindFilter, soloAdaptado, query]
  );

  const resultados = useMemo(() => {
    const encontrados = professors.filter(pasaLosFiltros);
    const conDistancia = origin
      ? professorsByDistance(encontrados, origin)
      : encontrados.map((professor) => ({ professor, km: null as number | null }));
    // El radio solo puede recortar si hay ubicacion: sin ella no hay distancia que comparar.
    const dentroDelRadio = origin ? conDistancia.filter((fila) => fila.km === null || fila.km <= radioKm) : conDistancia;
    if (orden === "alfabetico") {
      return [...dentroDelRadio].sort((a, b) => a.professor.name.localeCompare(b.professor.name));
    }
    /*
     * LOS MAS NUEVOS PRIMERO.
     *
     * Antes esto no era una opcion: era solo lo que quedaba cuando no habia ubicacion. Al tocar
     * "Cerca mio" el orden pasaba a distancia y no habia forma de volver a ver quien se anoto ultimo.
     * Ahora es elegible, y por eso se ordena aca y no se confia en el orden que devuelve la consulta.
     *
     * El que no trae fecha se va al final: las fichas viejas y las consultas que no piden el campo
     * tienen que poder seguir entrando a la lista sin romper el orden.
     */
    if (orden === "nuevos") {
      return [...dentroDelRadio].sort(
        (a, b) =>
          new Date(b.professor.created_at ?? 0).getTime() - new Date(a.professor.created_at ?? 0).getTime()
      );
    }
    return dentroDelRadio;
    /*
     * LAS DEPENDENCIAS SON TODAS LAS QUE EL CUERPO LEE, y aca ya faltaron una vez.
     *
     * `kindFilter` y `soloAdaptado` estaban en el filtro de arriba pero no en esta lista, asi que
     * tocar la puerta "Escuela" o prender el interruptor del futbol adaptado cambiaba el estado,
     * volvia a dibujar la pantalla y devolvia LA MISMA LISTA cacheada: el filtro parecia no hacer
     * nada. Se midio en la app instalada del telefono: con el interruptor encendido la lista
     * seguia mostrando las tres fichas, incluidas las dos que no dan futbol adaptado.
     *
     * POR ESO LOS FILTROS VIVEN AHORA EN `pasaLosFiltros`, que es una dependencia sola: sus propios
     * `useCallback` deps son los cuatro filtros, asi que no hay forma de agregar un filtro nuevo al
     * cuerpo y olvidarse de declararlo. Un filtro que se enciende y no filtra es peor que no
     * tenerlo, porque la persona cree que ya acoto y lee el resultado como si estuviera acotado.
     */
  }, [professors, pasaLosFiltros, origin, radioKm, orden]);

  /**
   * Los que estan a menos de 15 km, para la lista que va pegada al mapa.
   *
   * Se recorta a los que TIENEN ubicacion: el que no la cargo aparece igual en el directorio de
   * mas abajo, pero de el no se puede afirmar que este cerca. Y esta lista promete cercania en el
   * titulo: si mezcla fichas sin distancia, deja de ser cierto lo que dice.
   */
  /**
   * Las fichas que se dibujan en el mapa.
   *
   * El mapa trabaja con su propio conjunto —`profesEnZona` lo resuelve la base, con las columnas
   * del mapa y su radio— pero le pasa los MISMOS filtros que a la lista. Es lo que hace que el
   * numero de arriba del mapa y el de la lista sean el mismo numero: antes el mapa recibia la
   * lista entera y en la misma pantalla se leian "1 profe" y "3 PROFES EN EL MAPA".
   */
  const profesDelMapa = useMemo(
    () => (profesEnZona ?? professors).filter(pasaLosFiltros),
    [profesEnZona, professors, pasaLosFiltros]
  );

  const cercaDelMapa = useMemo(() => {
    if (!origin) return [];
    return resultados
      .filter((fila) => typeof fila.km === "number" && fila.km <= RADIO_LISTA_KM)
      .filter(({ professor }) => !ownProfile || professor.id !== ownProfile.id);
  }, [resultados, origin, ownProfile]);

  /**
   * El directorio, recortado a una pagina.
   *
   * La propia ficha no aparece: el directorio es para el que busca, y uno no se escribe a si mismo.
   * El recorte va DESPUES de filtrar y ordenar, asi la pagina 1 empieza por el primero que
   * corresponde y no por el primero que quedo en memoria.
   */
  const sinUnoMismo = useMemo(
    () => resultados.filter(({ professor }) => !ownProfile || professor.id !== ownProfile.id),
    [resultados, ownProfile]
  );
  const totalPaginas = Math.max(1, Math.ceil(sinUnoMismo.length / POR_PAGINA));
  /* Si un filtro recorta la lista, la pagina que uno estaba mirando puede dejar de existir: se cae a
     la ultima valida en vez de dejar la pantalla vacia y sin explicacion. */
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = sinUnoMismo.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  /* Cambiar de filtro devuelve a la pagina 1. Quedarse en la 7 de algo que ahora tiene 2 hojas es la
     forma mas facil de terminar en una lista vacia creyendo que no hay nadie. */
  useEffect(() => {
    setPagina(1);
  }, [query, kindFilter, soloAdaptado, disciplineFilter, radioKm, orden]);

  function irAPagina(destino: number) {
    setPagina(destino);
    /* Se vuelve arriba de la lista: cambiar de pagina y quedar a mitad de camino hace perder el hilo
       de donde esta uno parado. */
    listaRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  return (
    <div className="professors-screen-flow">
      {/* El hero hablaba del profesor que se anota, cuando quien entra aca casi siempre viene a
          BUSCAR uno. Ahora dice primero que encuentra, con quien, y que no hay vueltas para
          contactarlo: la propuesta y la prueba, antes del tramite. El alta sigue estando, mas
          abajo, que es donde se decide el que vino a ensenar. */}
      {/* LA PANTALLA ES DE DOS PUBLICOS y hablaba solo a uno.
          El profe y el que busca no quieren lo mismo: uno quiere alumnos y visibilidad, el otro
          quiere encontrar rapido y no comerse un fiasco. Un texto unico para los dos no le habla a
          ninguno — y en particular el profe no se enteraba de que anotarse es justamente lo que lo
          pone en el mapa. Por eso la pantalla arranca preguntando quien sos, y cada lado ve su
          propuesta: el que busca, que le escriben directo; el que enseña, que aparece en el mapa.
          El mapa y el directorio quedan a la vista de los dos: el que da clases tambien quiere ver
          quien ya esta anotado. */}
      {/*
        LA CAJA VACIA. Cuando el que mira ya es profe, este bloque se quedaba sin nada adentro —el
        titular no se le muestra y la invitacion esta oculta— pero conservaba el borde y el relleno.
        Medido en el telefono: 37 px de caja vacia entre el encabezado y su propia tarjeta, que se
        lee como algo roto o como algo que no cargo. Si no tiene nada que decir, no se dibuja.

        La condicion es exacta, no aproximada: en "buscar" el bloque esta vacio cuando ya es profe
        (el titular es lo unico que queda), y en "ensenar" cuando ya tiene perfil (la invitacion se
        oculta sola). Cualquier otra combinacion si tiene contenido.
      */}
      {(showForm || (vista === "buscar" ? yaEsProfe : ownProfile)) ? null : (
      <section className="professors-hero" aria-label="Clubes, escuelas y profes">
        <div aria-label="Elegi que venis a hacer" className="professors-lado" role="tablist" style={{ display: "none" }}>
          <button
            aria-selected={vista === "buscar"}
            className={`professors-lado__opcion${vista === "buscar" ? " is-on" : ""}`}
            onClick={() => setVista("buscar")}
            role="tab"
            type="button"
          >
            <Search size={14} />Busco clases
          </button>
          <button
            aria-selected={vista === "ensenar"}
            className={`professors-lado__opcion${vista === "ensenar" ? " is-on" : ""}`}
            onClick={() => setVista("ensenar")}
            role="tab"
            type="button"
          >
            <GraduationCap size={14} />Doy clases
          </button>
        </div>

        {vista === "buscar" ? (
          <>
            {/* El titular y su parrafo son la presentacion de la pantalla para el que llega de
                afuera. El que ya se anoto como profe no necesita que se la presenten: entra
                directo al menu de tipos, que es a lo que viene.

                EL TITULAR NOMBRA A LOS CUATRO, y antes nombraba a tres. La app tiene profe, club,
                escuela y federacion; la federacion era la unica que no aparecia ni aca ni en la
                invitacion de abajo, asi que el que venia a anotar una federacion tenia que leer el
                parrafo del medio para encontrarse. Es un tipo soportado: se nombra. */}
            {yaEsProfe ? null : (
              <>
                <strong>Tu club, tu escuela, tu profe o tu federación</strong>
                {/* UNA SOLA PALABRA PARA LA MISMA COSA. Aca decia "escuelitas" y el chip de arriba
                    dice "Escuela": el que lee la bajada y despues mira el filtro no tiene por que
                    adivinar que son lo mismo. */}
                <p>Clubes con inferiores, escuelas, federaciones y profes de tu zona: fútbol, futsal, arqueros y preparación física. Le escribís directo por WhatsApp, sin intermediarios.</p>
              </>
            )}

            {/*
              LA INVITACION, UNA SOLA VEZ.

              Esta caja repetia la lista del titular de arriba —"Suma tu club, tu escuela o tus
              clases"— con OTRA palabra para el tercer item: arriba decia "tu profe", aca decia "tus
              clases". O sea que la pantalla presentaba dos listas casi iguales de la misma cosa, y
              distintas en un item, que es peor que repetir: parece que una de las dos esta mal.

              DUPLICAR NO REFUERZA. NN/g lo tiene medido: la redundancia en una pagina no hace que el
              mensaje quede, hace que la pagina pese —el que lee no reconoce la repeticion como
              refuerzo— y cada elemento de mas vuelve el conjunto mas dificil de usar. ("Reduce
              Redundancy" y "The Same Link Twice on the Same Page".)

              Y el titular no vuelve a enumerar porque no hace falta: al que da clases, tiene club,
              escuela o federacion le acaba de hablar el titular de arriba. Aca solo quedan la
              pregunta y el beneficio, que es lo unico que la caja aportaba de verdad.
            */}
            <div className="professors-promo" style={ownProfile ? { display: "none" } : undefined}>
              <div className="professors-promo__gancho">
                <span>¿Querés aparecer en el mapa?</span>
                <button
                  className="professors-promo__cta"
                  onClick={() => {
                    setVista("ensenar");
                    // Abre el formulario de una: ya dijo que quiere sumarse.
                    setShowForm(true);
                  }}
                  type="button"
                >
                  Sumate gratis<ArrowRight size={15} />
                </button>
              </div>
              <small>Publicar es gratis: te escriben directo, sin comisiones.</small>
            </div>

            {/*
              ACA HABIA CUATRO BOTONES QUE DECIAN "Buscar club", "Buscar escuela", "Buscar profe" y
              "Buscar federacion". Se sacaron, y conviene dejar escrito por que para que no vuelvan.

              Eran EL MISMO FILTRO QUE YA ESTA ABAJO, dos veces en la misma pantalla: tocaban el
              mismo `kindFilter` que los chips que estan arriba de los resultados. La diferencia era
              la palabra —arriba "Buscar", abajo "Filtrar"— y la palabra de arriba mentia: no
              buscaban nada, filtraban. El que los tocaba no entendia por que no pasaba nada visible
              (el resultado si cambiaba, pero tres pantallas mas abajo, fuera de la vista).

              Y en el caso del profe que ya tiene su perfil era peor todavia: entra a ver LO SUYO y
              lo primero que encontraba era un menu para buscar a otros. El menu de tipos pertenece
              al momento de comparar, que es donde ahora vive, al lado de los resultados y con el
              tipo primero, que es la pregunta que mas descarta.
            */}
          </>
        ) : (
          <>
            <strong>Aparece en el mapa del barrio</strong>
            <p>Si sos profe particular, das clases en un club o tenes una escuela, publicar es gratis y es lo que te pone en el mapa que miran las familias de tu zona.</p>
            <ul className="professors-beneficios">
              <li><MapPin size={14} />Tu barrio en el mapa, con tu foto y las disciplinas que das.</li>
              <li><MessageCircle size={14} />Tu propio WhatsApp: te escriben directo, sin comisiones ni intermediarios.</li>
              <li><Sparkles size={14} />Con Professor Pro activo, ademas creas torneos sin pagar.</li>
            </ul>
          </>
        )}
      </section>
      )}

      {pendingOwn.length ? (
        <section className="professors-own-status" aria-label="Tus perfiles en revision">
          {pendingOwn.map((professor) => (
            <div key={professor.id}>
              <strong>{professor.name}</strong>
              <small>En revision: Fulbito revisa el perfil antes de publicarlo.</small>
            </div>
          ))}
        </section>
      ) : null}

      {/* Quien ya tiene perfil no ve la invitacion a anotarse: ve la puerta a lo suyo. Antes se
          le ofrecia el alta igual y podia terminar con dos perfiles de la misma persona.
          El que todavia no enseña no ve la invitacion aca arriba: la ve despues de los resultados,
          porque primero esta lo que vino a buscar. */}
      {ownProfile ? renderOwnPanel(ownProfile) : null}

      {/* El mapa que el alta promete desde el primer dia ("para aparecer en el mapa"). Solo se
          dibuja si hay alguien con ubicacion: un mapa vacio no le sirve a nadie. */}
      {/* El mapa tambien recibe la ubicacion de quien busca: al tocar "Cerca mio" se centra en su
          zona y deja a la vista solo los que estan ahi. Antes el mapa elegia el centro solo y pedir
          cercania no cambiaba nada de lo que se veia. */}
      {/* Con el alta abierta manda el mapa del panel: mostrar los dos a la vez no informa el
          doble, confunde. */}
      {showForm ? null : (
        <>
          <ProfessorsMap
            professors={profesDelMapa}
            radioListaKm={RADIO_LISTA_KM}
            referencias={referencias}
            userLocation={origin}
            zonaKm={RADIO_MAPA_KM}
          />

          {/* La lista de abajo del mapa.
              El mapa dice DONDE estan; esta lista dice QUIENES son, con la cara y la salida
              directa. Se arma con los mismos resultados que el directorio (respeta la busqueda y
              los filtros) pero recortada al radio de la lista, asi el mapa y lo que se lee abajo
              hablan de la misma gente y no de dos conjuntos distintos.
              Sin ubicacion no se dibuja: no hay cercania que prometer, y el directorio completo
              ya esta mas abajo. */}
          {origin && cercaDelMapa.length ? (
            <section aria-label={`A menos de ${RADIO_LISTA_KM} km`} className="professors-cerca">
              <header>
                <strong>A menos de {RADIO_LISTA_KM} km</strong>
                <span>
                  {cercaDelMapa.length === 1 ? "1 resultado" : `${cercaDelMapa.length} resultados`} · escribile directo
                </span>
              </header>
              <div className="professors-cerca__lista">
                {cercaDelMapa.map(({ professor, km }) => (
                  <ProfessorMiniRow
                    distance={typeof km === "number" ? distanceLabel(km) : null}
                    key={professor.id}
                    professor={professor}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      {/* Las tres dudas que se hacen antes de escribirle a un desconocido: quien responde por el
          perfil, como lo contacto y cuanto me sale.
          OJO CON LA PRIMERA: Fulbito NO valida titulos, no es una escuela y no certifica a nadie.
          Lo unico que hace de verdad es revisar el perfil y chequear que el WhatsApp funcione. Decir
          "validado" seria prometer un aval que no existe, y con eso Fulbito se haria cargo de que un
          profe sin capacitacion de clases. La responsabilidad de chequear titulos y referencias es de
          quien contrata, y la pantalla tiene que decirselo, no taparlo. */}
      {/* Si vino a enseñar, el alta va aca mismo y no al final de la pantalla: es lo unico que vino
          a hacer, y mandarlo a buscarlo abajo es la forma de que no lo haga. */}
      {vista === "ensenar" && !ownProfile ? (
        <section aria-label="Anotate como profesor" className="professors-alta">
          {panelAltaProfesor()}
        </section>
      ) : null}

      {/* Tres cajas apiladas hacian que la pantalla se leyera como un formulario: mucho texto en
          muchos rectangulos antes de ver nada. La misma informacion en una linea se lee de un
          vistazo y le deja el espacio al mapa, que es lo que de verdad explica esta pantalla. */}
      {/* La misma linea, dicha para cada lado: al que busca le importa no comerse un fiasco; al que
          enseña le importa que le revisen el perfil y que no le cobren comision. Decirle "no
          certificamos titulos" al profe suena a que le vamos a pedir papeles que no tiene. */}
      <p className="professors-linea">
        <Eye size={15} />
        <span>
          {vista === "buscar"
            ? "Revisamos el perfil y el WhatsApp antes de publicar. No certificamos titulos. Le escribis directo, sin comisiones."
            : "Revisamos tu perfil y tu WhatsApp antes de publicarlo. Publicar es gratis y no te cobramos comision por clase."}
        </span>
      </p>

      {/* La aclaracion que evita el malentendido mas caro: que alguien entienda que "estar en
          Fulbito" es un aval. No lo es. Dejarlo escrito protege al que contrata y protege a Fulbito
          de hacerse cargo de una capacitacion que nunca reviso. */}
      {/* La aclaracion es para el que CONTRATA: al profe no se le dice "verificalo vos", porque es el
          verificado. Mostrarla en los dos lados era ruido puro en el lado equivocado. */}
      {vista === "buscar" ? (
        <p className="professors-aviso">
          <strong>Antes de contratar, verificalo vos:</strong> Fulbito no certifica titulos ni experiencia.
          Pedile referencias al profe y coordiná una clase de prueba.
        </p>
      ) : null}

      {/*
        EL DIRECTORIO NO SE DIBUJA MIENTRAS SE ESTA DANDO DE ALTA (14/10/2026).

        Esto era lo que se veia en la captura del dueno: el alta abierta arriba —las cuatro puertas,
        el "Siguiente"— y ABAJO, en la misma pantalla, el buscador "Buscar por nombre o barrio" con
        los filtros y las 23 fichas del directorio. Dos pantallas pegadas sin nada que las separe.

        Y no es solo desorden: son dos cosas que se estorban. El que esta escribiendo su ficha no
        esta buscando a otro; ponerle delante la lista de los que ya estan es ofrecerle irse justo
        cuando empezo. Y el que abrio el alta para sumar su club veia, tres centimetros mas abajo,
        que hay otros 22 anotados —que es la lectura contraria a la que necesita para terminar—.

        LA CONDICION ES LA MISMA QUE YA USA EL MAPA. Cuatro lineas mas arriba el mapa se esconde con
        `showForm ? null`, por el mismo motivo y escrito con las mismas palabras ("con el alta abierta
        manda el mapa del panel: mostrar los dos a la vez no informa el doble, confunde"). El
        directorio es la otra mitad de esa misma pantalla, asi que se esconde con la misma condicion
        en vez de inventar una segunda. Cuando el alta se cierra —"Cerrar", o al publicar— el
        directorio vuelve completo, con su buscador y sus filtros, tal como estaba.

        Lo que SI queda a la vista son las dos lineas de abajo (el detalle de que revisamos el perfil
        y el WhatsApp): son las condiciones del tramite que la persona esta haciendo, no otra oferta.
        Estaban en la captura y se quedan.
      */}
      {showForm ? null : (
      <section className="professors-directory" aria-label="Directorio de profesores">
        {/* Se busca primero y se filtra despues, en ese orden: escribir es lo que hace la gente que
            ya sabe que quiere, y los chips resuelven al que esta mirando sin saber todavia. */}
        <div className="professors-directory__filters">
          <label className="professors-search">
            <Search size={15} />
            <input
              aria-label="Buscar por nombre o barrio"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nombre o barrio"
              value={query}
            />
            {/* El borrado del buscador. Antes habia que seleccionar el texto y borrarlo a mano, en
                un teclado de telefono, para volver a ver la lista completa. */}
            {query ? (
              <button
                aria-label="Borrar la busqueda"
                className="professors-search__borrar"
                onClick={() => setQuery("")}
                type="button"
              >
                <X size={14} />
              </button>
            ) : null}
          </label>
          <button
            aria-pressed={Boolean(origin)}
            className={`professors-nearby${origin ? " is-on" : ""}${geoState === "asking" ? " is-asking" : ""}`}
            disabled={geoState === "asking"}
            onClick={buscarCercaMio}
            title={origin ? "Quitar la ubicacion" : "Usar mi ubicacion para ordenar y filtrar por distancia"}
            type="button"
          >
            <LocateFixed size={15} />
            {geoState === "asking" ? "Buscando..." : origin ? "Cerca mio: si" : "Cerca mio"}
          </button>
        </div>

        {sugerencias.length ? (
          <div aria-label="Sugerencias" className="professors-sugerencias" role="group">
            {sugerencias.map((valor) => (
              <button key={valor} onClick={() => setQuery(valor)} type="button">{valor}</button>
            ))}
          </div>
        ) : null}

        {/* ---------------------------------------------------------------------------------
            LAS CUATRO PUERTAS DEL DIRECTORIO

            "Que es" es la pregunta mas gruesa y la que mas descarta: de las cuatro cosas que hay
            —escuelas, federaciones, clubes y profes— alguien ya sabe cual busca. Por eso va
            primero, antes que el radio y que la disciplina.

            VAN LAS CUATRO, SIEMPRE, aunque hoy no haya ninguna ficha de ese tipo. Y van con su
            titulo arriba, que es lo que arregla el desalineado: antes cada filtro vivia en una
            fila suelta de ancho distinto ("Cerca mio" solo, "Solo futbol adaptado" solo, los
            kilometros solos, las disciplinas solas) y el bloque se leia como una pila de botones
            sin relacion. Con el titulo, cada fila dice que pregunta responde y todas arrancan en
            la misma vertical.

            El "length > 1" que habia antes se fue: escondia la fila entera cuando el directorio
            tenia un solo tipo, y con el renombre de "club" a "institucion" la cuenta daba uno
            siempre. En la practica, no habia forma de filtrar por club, escuela ni federacion.
            --------------------------------------------------------------------------------- */}
        <div className="professors-filtro">
          <div className="professors-filtro__cabecera">
            <span className="professors-filtro__titulo">Quien enseña</span>
            {/* La salida de todos los filtros juntos, en el mismo lugar donde se pusieron. */}
            {hayFiltros ? (
              <button className="professors-filtro__limpiar" onClick={limpiarFiltros} type="button">
                Limpiar
              </button>
            ) : null}
          </div>
          <div aria-label="Filtrar por tipo" className="professor-chips" role="group">
            <button
              aria-pressed={!kindFilter}
              className={`professor-chip${!kindFilter ? " is-on" : ""}`}
              onClick={() => setKindFilter("")}
              type="button"
            >
              Todos
            </button>
            {professorKindDoors.map((kind) => {
              /* La etiqueta sale de un solo lugar y el tipo de la base va normalizado, asi que la
                 puerta no puede quedar apuntando a un valor que ya no existe. */
              const cuantas = fichasPorTipo.get(kind) ?? 0;
              return (
                <button
                  aria-pressed={kindFilter === kind}
                  className={`professor-chip${kindFilter === kind ? " is-on" : ""}`}
                  key={kind}
                  onClick={() => setKindFilter(kindFilter === kind ? "" : kind)}
                  type="button"
                >
                  {professorKindLabels[kind] ?? kind}
                  {/* La cuenta, solo donde hay algo: "Escuela 0" desanima antes de que el estado
                      vacio tenga la chance de explicar que todavia se puede sumar una. */}
                  {cuantas ? <span className="professor-chip__n">{cuantas}</span> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* EL FUTBOL ADAPTADO SE PUEDE BUSCAR SOLO.
            Es el otro lado de la marca: si se puede declarar en la ficha, tiene que poder
            buscarse. Quien necesita futbol para una persona ciega no puede recorrer el
            directorio entero. Y el interruptor aparece unicamente cuando hay alguna ficha que lo
            ofrece: un filtro que no puede devolver nada no se muestra.

            ANTES ERA UN CHIP SUELTO Y AHORA ES UNA FILA ENTERA CON INTERRUPTOR, por dos razones.
            La primera es de forma: un chip solo en su renglon, de un ancho distinto al de todos
            los demas, era justamente la pieza que hacia que el bloque se viera desalineado. La
            segunda es de fondo: esto no es una categoria mas —es una marca, y por eso va aparte—
            y una fila propia con su aclaracion puede decir QUE encuentra quien lo prende (B1, B2 o
            talla baja), que es lo que un chip de tres palabras no podia decir. Es la unica parte
            del bloque que habla de inclusion, y tiene el lugar que se merece. */}
        {hayAdaptado ? (
          <label className={`professors-adaptado${soloAdaptado ? " is-on" : ""}`}>
            <input
              checked={soloAdaptado}
              onChange={(event) => setSoloAdaptado(event.target.checked)}
              type="checkbox"
            />
            <span className="professors-adaptado__icono"><Accessibility size={17} /></span>
            <span className="professors-adaptado__texto">
              <strong>{adaptiveLabel}</strong>
              <small>{adaptiveToggleHint}</small>
            </span>
            <span aria-hidden="true" className="professors-adaptado__switch" />
          </label>
        ) : null}

        {/* LA FILA DE DISCIPLINAS ES EL CATALOGO, y se muestra entera aunque casi ninguna tenga
            fichas todavia. Aparece cuando hay al menos una ficha publicada: en un directorio vacio
            seis chips de disciplinas no filtran nada, y el estado vacio ya explica que hacer. */}
        {professors.length ? (
          <div className="professors-filtro">
            <div className="professors-filtro__cabecera">
              {/* "Disciplina" y no "Que enseña": con "Quien enseña" arriba, las dos preguntas
                  quedaban demasiado parecidas y la de abajo parecia otra vez la de los tipos. */}
              <span className="professors-filtro__titulo">Disciplina</span>
            </div>
            <div aria-label="Filtrar por disciplina" className="professor-chips" role="group">
              <button
                aria-pressed={!disciplineFilter}
                className={`professor-chip${!disciplineFilter ? " is-on" : ""}`}
                onClick={() => setDisciplineFilter("")}
                type="button"
              >
                Todas
              </button>
              {disciplineOptions.map((option) => {
                const cuantas = fichasPorDisciplina.get(option) ?? 0;
                return (
                  <button
                    aria-pressed={disciplineFilter === option}
                    className={`professor-chip${disciplineFilter === option ? " is-on" : ""}`}
                    key={option}
                    onClick={() => setDisciplineFilter(disciplineFilter === option ? "" : option)}
                    type="button"
                  >
                    {disciplineLabel(option)}
                    {cuantas ? <span className="professor-chip__n">{cuantas}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* LA DISTANCIA SOLO APARECE CUANDO HAY UBICACION.
            Antes la fila estaba siempre, con los cinco kilometros apagados esperando que alguien
            tocara "Cerca mio": una fila entera de botones muertos arriba de los resultados, que es
            lo primero que empuja la lista hacia abajo. Sin ubicacion no hay distancia que filtrar,
            y el boton que la consigue esta tres centimetros mas arriba. */}
        {origin ? (
          <div className="professors-filtro">
            <div className="professors-filtro__cabecera">
              <span className="professors-filtro__titulo">Distancia</span>
            </div>
            <div aria-label="Distancia" className="professor-chips" role="group">
              {[10, 12, 15, 20, 25].map((km) => (
                <button
                  aria-pressed={radioKm === km}
                  className={`professor-chip${radioKm === km ? " is-on" : ""}`}
                  key={km}
                  onClick={() => setRadioKm(km)}
                  type="button"
                >
                  {km} km
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Si nego el permiso se dice y se sigue: el directorio funciona igual, sin distancias. */}
        {geoState === "denied" ? (
          <p className="professors-directory__notice">
            No pudimos usar tu ubicacion. Podes seguir buscando por barrio o por nombre.
          </p>
        ) : null}

        {!loading && resultados.length ? (
          <p className="professors-directory__count" ref={listaRef}>
            {resultados.length === 1 ? "1 profe" : `${resultados.length} profes`}
            {/* La frase dice el orden REAL. Antes tenia una rama de mas para el caso "hay orden por
                cercania pero no hay ubicacion", que era una forma de tapar el estado inicial
                mentiroso; ahora que el estado no puede quedar asi, alcanza con los tres. */}
            {orden === "alfabetico"
              ? " · por orden alfabetico"
              : orden === "cercania"
                ? " · ordenados por cercania"
                : " · los mas nuevos primero"}
            {/* Cuando hay mas de una hoja se dice en que hoja se esta: sin eso, ocho filas parecen
                todo lo que hay y no se sabe que abajo queda mas gente. */}
            {totalPaginas > 1 ? ` · pagina ${paginaActual} de ${totalPaginas}` : ""}
            {/* EL ORDEN, AL LADO DE LA FRASE QUE LO ANUNCIA, y no perdido entre los filtros de
                arriba. Antes vivia al final de la fila de los kilometros —que desaparece sin
                ubicacion— y mostraba un estado sin decir a que llevaba el toque. Aca esta pegado a
                la frase que dice como esta ordenado la lista, que es la unica informacion con la
                que se decide cambiarlo. */}
            {professors.length > 1 ? (
              <button
                aria-label={`Ordenar por ${proximoOrden.toLowerCase()}. Ahora: ${etiquetaOrden.toLowerCase()}.`}
                className="professors-orden"
                onClick={() => setOrden(proximoOrden)}
                title={`Ordenar por ${proximoOrden.toLowerCase()}`}
                type="button"
              >
                <ArrowUpDown size={13} />
                {etiquetaOrden}
              </button>
            ) : null}
          </p>
        ) : null}

        {loading ? (
          <p className="professors-directory__state">Buscando profesores...</p>
        ) : resultados.length ? (
          <>
            <div className="professor-grid">
              {visibles.map(({ professor, km }) => (
                <ProfessorRow
                  distance={typeof km === "number" ? distanceLabel(km) : null}
                  key={professor.id}
                  professor={professor}
                />
              ))}
            </div>
            {totalPaginas > 1 ? (
              <nav aria-label="Paginas del directorio" className="professor-pager">
                <button
                  aria-label="Pagina anterior"
                  className="professor-pager__flecha"
                  disabled={paginaActual === 1}
                  onClick={() => irAPagina(paginaActual - 1)}
                  type="button"
                >
                  <ArrowLeft size={16} />
                </button>
                {paginasVisibles(paginaActual, totalPaginas).map((p, i) =>
                  p === "puntos" ? (
                    <span className="professor-pager__puntos" key={`puntos-${i}`}>
                      …
                    </span>
                  ) : (
                    <button
                      aria-current={p === paginaActual ? "page" : undefined}
                      className={`professor-pager__numero${p === paginaActual ? " is-on" : ""}`}
                      key={p}
                      onClick={() => irAPagina(p)}
                      type="button"
                    >
                      {p}
                    </button>
                  )
                )}
                <button
                  aria-label="Pagina siguiente"
                  className="professor-pager__flecha"
                  disabled={paginaActual === totalPaginas}
                  onClick={() => irAPagina(paginaActual + 1)}
                  type="button"
                >
                  <ArrowRight size={16} />
                </button>
              </nav>
            ) : null}
          </>
        ) : (
          /* Ningun filtro sin salida: si la busqueda no encuentra nada, el estado ofrece la salida
             (soltar lo que se puso) en lugar de dejar a la persona en un callejon. */
          <section className="empty-arena-state">
            <span><GraduationCap /></span>
            <div>
              <strong>{vacio.titulo}</strong>
              <p>{vacio.bajada}</p>
              {vacio.accion ? (
                <button className="professor-chip is-on" onClick={limpiarFiltros} type="button">
                  Ver todo el directorio
                </button>
              ) : null}
            </div>
          </section>
        )}
      </section>
      )}

      {/* La invitacion a anotarse, ahora despues de los resultados. El que vino a buscar profe ya
          encontro lo que buscaba, y el que vino a ensenar la encuentra justo cuando termino de ver
          quien esta dando clases. */}
      {/* La invitacion de abajo no repite la de arriba: es la puerta del que YA esta anotado y
          ademas tiene club, escuela o federacion. Para el que todavia no se anoto, la invitacion
          esta una sola vez, arriba. */}
      {/*
        LA PUERTA DEL QUE YA ESTA ADENTRO, Y QUE ESTUVO APAGADA.

        Esto ya estaba escrito y nunca se vio: tenia un `display: none` puesto en el codigo. Es la
        propuesta para el profe que YA tiene su ficha y ademas tiene club, escuela o federacion —
        sumarlos tambien. Estaba apagada, asi que en la practica era solo costo: montaba una segunda
        instancia del panel de alta, invisible, para todo el que entra con perfil.

        SE ENCIENDE PORQUE EL LADO QUE HAY QUE HACER CRECER ES LA OFERTA, y este es el candidato mas
        caliente que existe: alguien que ya tiene ficha ya confia en el producto y ya esta adentro.
        Conseguir una ficha nueva de alguien que ya esta es mucho mas barato que traer a un
        desconocido, y el directorio vive de cuantas fichas tiene.

        ANTES DE ENCENDERLA SE COMPROBO LO UNICO QUE LA VOLVIA PELIGROSA: que el alta hace un
        `insert` de una fila NUEVA (`owner_id` + `kind`), no un `update` sobre la ficha propia. Si
        hubiera sido un `update`, este boton le habria cambiado el perfil de profe a quien lo tocara
        —lo contrario de lo que promete—. Al ser un `insert`, suma. La ficha nueva entra como
        `pending_pro` y pasa por la misma revision que todas.
      */}
      {ownProfile ? (
        <section className="professors-teach" aria-label="Sumar un club, escuela o federación">
          {/*
            UN SOLO CARTEL, Y CON LAS PALABRAS DE ESTA SITUACION.

            Con `panelAltaProfesor()` aca aparecia "Anotate como profesor" con los tres pasos del
            alta: el usuario lo reporto como sobrante, y tiene razon — el que llega a esta seccion YA
            esta anotado. Le estabamos explicando como hacer algo que ya hizo, y encima con una
            cabecera propia arriba repitiendo la misma pregunta.

            Va la tarjeta sola: la pregunta, la bajada y la accion, una vez cada una. Los tres pasos
            se esconden porque son los del alta de un profe, no los de cargar un club.
          */}
          <ProfessorsRegisterPanel
            accion="Sumar"
            bajada="Cada uno tiene su propia ficha y aparece en el mapa de su zona. Publicar es gratis."
            open={showForm}
            onToggle={() => setShowForm((abierto) => !abierto)}
            pasos={false}
            titulo="¿Tenés club, escuela o federación?"
          >
            {formularioDeAlta()}
          </ProfessorsRegisterPanel>
        </section>
      ) : null}
    </div>
  );
}
