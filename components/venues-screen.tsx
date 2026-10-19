"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, Download, Loader2, LocateFixed, MapPinOff, MapPinned, Search, Share2, ShieldCheck, X } from "lucide-react";
import { paginasVisibles } from "@/lib/pagination";
import { VenueMapPreview, VenueRow, VenueSpotlight } from "@/components/venues-marketplace";
import { VenueRail } from "@/components/venue-rail";
import { VenuesEmptyMapPrompt } from "@/components/venues-empty-map-prompt";
import { VenuesMenuHub } from "@/components/venues-menu-hub";
import { VenuesPitchHero } from "@/components/venues-pitch-hero";
import { VenuesRegisterPanel } from "@/components/venues-register-panel";
import { venueSurfacesFromStored } from "@/lib/venue-options";
import type { ArenaVenue, FieldMode } from "@/lib/types";
import {
  RADIO_CERCANIA_KM,
  distanceKm,
  hasVenueCoordinates,
  venueAddressLine,
  venueHeroImage,
  venueIsPro,
  type VenueGeoPoint
} from "@/lib/venues/public-venue";

const VenueMap = dynamic(() => import("@/components/venue-map").then((mod) => mod.VenueMap), {
  ssr: false,
  loading: () => null
});

type VenuesScreenProps = {
  fixtureShareMessage: string;
  nearbyVenues: ArenaVenue[];
  onClearVenuePreview: () => void;
  onFindVenue: () => void;
  onManageVenues: () => void;
  onOpenVenue: (venueId: string) => void;
  onPreviewVenue: (venueId: string) => void;
  onRegisterVenue: () => void;
  onRequestLocation: () => void;
  onShareVenues: () => void;
  onToggleVenueForm: () => void;
  ownerId?: string | null;
  previewVenue?: ArenaVenue;
  registerForm: ReactNode;
  selectedVenue?: ArenaVenue;
  showVenueForm: boolean;
  venueLocation: VenueGeoPoint | null;
  venueLocationStatus: string;
  venues: ArenaVenue[];
};

/*
 * `VenuesNearbyEmptyState` se elimino: solo informaba que no habia canchas y no ofrecia ninguna
 * accion. Su lugar lo toma `VenuesEmptyMapPrompt`, que ademas de explicar da las dos salidas utiles.
 * Dejar un componente sin usar es peor que borrarlo: parece disponible y no lo esta.
 */

export function VenuesScreen({
  fixtureShareMessage,
  nearbyVenues,
  onClearVenuePreview,
  onFindVenue,
  onManageVenues,
  onOpenVenue,
  onPreviewVenue,
  onRegisterVenue,
  onRequestLocation,
  onShareVenues,
  onToggleVenueForm,
  ownerId,
  previewVenue,
  registerForm,
  selectedVenue,
  showVenueForm,
  venueLocation,
  venueLocationStatus,
  venues
}: VenuesScreenProps) {
  const proVenueCount = nearbyVenues.filter(venueIsPro).length;
  const ownedVenueCount = ownerId ? venues.filter((venue) => venue.owner_id === ownerId).length : 0;
  /* `locationSummary` y `marketplaceState` se borraron: eran dos resumenes del mismo estado que la
     consola y el encabezado de resultados ya dicen con sus propios numeros. Se calculaban en cada
     render para no mostrarse en ningun lado. */

  /*
   * MI CANCHA. LAS MISMAS REGLAS QUE "MI PERFIL" EN PROFESORES.
   *
   * La pantalla de profesores ya resolvio esto y la logica es la misma: quien todavia no esta anotado
   * ve la invitacion a anotarse; quien YA esta anotado ve su estado real y la puerta para editarlo
   * —"Editar mi perfil", en su caso—. Aca pasaba lo contrario: el dueño de una cancha entraba a la
   * pantalla de canchas y no tenia ninguna puerta a su propio panel. `/mis-canchas` existe y el menu de
   * usuario lo usa, pero desde la pantalla de canchas no se llegaba: el unico camino era el boton
   * "Gestionar" del menu del dueño, que estaba despues de la lista entera, y para quien ya tiene una
   * cancha la promocion de fundadores seguia diciendole "solicita tu bonificacion".
   */
  const misCanchas = ownerId ? venues.filter((venue) => venue.owner_id === ownerId) : [];
  const activeVenueId = previewVenue?.id ?? selectedVenue?.id;

  /*
   * BUSCADOR Y FILTROS.
   *
   * Con dos o tres canchas no hacen falta; con las que va a haber, la lista sola no alcanza: el que
   * busca "una de futbol 5 en su barrio" no puede leer cien fichas una por una.
   *
   * Y por la misma razon que en el mapa, el filtro se aplica TAMBIEN al mapa y no solo a la lista. Si
   * la lista se filtra y el mapa no, la misma pantalla dice dos cosas distintas al mismo tiempo, y el
   * que mira no sabe cual de las dos creer.
   */
  const [busqueda, setBusqueda] = useState("");
  const [formato, setFormato] = useState<FieldMode | "todos">("todos");
  const [soloConFoto, setSoloConFoto] = useState(false);

  /* Sin filtros, el mapa puede usar su lista completa; con filtros, muestra lo mismo que la lista. */
  const sinFiltros = !busqueda.trim() && formato === "todos" && !soloConFoto;

  /*
    DOS PANTALLAS EN UNA, Y HAY QUE ELEGIR UNA (18/10/2026).

    Medido en el telefono, entrando como dueño con siete sedes: arriba el panel de "mis canchas" con
    su boton dorado, y ABAJO —en la misma pantalla, sin ningun corte— el buscador del directorio, los
    filtros, el boton de ubicacion, siete tarjetas publicas, y al final otras tres tarjetas que
    repetian "Buscar canchas / Registrar sede / Gestionar". Cuatro llamadas a la accion distintas y
    dos publicos distintos (el que busca cancha y el que las administra) mezclados en un solo scroll.

    El dueno tocaba "Gestionar mi cancha" y volvia a la misma pantalla donde el buscador seguia
    esperandolo: no habia forma de saber si estaba administrando o buscando.

    Ahora la pantalla tiene un modo, y se ve uno solo. El dueno entra en "Mis canchas"; el que no
    tiene ninguna, en "Directorio". El modo elegido manda sobre el default, pero el default se calcula
    -no se guarda- para que la llegada de las canchas del usuario no lo deje en la pantalla equivocada.
  */
  /*
    EL MAPA TIENE SU PROPIA LISTA, Y ES MAS GRANDE QUE LA DE LA PANTALLA (18/10/2026).

    La pantalla trae 200 canchas (600 con sesion) porque todo eso viaja junto con el resto de la app.
    Con miles publicadas, el mapa mostraba siempre las mismas primeras doscientas. Esto pide, solo
    cuando se abre el mapa, un listado liviano -id, nombre, slug y coordenadas- que puede tener miles:
    el resto de los datos no se necesita para dibujar un punto.

    Si alguien esta filtrando, manda el filtro: el mapa tiene que mostrar lo mismo que la lista.
  */


  const [modoElegido, setModoElegido] = useState<"mio" | "directorio" | null>(null);
  const modo = modoElegido ?? (misCanchas.length ? "mio" : "directorio");

  /*
    LA UBICACION SE TOMA SOLA, SI YA LA DIERON (19/10/2026).

    El boton "Usar mi ubicacion" obligaba a un paso que la persona ya habia resuelto: si el permiso
    esta concedido, no hay nada que preguntar ni que tocar. Al entrar al directorio se pide la
    posicion en silencio y la lista queda ordenada por distancia.

    Solo se hace si el permiso YA esta dado: preguntar por un permiso que nadie pidio, al abrir la
    pantalla, es la clase de cosa que hace que la gente cierre la app. Si todavia no lo dieron, queda
    el boton de siempre, con su motivo escrito al lado.

    Se intenta una sola vez por sesion de pantalla: si falla, no se reintenta en cada render.
  */
  const ubicacionYaPedida = useRef(false);
  useEffect(() => {
    if (venueLocation || modo !== "directorio" || ubicacionYaPedida.current) return;
    ubicacionYaPedida.current = true;
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((estado) => {
        if (estado.state === "granted") onRequestLocation();
      })
      .catch(() => undefined);
  }, [modo, onRequestLocation, venueLocation]);

  /*
   * EL BOTON TIENE QUE ACUSAR RECIBO.
   *
   * Medido en el telefono (S23 FE): al tocar "Usar mi ubicacion" la pantalla no cambiaba NADA durante
   * casi dos segundos —el boton seguia diciendo "Usar mi ubicacion", como si el toque no hubiera
   * entrado— y despues saltaba de golpe al estado ordenado. El usuario lo describio como que "clasea"
   * y "vuelve a la huella anterior". No era una falla tecnica: era un boton mudo. Pedir el GPS tarda,
   * y sin señal de que algo esta pasando, la espera se lee como que se rompio.
   *
   * Ahora el boton se deshabilita, dice "Ubicando..." y gira mientras se resuelve. Se apaga solo
   * cuando llega la ubicacion. Y hay un tope de 15 segundos para que, si la persona rechaza el permiso
   * o el GPS no contesta, el boton no quede trabado para siempre y se pueda volver a intentar.
   */
  const [ubicando, setUbicando] = useState(false);
  useEffect(() => {
    if (venueLocation) {
      setUbicando(false);
      return;
    }
    if (!ubicando) return;
    const tope = window.setTimeout(() => setUbicando(false), 15000);
    return () => window.clearTimeout(tope);
  }, [ubicando, venueLocation]);

  /*
   * LA FILA DE FORMATOS ES EL CATALOGO, Y EL NUMERO DICE A QUE LLEVA.
   *
   * Antes la fila listaba solo los formatos que ya tenian alguna cancha cargada. Con cuatro sedes eso
   * es casi nada, y la pantalla parecia ofrecer menos de lo que ofrece: si Fulbito organiza 5, 7 y 11,
   * la fila tiene que decir 5, 7 y 11. Es la misma decision que ya se tomo en el directorio de
   * profesores, que es el que resolvio esto primero.
   *
   * El numero se muestra SOLO donde hay algo: un "11 vs 11  0" desanima antes de que el estado vacio
   * tenga la chance de explicar que todavia se puede sumar una cancha. Y si alguien toca la puerta sin
   * oferta, el estado vacio que ya existe lo dice con palabras y ofrece la salida.
   */
  const FORMATOS: FieldMode[] = ["5v5", "7v7", "11v11"];
  const canchasPorFormato = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const venue of nearbyVenues) {
      /* El mismo ayudante que usa la tarjeta para dibujar sus chips, y no `venue.field_modes` pelado:
         las sedes cargadas antes de que existiera esa columna guardan el formato en `surface`, y contar
         solo `field_modes` daria "0 vs 0" al lado de una tarjeta que dice "5 vs 5". */
      for (const modo of venueSurfacesFromStored(venue.field_modes, venue.surface)) {
        cuenta.set(modo, (cuenta.get(modo) ?? 0) + 1);
      }
    }
    return cuenta;
  }, [nearbyVenues]);

  /* Cuantas tienen foto. La cuenta se hace sobre TODAS las sedes de la zona, nunca sobre las ya
     filtradas: un filtro que se cuenta a si mismo siempre da el numero que uno quiere ver, y deja de
     decir cuanto hay. */
  const canchasConFoto = useMemo(
    () => nearbyVenues.filter((venue) => Boolean(venueHeroImage(venue))).length,
    [nearbyVenues]
  );

  /*
   * LO QUE LA PANTALLA PROPONE MIENTRAS SE ESCRIBE.
   *
   * Misma idea que en profesores y por el mismo motivo: no adivina por estadistica, propone solo
   * nombres y barrios que EXISTEN en el directorio. Asi el que escribe no termina nunca en "sin
   * resultados", y cada sugerencia lleva a algun lado. Recien desde la segunda letra: con una sola
   * coincide cualquier cosa y la lista es ruido.
   */
  const sugerencias = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (texto.length < 2) return [];
    const propuestas = new Set<string>();
    for (const venue of nearbyVenues) {
      if (venue.name.toLowerCase().includes(texto)) propuestas.add(venue.name);
      if (venue.neighborhood.toLowerCase().includes(texto)) propuestas.add(venue.neighborhood);
    }
    return [...propuestas].filter((valor) => valor.toLowerCase() !== texto).slice(0, 4);
  }, [busqueda, nearbyVenues]);


  const venuesFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    return nearbyVenues.filter((venue) => {
      if (termino) {
        const texto = `${venue.name} ${venue.neighborhood} ${venue.address ?? ""}`.toLowerCase();
        if (!texto.includes(termino)) return false;
      }
      /* POR `venueSurfacesFromStored`, QUE ES LO QUE DIBUJA LA TARJETA.
         Leer `field_modes` pelado era un defecto real: las sedes guardadas antes de que existiera esa
         columna tienen solo `surface`, asi que la tarjeta decia "5 vs 5" —la funcion cae a la columna
         vieja— y el filtro de "5 vs 5" devolvia cero. Una pantalla que ofrece filtrar por algo que
         ella misma muestra es una pantalla que se contradice. */
      if (formato !== "todos" && !venueSurfacesFromStored(venue.field_modes, venue.surface).includes(formato)) {
        return false;
      }
      if (soloConFoto && !venueHeroImage(venue)) return false;
      return true;
    });
  }, [busqueda, formato, nearbyVenues, soloConFoto]);

  const hayFiltros = Boolean(busqueda.trim()) || formato !== "todos" || soloConFoto;
  const limpiarFiltros = () => {
    setBusqueda("");
    setFormato("todos");
    setSoloConFoto(false);
  };

  /*
   * LOS FILTROS APLICADOS, A LA VISTA Y CON SU BOTON DE SACAR.
   *
   * Baymard midio que dos de cada tres buscadores dejan los filtros aplicados invisibles: el usuario
   * ve pocos resultados, no entiende por que, y se va pensando que no hay oferta. Con el resumen
   * visible y removible, cada filtro se puede deshacer de un toque, sin abrir el panel.
   */
  const filtrosAplicados: Array<{ clave: string; etiqueta: string; quitar: () => void }> = [];
  if (busqueda.trim()) {
    filtrosAplicados.push({ clave: "busqueda", etiqueta: `"${busqueda.trim()}"`, quitar: () => setBusqueda("") });
  }
  if (formato !== "todos") {
    filtrosAplicados.push({
      clave: "formato",
      etiqueta: formato.replace("v", " vs "),
      quitar: () => setFormato("todos")
    });
  }
  if (soloConFoto) {
    filtrosAplicados.push({ clave: "foto", etiqueta: "Con foto", quitar: () => setSoloConFoto(false) });
  }

  /*
   * LA VISTA: LISTA O MAPA.
   *
   * El mapa ocupaba el lugar principal y empujaba el listado abajo del pliegue: habia que scrollear
   * una pantalla entera para ver la primera cancha. La lista pasa a ser la vista principal —es la que
   * se lee, se compara y se toca— y el mapa queda como vista secundaria, a un toque.
   */
  const [vista, setVista] = useState<"lista" | "mapa">("lista");

  const [mapaCanchas, setMapaCanchas] = useState<ArenaVenue[] | null>(null);
  useEffect(() => {
    if (vista !== "mapa" || mapaCanchas) return;
    let vivo = true;
    fetch("/api/canchas-mapa")
      .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
      .then((datos) => {
        if (!vivo) return;
        const lista = Array.isArray(datos?.venues) ? datos.venues : [];
        setMapaCanchas(lista as ArenaVenue[]);
      })
      .catch(() => {
        if (vivo) setMapaCanchas(null);
      });
    return () => {
      vivo = false;
    };
  }, [vista, mapaCanchas]);

  /*
   * EL ORDEN POR DEFECTO ES LA CERCANIA.
   *
   * Los datos ya venian ordenados de mas cerca a mas lejos: `canchasPorCercania` filtra hasta el radio y
   * ordena por distancia. Pero la pantalla no lo decia, y esa era la diferencia entre "se puede ordenar
   * por cercania" y "la lista ES por cercania".
   *
   * El estado inicial era "relevancia", asi que el control mostraba "Más cerca" APAGADO y "Más barata"
   * tambien: el usuario leia una lista ordenada y no tenia como saber por que estaba en ese orden. Un
   * orden que no se ve no es una decision del usuario, es una casualidad.
   *
   * El efecto cubre el caso de que la ubicacion llegue DESPUES de montar la pantalla (que es lo normal:
   * el permiso se pide y se concede con la pantalla ya abierta). Sin el, la lista se ordenaba por
   * cercania y el control seguia sin marcar nada.
   */
  const [orden, setOrden] = useState<"relevancia" | "distancia" | "precio">(
    venueLocation ? "distancia" : "relevancia"
  );

  useEffect(() => {
    if (!venueLocation) return;
    setOrden((actual) => (actual === "relevancia" ? "distancia" : actual));
  }, [venueLocation]);

  /* La distancia se calcula una vez y se muestra en cada tarjeta: sin ella, "cerca" no significa nada. */
  const conDistancia = useMemo(
    () =>
      venuesFiltradas.map((venue) => ({
        distancia:
          venueLocation && hasVenueCoordinates(venue) ? distanceKm(venueLocation, venue) : null,
        venue
      })),
    [venueLocation, venuesFiltradas]
  );

  const venuesOrdenadas = useMemo(() => {
    const lista = [...conDistancia];
    if (orden === "distancia") {
      lista.sort((a, b) => (a.distancia ?? Number.POSITIVE_INFINITY) - (b.distancia ?? Number.POSITIVE_INFINITY));
    } else if (orden === "precio") {
      lista.sort(
        (a, b) =>
          (a.venue.price_per_hour ?? Number.POSITIVE_INFINITY) -
          (b.venue.price_per_hour ?? Number.POSITIVE_INFINITY)
      );
    }
    return lista;
  }, [conDistancia, orden]);

  /*
   * LAS SIN UBICACION VAN AL FINAL, EN UN BLOQUE ROTULADO. NUNCA ESCONDIDAS.
   *
   * Antes desaparecian del directorio (ver el arreglo en `lib/arena-data.ts`). Ahora aparecen, pero
   * separadas: mezclarlas con las que tienen distancia rompe la lectura —no se puede comparar "a 2 km"
   * con "no sabemos donde queda"— y esconderlas deja al dueño sin entender por que su cancha no se ve.
   */
  /*
   * ============================================================================
   * LA PANTALLA NO PUEDE CRECER CON LA CANTIDAD DE CANCHAS.
   * ============================================================================
   *
   * Este es el punto que faltaba. Dibujar la lista entera funciona con 3 canchas y es inservible con
   * 1.000: el telefono arma 1.000 tarjetas, la memoria se llena, el scroll se vuelve eterno y llegar al
   * pie de la pantalla —donde esta "sumar mi cancha"— deja de ser posible en la practica.
   *
   * SE MUESTRA DE A TANDAS, PORQUE EL PROBLEMA ES EL ALTO, NO SOLO EL PESO.
   *
   * Se podria dibujar todo pero "virtualizar" (dibujar solo lo visible). Eso arregla la memoria y NO
   * arregla el otro problema: la pantalla seguiria midiendo 200.000 px de alto, la barra de scroll
   * seguiria siendo inutil y el usuario seguiria sin poder llegar al final. La tanda corta la pantalla
   * de verdad.
   *
   * 24 ES EL TAMANO DE LA TANDA, y no es un numero al azar: un telefono muestra entre 3 y 5 tarjetas
   * por pantalla, asi que 24 son entre 5 y 8 pantallas —lo suficiente para que "no encontre lo que
   * buscaba" sea una conclusion, y lo bastante corto para que la barra de scroll siga significando
   * algo.
   *
   * El boton dice cuantas quedan ("Mostrar 24 más de 976"). Un "Ver mas" pelado obliga a adivinar si
   * falta poco o muchisimo, y sin el numero no hay forma de decidir si conviene seguir bajando o
   * cambiar el filtro.
   */
  const POR_PAGINA = 24;
  const [pagina, setPagina] = useState(1);

  /* Al cambiar cualquier filtro se vuelve a la PRIMERA hoja: si no, alguien filtra estando en la hoja
     5 y queda mirando el final de una lista que ya no es la suya, pensando que no hay resultados. */
  useEffect(() => {
    setPagina(1);
  }, [busqueda, formato, orden, soloConFoto]);

  const totalPaginas = Math.max(1, Math.ceil(venuesOrdenadas.length / POR_PAGINA));
  /* Se recorta contra el total real: si el filtro deja menos hojas que la que se estaba mirando, la
     hoja actual no puede quedar apuntando a la nada. */
  const paginaActual = Math.min(Math.max(1, pagina), totalPaginas);
  const venuesPagina = venuesOrdenadas.slice(
    (paginaActual - 1) * POR_PAGINA,
    paginaActual * POR_PAGINA
  );
  const listaRef = useRef<HTMLDivElement | null>(null);
  const irAPagina = (destino: number) => {
    setPagina(Math.min(Math.max(1, destino), totalPaginas));
    /* Se sube al principio de la lista: sin esto, cambiar de hoja deja al usuario al final de la nueva
       y parece que no paso nada. */
    listaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const venuesConDistancia = venuesPagina.filter((item) => item.distancia !== null);
  /*
   * "SIN UBICACION" Y "SIN DISTANCIA" ERAN LA MISMA COSA, Y NO LO SON (16/10/2026).
   *
   * DEFECTO MEDIDO EN EL TELEFONO: se creo "Cancha Circuito ADB" con el pin tomado
   * (latitude -31.310046, longitude -64.275428, guardadas en la base) y el directorio la mostro
   * bajo el rotulo "Sin ubicación cargada", mientras el panel del dueño decia "Pin en el mapa:
   * Listo". Dos pantallas contradiciendose sobre el mismo dato.
   *
   * La causa no era el dato sino la clasificacion: `distancia` es null en DOS casos distintos —
   * (a) la cancha no tiene coordenadas, o (b) las tiene pero nadie compartio SU ubicacion, asi que
   * no hay desde donde medir. Los dos caian en el mismo rotulo, y el rotulo solo era cierto para (a).
   *
   * Ahora se separan: el rotulo de "sin ubicacion" queda para las que de verdad no tienen
   * coordenadas, y las que si las tienen se listan sin distancia y con su propio texto. Asi el
   * dueño no lee que su cancha no tiene ubicacion cuando la tiene.
   */
  const venuesSinCoordenadas = venuesPagina.filter((item) => !hasVenueCoordinates(item.venue));
  const venuesSinDistancia = venuesPagina.filter(
    (item) => item.distancia === null && hasVenueCoordinates(item.venue)
  );

  /*
    CON UNA CANCHA ABIERTA, EL DIRECTORIO NO SE REPITE ABAJO.

    Antes la cancha que estabas mirando volvia a aparecer en la lista de abajo, con la misma foto
    grande: la persona ya eligio, y verla otra vez ocupa media pantalla sin aportar nada. Ahora,
    mientras hay una ficha abierta, abajo va SOLO el resto —chico y al costado— con el rotulo
    "Otras canchas cercanas". La que estas mirando no se repite nunca.
  */
  const otrasCanchas = selectedVenue
    ? venuesPagina.filter((item) => item.venue.id !== selectedVenue.id).slice(0, 8)
    : [];

  const distanciaDe = (km: number | null) => {
    if (km === null) return null;
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace(".", ",")} km`;
  };

  return (
    <div className="venues-screen-flow">
      {/*
        EL TITULO TIENE QUE HABLARLE A QUIEN ESTA MIRANDO.

        "Encontrá dónde jugar — Buscá por barrio, mirá el precio y escribile a la cancha por WhatsApp"
        es la promesa del directorio, y esta bien para quien viene a buscar cancha. Pero el dueno que
        entra con siete sedes no viene a eso: viene a ver como estan sus canchas. Mostrarle el cartel
        del directorio arriba de su propio panel es decirle que entro al lugar equivocado.
      */}
      {/*
        EL TITULO SIGUE AL MODO, NO A SI TENES SEDES (18/10/2026).

        Estaba atado a `misCanchas.length`, asi que al pasar a Directorio el titulo seguia diciendo
        "Mis canchas" arriba del buscador: la pantalla se contradecia a si misma. Ahora dice lo que
        la pantalla esta mostrando en ese momento.
      */}
      {modo === "mio" ? (
        <header className="venues-owner-hero">
          <span>Canchas</span>
          <h1>Mis canchas</h1>
          <p>Cómo se ven, qué les falta y cómo se administran.</p>
        </header>
      ) : (
        <VenuesPitchHero />
      )}

      {/*
        EL INTERRUPTOR DE MODO. Existe solo si hay algo que interrumpir: quien no tiene canchas no
        necesita elegir entre "mis canchas" y "directorio", porque solo hay una.
      */}
      {misCanchas.length ? (
        <div aria-label="Qué querés ver" className="venues-mode" role="group">
          <button
            aria-pressed={modo === "mio"}
            className={modo === "mio" ? "is-active" : ""}
            onClick={() => setModoElegido("mio")}
            type="button"
          >
            Mis canchas <span>{misCanchas.length}</span>
          </button>
          <button
            aria-pressed={modo === "directorio"}
            className={modo === "directorio" ? "is-active" : ""}
            onClick={() => setModoElegido("directorio")}
            type="button"
          >
            Directorio
          </button>
        </div>
      ) : null}

      {/*
        MI CANCHA, ARRIBA DE TODO Y ANTES DEL BUSCADOR.
        Quien administra una sede entra a esta pantalla a administrarla, no a buscarla: poner su panel
        despues de la lista lo obliga a atravesar su propio directorio para llegar a su propia cancha.
        Va arriba, es lo primero que ve, y cada fila lleva al panel de gestion (`/mis-canchas`), que es
        donde se cambia la foto, el precio, el horario y el WhatsApp. Mismo criterio que "Mi perfil" en
        profesores, que aparece cuando ya estas anotado y no antes.
      */}
      {misCanchas.length && modo === "mio" ? (
        <section aria-label="Mis canchas" className="venue-owner-bar">
          <header className="venue-owner-bar__head">
            {/* Decia "MI CANCHA" con siete canchas abajo. El singular en el titulo hace dudar de si
                el panel es de una o de todas. */}
            {/*
              El rotulo decia "MIS CANCHAS" y el titulo de la pantalla -tres lineas arriba- tambien.
              Repetir el mismo titulo en dos tamanos no ordena nada: el rotulo tiene que decir QUE
              es esta lista, no como se llama la pantalla.
            */}
            <span>Tus sedes</span>
            <strong>
              {misCanchas.length === 1 ? misCanchas[0].name : `${misCanchas.length} canchas a tu nombre`}
            </strong>
          </header>

          {misCanchas.length === 1 ? (() => {
            const venue = misCanchas[0];
            const foto = venue.cover_url ?? venue.hero_url ?? venue.card_url ?? venue.gallery_urls?.[0] ?? null;
            const fotos = venue.gallery_urls?.length || (foto ? 1 : 0);
            const chequeos = [
              Boolean(venue.name),
              Boolean(venueAddressLine(venue)),
              hasVenueCoordinates(venue),
              Boolean(venue.price_per_hour),
              fotos > 0
            ];
            const completo = Math.round((chequeos.filter(Boolean).length / chequeos.length) * 100);

            /*
              COMPARTIR ES HERRAMIENTA DEL DUENO, NO UN BOTON DE LA APP.

              El dueno ya publica su cancha en su estado y en sus historias. Si le damos la placa
              armada, la usa; y en el pie de esa placa viaja nuestro dominio. Preferimos prestarle
              la herramienta antes que pedirle que nos mencione.
            */
            async function compartir() {
              const url = `${window.location.origin}/v/${venue.slug}`;
              try {
                if (navigator.share) {
                  await navigator.share({ title: venue.name, text: "Mirá mi cancha en Fulbito Arena", url });
                  return;
                }
                // Sin hoja de compartir (escritorio), al menos queda el enlace copiado.
                await navigator.clipboard.writeText(url);
              } catch {
                /* Cancelar el menu del sistema no es un error. */
              }
            }

            /*
              LA SEDE COMO ESCAPARATE, NO COMO FILA DE LISTA.

              El dueno entra aca a mirar SU cancha. Una fila con dos iniciales en un circulo no le
              devuelve nada: no ve la foto que subio, no ve si la ficha esta completa y no ve su
              cancha "viva". Con una sola sede, la pantalla se permite mostrarla grande, con la misma
              foto que ve el jugador, el estado real y cuanto le falta.
            */
            return (
              <>
              <button className="venue-owner-hero" onClick={onManageVenues} type="button">
                <span className="venue-owner-hero__media">
                  {foto ? (
                    <>
                      <img alt="" aria-hidden="true" className="venue-owner-hero__fondo" src={foto} />
                      <img alt="" className="venue-owner-hero__foto" src={foto} />
                    </>
                  ) : (
                    <span className="venue-owner-hero__vacio">Todavía no subiste una foto</span>
                  )}
                  <span className="venue-owner-hero__badges">
                    {venueIsPro(venue) ? <i className="is-pro">PRO</i> : null}
                    <i>{fotos}/3 fotos</i>
                  </span>
                </span>

                <span className="venue-owner-hero__body">
                  <small>
                    {venueIsPro(venue) ? "Cancha partner" : "Sede publicada"}
                    {" · "}
                    {venue.status === "verified" ? "Verificada" : "En revisión"}
                  </small>
                  <strong>{venue.name}</strong>
                  <em>{hasVenueCoordinates(venue) ? venueAddressLine(venue) : "Falta la ubicación en el mapa"}</em>

                  <span className="venue-owner-hero__progress">
                    <span className="venue-owner-hero__track">
                      <span style={{ width: `${completo}%` }} />
                    </span>
                    <b>{completo}%</b>
                    <span>de la ficha</span>
                  </span>

                  <span className="venue-owner-hero__cta">
                    Gestionar mi cancha
                    <ChevronRight size={17} />
                  </span>
                </span>
              </button>

              <div className="venue-owner-share">
                <a className="venue-owner-share__btn" download href={`/v/${venue.slug}/placa`}>
                  <Download size={15} />
                  Vertical
                </a>
                <a className="venue-owner-share__btn" download href={`/v/${venue.slug}/placa-cuadrada`}>
                  <Download size={15} />
                  Cuadrada
                </a>
                <button className="venue-owner-share__btn" onClick={() => void compartir()} type="button">
                  <Share2 size={15} />
                  Compartir
                </button>
              </div>
              </>
            );
          })() : (
          <>
          <div className="venue-owner-bar__rows">
            {misCanchas.slice(0, 5).map((venue) => (
              <button className="venue-owner-row" key={venue.id} onClick={onManageVenues} type="button">
                <span aria-hidden="true" className="venue-owner-row__crest">
                  {venue.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="venue-owner-row__text">
                  <strong>{venue.name}</strong>
                  {/* El estado REAL, no un adorno: es lo que el dueño viene a ver. Si falta la
                      ubicacion, se dice, porque es la causa de que su cancha no aparezca en el mapa. */}
                  <small>
                    {venueIsPro(venue) ? "Cancha partner" : "Sede publicada"}
                    {" · "}
                    {hasVenueCoordinates(venue) ? venueAddressLine(venue) : "falta la ubicación"}
                  </small>
                </span>
                <span className="venue-owner-row__state">
                  {venue.status === "verified" ? "Verificada" : "En revisión"}
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
            {/*
              "Y 4 más, todas en el mismo panel" era texto muerto: decia que habia mas y no dejaba
              ir a verlas. Ahora es la puerta a las que no entran arriba.
            */}
            {misCanchas.length > 5 ? (
              <button className="venue-owner-bar__more" onClick={onManageVenues} type="button">
                Ver las {misCanchas.length - 5} que faltan
                <ChevronRight size={15} />
              </button>
            ) : null}
          </div>

          {/*
            DOS PUERTAS A LO MISMO ES UNA PUERTA DE MAS. "Sumar una cancha" aca arriba y el panel
            "Registrar una cancha" tres bloques mas abajo abren el mismo alta: en la captura se
            veian los dos, uno debajo del otro. Se queda el panel, que ademas explica los pasos.
          */}
          <button className="venue-owner-bar__cta" onClick={onManageVenues} type="button">
            Gestionar mis canchas
          </button>
          </>
          )}
        </section>
      ) : null}

      {/*
        EL BUSCADOR VA PRIMERO, ANTES DE TODO LO DEMAS.

        Baymard: en una pantalla de directorio, buscar es lo primero que se hace, y tenerlo abajo obliga
        a recorrer la pantalla antes de poder pedir lo que se vino a buscar. Con 3 canchas no se nota;
        con 300 decide si la pantalla sirve.

        Y lleva BOTON de buscar ademas de la tecla del teclado: en el celular mucha gente no asocia el
        "intro" del teclado con buscar y se queda esperando sin tocar nada. El boton dice que se puede
        hacer, con el dedo.
      */}
      {/*
        EL DIRECTORIO, COMPLETO, SOLO EN SU MODO (18/10/2026).

        Todo lo que sigue —buscador, filtros, ubicacion, lista, mapa— es la pantalla de quien busca
        cancha. Estaba pegado abajo del panel del dueno, en el mismo scroll, y por eso "Gestionar mi
        cancha" devolvia a una pantalla donde el buscador seguia ahi. Ahora se ve uno u otro.
      */}
      {modo === "directorio" ? (
        <>
      {nearbyVenues.length > 1 ? (
        <section aria-label="Buscar y filtrar canchas" className="venue-filters">
          <form
            className="venue-filters__buscador"
            onSubmit={(event) => {
              event.preventDefault();
              setVista("lista");
            }}
          >
            <Search size={16} />
            <input
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Barrio, nombre o dirección"
              type="search"
              value={busqueda}
            />
            {busqueda ? (
              <button aria-label="Borrar la busqueda" onClick={() => setBusqueda("")} type="button">
                <X size={15} />
              </button>
            ) : null}
            <button className="venue-filters__submit" type="submit">
              Buscar
            </button>
          </form>

          {/* Lo que existe y coincide con lo que se esta escribiendo. Tocar una completa el buscador
              con una palabra que ya se sabe que devuelve resultados. */}
          {sugerencias.length ? (
            <div aria-label="Sugerencias" className="venue-filters__sugerencias" role="group">
              {sugerencias.map((valor) => (
                <button key={valor} onClick={() => setBusqueda(valor)} type="button">
                  {valor}
                </button>
              ))}
            </div>
          ) : null}

          <div className="venue-filters__chips">
            {FORMATOS.map((modo) => {
              const cuantas = canchasPorFormato.get(modo) ?? 0;
              return (
                <button
                  className={formato === modo ? "is-active" : ""}
                  key={modo}
                  onClick={() => setFormato(formato === modo ? "todos" : modo)}
                  type="button"
                >
                  {modo.replace("v", " vs ")}
                  {cuantas ? <span className="venue-filters__chip-n">{cuantas}</span> : null}
                </button>
              );
            })}
            <button
              className={soloConFoto ? "is-active" : ""}
              onClick={() => setSoloConFoto((current) => !current)}
              type="button"
            >
              Con foto
              {canchasConFoto ? <span className="venue-filters__chip-n">{canchasConFoto}</span> : null}
            </button>
          </div>

          {/*
            LO QUE ESTA FILTRADO, DICHO EN VOZ ALTA Y CON SU BOTON DE SACAR.

            Dos de cada tres buscadores dejan los filtros invisibles, y el usuario ve pocos resultados
            sin entender por que: se va pensando que no hay oferta, cuando en realidad se filtro el
            mismo. Con el resumen a la vista, cada filtro se saca de un toque, sin abrir nada.
          */}
          {filtrosAplicados.length ? (
            <div className="venue-filters__aplicados">
              <span>Filtrando por</span>
              {filtrosAplicados.map((filtro) => (
                <button key={filtro.clave} onClick={filtro.quitar} type="button">
                  {filtro.etiqueta}
                  <X size={13} />
                </button>
              ))}
              <button className="venue-filters__limpiar" onClick={limpiarFiltros} type="button">
                Limpiar todo
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {/*
        LOS RESULTADOS. LA LISTA ES LA VISTA PRINCIPAL; EL MAPA, LA SECUNDARIA.

        Antes el mapa ocupaba el lugar de arriba y empujaba el listado mas alla del pliegue: habia que
        scrollear una pantalla entera antes de ver la primera cancha. Un mapa no se puede leer rapido
        —no dice precio, ni horario, ni telefono— asi que sirve para UBICARSE, no para ELEGIR. La lista
        si se lee, se compara y se toca, y por eso va primero; el mapa queda a un toque.
      */}
      <section className="venues-marketplace" ref={listaRef}>
        {/*
          UNA LINEA, NO TRES BOTONES (18/10/2026).

          El selector de 10/25/50 era una decision que nadie pidio: si la persona ya dio permiso de
          ubicacion, la app tiene que usarla. Elegir radio es trabajo que se le pasa al usuario para
          que la app haga menos.

          Ahora, con ubicacion, se muestra una sola linea que dice donde esta parado -"Cerca tuyo,
          7 canchas"- y la lista ya viene ordenada por distancia. Nada que tocar.
        */}
        {venueLocation ? (
          <p className="venue-near">
            <LocateFixed size={14} />
            Cerca tuyo · {nearbyVenues.length} {nearbyVenues.length === 1 ? "cancha" : "canchas"}
          </p>
        ) : null}



        <header className="venue-results-head">
          <div>
            {/* El conteo SIEMPRE visible: sin el, no se sabe si hay 3 canchas o 300, ni si el filtro
                dejo una sola. Y la hoja en la que se esta: sin eso, 24 filas parecen todo lo que hay. */}
            <strong>
              {venuesFiltradas.length === 1 ? "1 cancha" : `${venuesFiltradas.length} canchas`}
            </strong>
            <small>
              {/* El radio, dicho con su numero y no con un "cerca" que no significa nada: es la promesa
                  que hace la pantalla, y tiene que estar donde se lee, no solo en el pie. */}
              {hayFiltros
                ? `de ${nearbyVenues.length} · con filtros`
                : venueLocation
                  ? `a menos de ${RADIO_CERCANIA_KM} km, de la más cercana a la más lejana`
                  : "activá tu zona para ver las distancias"}
              {totalPaginas > 1 ? ` · página ${paginaActual} de ${totalPaginas}` : ""}
            </small>
          </div>
          <div aria-label="Como ver los resultados" className="venue-view-switch" role="group">
            <button
              aria-pressed={vista === "lista"}
              className={vista === "lista" ? "is-active" : ""}
              onClick={() => setVista("lista")}
              type="button"
            >
              Lista
            </button>
            <button
              aria-pressed={vista === "mapa"}
              className={vista === "mapa" ? "is-active" : ""}
              onClick={() => setVista("mapa")}
              type="button"
            >
              <MapPinned size={15} />
              Mapa
            </button>
          </div>
        </header>

        {vista === "lista" && venueLocation && venuesFiltradas.length > 1 ? (
          <div aria-label="Ordenar resultados" className="venue-sort" role="group">
            <span>Ordenar:</span>
            {(["distancia", "precio"] as const).map((clave) => (
              <button
                aria-pressed={orden === clave}
                className={orden === clave ? "is-active" : ""}
                key={clave}
                onClick={() => setOrden(clave)}
                type="button"
              >
                {clave === "distancia" ? "Más cerca" : "Más barata"}
              </button>
            ))}
          </div>
        ) : null}

        {venuesFiltradas.length ? (
          <>
            {vista === "mapa" ? (
              <>
                <VenueMap
                  onSelectVenue={onPreviewVenue}
                  selectedVenueId={activeVenueId}
                  userLocation={venueLocation}
                  venues={venuesFiltradas}
                />
                {previewVenue ? (
                  <VenueMapPreview
                    onClose={onClearVenuePreview}
                    onOpen={() => onOpenVenue(previewVenue.id)}
                    venue={previewVenue}
                  />
                ) : null}
              </>
            ) : (
              <>
                {selectedVenue ? (
                  <>
                    <VenueSpotlight venue={selectedVenue} />
                    {otrasCanchas.length ? (
                      <section aria-label="Otras canchas cercanas" className="venue-stack">
                        <header>
                          <strong>Otras canchas cercanas</strong>
                        </header>
                        <VenueRail compact label="Otras canchas cercanas">
                          {otrasCanchas.map((item) => (
                            <VenueRow
                              distancia={distanciaDe(item.distancia)}
                              key={item.venue.id}
                              onOpen={() => onOpenVenue(item.venue.id)}
                              venue={item.venue}
                            />
                          ))}
                        </VenueRail>
                      </section>
                    ) : null}
                  </>
                ) : (
                  <>
                {venuesConDistancia.length ? (
                  <section aria-label="Canchas cerca" className="venue-stack">
                    <VenueRail label="Canchas cerca">
                      {venuesConDistancia.map((item) => (
                        <VenueRow
                          distancia={distanciaDe(item.distancia)}
                          key={item.venue.id}
                          onOpen={() => onOpenVenue(item.venue.id)}
                          venue={item.venue}
                        />
                      ))}
                    </VenueRail>
                  </section>
                ) : null}
                {/*
                  TIENEN UBICACION, PERO NO HAY DESDE DONDE MEDIR.

                  No es un defecto de la cancha: es que el usuario todavia no compartio su ubicacion.
                  Se listan sin distancia y se dice por que. Antes caian en "Sin ubicación cargada",
                  que era falso y le hacia creer al dueño que su pin no se habia guardado.
                */}
                {venuesSinDistancia.length ? (
                  <section aria-label="Canchas sin distancia calculada" className="venue-stack">
                    <header>
                      <MapPinOff size={16} />
                      <div>
                        <strong>Sin distancia</strong>
                        <span>Estas sedes tienen ubicación cargada. Compartí tu ubicación para ver a qué distancia están.</span>
                      </div>
                    </header>
                    <VenueRail label="Canchas sin distancia calculada">
                      {venuesSinDistancia.map((item) => (
                        <VenueRow key={item.venue.id} onOpen={() => onOpenVenue(item.venue.id)} venue={item.venue} />
                      ))}
                    </VenueRail>
                  </section>
                ) : null}

                {/*
                  LAS QUE DE VERDAD NO TIENEN UBICACION, AL FINAL Y CON SU PROPIO ROTULO.
                  No se mezclan con las que tienen distancia —no se puede comparar "a 2 km" con "no
                  sabemos donde queda"— y no se esconden: el dueño que todavia no cargo la direccion
                  tiene que poder ver que su cancha esta, y entender por que no aparece en el mapa.
                */}
                {venuesSinCoordenadas.length ? (
                  <section aria-label="Canchas sin ubicacion cargada" className="venue-stack venue-stack--sin-ubicar">
                    <header>
                      <MapPinOff size={16} />
                      <div>
                        <strong>Sin ubicación cargada</strong>
                        <span>Estas sedes están publicadas, pero todavía no cargaron dónde quedan.</span>
                      </div>
                    </header>
                    <VenueRail label="Canchas sin ubicación cargada">
                      {venuesSinCoordenadas.map((item) => (
                        <VenueRow key={item.venue.id} onOpen={() => onOpenVenue(item.venue.id)} venue={item.venue} />
                      ))}
                    </VenueRail>
                  </section>
                ) : null}
                  </>
                )}

                {/*
                  EL PAGINADOR. SE DICE EN QUE HOJA SE ESTA.

                  Sin el numero de hoja, 24 filas parecen todo lo que hay y nadie se entera de que abajo
                  queda mas gente: es el defecto que el directorio de profesores ya habia documentado al
                  arreglarlo, y esta es la misma idea.

                  Va DESPUES de la lista y no antes: primero se mira lo que hay, y recien cuando se
                  termino de mirar aparece el "y hay mas".
                */}
                {!selectedVenue && totalPaginas > 1 ? (
                  <nav aria-label="Páginas del directorio" className="venue-pager">
                    <button
                      aria-label="Página anterior"
                      className="venue-pager__flecha"
                      disabled={paginaActual === 1}
                      onClick={() => irAPagina(paginaActual - 1)}
                      type="button"
                    >
                      <ArrowLeft size={16} />
                    </button>
                    {paginasVisibles(paginaActual, totalPaginas).map((numero, indice) =>
                      numero === "puntos" ? (
                        <span className="venue-pager__puntos" key={`puntos-${indice}`}>
                          …
                        </span>
                      ) : (
                        <button
                          aria-current={numero === paginaActual ? "page" : undefined}
                          className={numero === paginaActual ? "venue-pager__numero is-on" : "venue-pager__numero"}
                          key={numero}
                          onClick={() => irAPagina(numero)}
                          type="button"
                        >
                          {numero}
                        </button>
                      )
                    )}
                    <button
                      aria-label="Página siguiente"
                      className="venue-pager__flecha"
                      disabled={paginaActual === totalPaginas}
                      onClick={() => irAPagina(paginaActual + 1)}
                      type="button"
                    >
                      <ArrowRight size={16} />
                    </button>
                  </nav>
                ) : null}
              </>
            )}
          </>
        ) : hayFiltros && nearbyVenues.length ? (
          /* Hay canchas, pero ninguna cumple el filtro. Se dice ESO, con la salida a mano: un "no hay
             canchas registradas" a secas haria pensar que el barrio esta vacio, cuando lo que pasa es
             que el filtro quedo mas chico que la oferta. */
          <section className="empty-arena-state">
            <span><Search /></span>
            <div>
              <strong>Ninguna cancha coincide</strong>
              <p>Hay {nearbyVenues.length} sedes cargadas, pero ninguna cumple lo que pediste.</p>
              <button onClick={limpiarFiltros} type="button">Limpiar filtros</button>
              {/* Reencuadre, no callejon sin salida: si el filtro no encontro nada y hay pocas
                  canchas, la salida no es insistir con el filtro, es sumar oferta. Y es justo el
                  momento en que alguien que tiene una cancha piensa "aca falta la mia". */}
              <button className="empty-arena-state__cta" onClick={onRegisterVenue} type="button">
                Sumar mi cancha
              </button>
            </div>
          </section>
        ) : (
          /*
            SIN CANCHAS NO ES UN CARTEL: ES UNA SALIDA.

            Aca habia `VenuesNearbyEmptyState`, que solo decia "No hay canchas registradas cerca" — un
            callejon sin salida, justo el patron que la investigacion de UX marca como error (Baymard:
            la pantalla de "sin resultados" tiene que reencuadrar y ofrecer una accion, no informar).

            `VenuesEmptyMapPrompt` hace lo que corresponde: explica por que esta vacio y ofrece las dos
            cosas utiles — buscar por zona, y registrar la sede propia. Y es, de paso, el momento en que
            alguien que tiene una cancha piensa "aca falta la mia".
          */
          <VenuesEmptyMapPrompt onRegisterVenue={onRegisterVenue} onUseLocation={onRequestLocation} />
        )}
      </section>
        </>
      ) : null}

      {/*
        PARA DUEÑOS DE CANCHA: TODO JUNTO, AL FINAL.

        Entre el hero y la PRIMERA cancha habia CUATRO bloques que no son la lista: el menu con sus
        pasos, el banner de fundadores y la consola con estadisticas. La persona que entra a buscar
        donde jugar tenia que atravesarlos todos antes de ver una sola cancha —en un telefono, una
        pantalla y media de scroll— y por eso la pantalla parecia no haber cambiado nunca: lo primero
        que se veia era siempre lo mismo.

        Ahora primero se busca y se ven las canchas, y esto queda despues, que es donde le sirve al
        dueño. Ningun bloque se borro: cada uno dice algo util. Dejaron de estar en el camino.
      */}
      {/*
        ESTO ES PARA QUIEN TODAVIA NO TIENE CANCHA. Al dueno no hay que convencerlo de publicar la
        suya -ya la tiene- ni repetirle tres tarjetas que llevan a lo mismo que su panel de arriba.
      */}
      {!misCanchas.length ? (
      <section aria-label="Para dueños de cancha" className="venues-owner-area">
        <header className="venues-owner-area__head">
          {/* A un dueño no se le pregunta si tiene una cancha: se le dice que puede cargar otra. */}
          <strong>{misCanchas.length ? "Tus canchas" : "¿Tenés una cancha?"}</strong>
          <span>
            {misCanchas.length
              ? "Cargá otra sede o gestioná las que ya tenés."
              : "Publicala gratis y recibí consultas por WhatsApp."}
          </span>
        </header>

        <VenuesMenuHub
          nearbyCount={nearbyVenues.length}
          onFindVenue={onFindVenue}
          onManageVenues={onManageVenues}
          onRegisterVenue={onRegisterVenue}
          ownedVenueCount={ownedVenueCount}
          totalVenueCount={venues.length}
        />

        {/*
          LA CONSOLA DEL DIRECTORIO.

          Antes tenia un rotulo en mayusculas ("MAPA BARRIAL") arriba de un titulo que ya decia lo mismo,
          y tres "estadisticas" que no eran las tres la misma clase de cosa: un conteo, un conteo y la
          palabra "WhatsApp". Una fila de numeros donde uno no es un numero no se lee como una tabla: se
          lee como relleno.

          Ahora son tres datos del mismo tipo —cuantas sedes hay, cuantas son partner y si la zona esta
          activa—, cada uno con su etiqueta corta, en una sola fila. Y las dos acciones van juntas: la
          que trae gente (compartir) y la que ajusta la busqueda (la zona).
        */}
        <section className="venue-discovery-console">
          <div className="venue-discovery-console__copy">
            <strong>Encontrá sede, precio y contacto sin salir de Fulbito.</strong>
            <p>{venueLocationStatus}</p>
          </div>
          <div className="venue-discovery-console__actions">
            <button onClick={onRequestLocation} type="button">
              <LocateFixed size={17} />
              {venueLocation ? "Actualizar zona" : "Activar ubicación"}
            </button>
            <button className="venue-share-directory" onClick={onShareVenues} type="button">
              <Share2 size={17} />
              Compartir canchas
            </button>
          </div>
          <div className="venue-discovery-console__stats">
            <article>
              <b>{nearbyVenues.length}</b>
              <small>sedes a 50 km</small>
            </article>
            <article>
              <b>{proVenueCount}</b>
              <small>canchas partner</small>
            </article>
            <article>
              <b>{venueLocation ? "Activa" : "Sin activar"}</b>
              <small>tu zona</small>
            </article>
          </div>
        </section>

        {/*
          ACA ESTABA EL CARTEL DE "SOLICITAR BONIFICACION".

          Decia "Cancha Pro bonificada 3 meses" y pedia que el dueño solicitara la bonificacion. Dejo de
          tener sentido cuando la regla del negocio cambio: las canchas SON bonificadas, no hay nada que
          solicitar, ni plazo que venza, ni validacion que esperar. Un cartel que pide pedir algo que ya
          esta dado confunde y hace dudar del resto de la pantalla.

          En su lugar va la linea de abajo: dice el mismo beneficio como un hecho, sin pedir nada.
        */}
        <p className="venue-owner-free-note">
          <ShieldCheck size={15} />
          Tu cancha entra con todo incluido y sin costo: fotos, precios, horarios y el mapa.
        </p>
      </section>
      ) : null}

      {fixtureShareMessage ? <p className="venue-share-message">{fixtureShareMessage}</p> : null}
      <VenuesRegisterPanel open={showVenueForm} onToggle={onToggleVenueForm} yaTieneCanchas={misCanchas.length > 0}>
        {registerForm}
      </VenuesRegisterPanel>
    </div>
  );
}
