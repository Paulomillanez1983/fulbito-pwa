"use client";

/* EL RELOJ DEL CIERRE, EN UN SOLO LUGAR Y EN EL MODULO.
   `PUENTE_MS` es lo que dura la marca pegada al lente antes del cuadro y `CIERRE_MS` lo que dura la placa.
   Se exportan -y se exporta la suma- porque el panel del aire necesita saber cuando el show TERMINO PARA
   CORTAR LA TRANSMISION, y ese dato no puede vivir escrito en dos archivos: alargar la placa en uno solo
   seria cortar la transmision en medio del cuadro, en vivo.
   Van ACA ARRIBA y no dentro de la funcion de dibujo: ahi un `export` no compila (TS1184) y el unico que
   lo dice es el typecheck, no las pruebas. */
export const PUENTE_MS = 2600;
export const CIERRE_MS = 26000;
export const CIERRE_COMPLETO_MS = PUENTE_MS + CIERRE_MS;

import { forwardRef, useCallback, useEffect, useRef } from "react";
import type { DrawReveal } from "@/components/draw-bolillero";
import { dibujarLogoDeCanal, type CanalDeFulbito } from "@/lib/canal-logos";
import { sonidoDelSorteo } from "@/lib/draw-audio";
import { armarCuadro } from "@/lib/cuadro-de-llaves";
import { dibujarPlacaDeCierre } from "@/lib/placa-de-cierre";
import { dibujarPlacaDeLlaves } from "@/lib/placa-de-llaves";
import { anunciarElCierre, anunciarElComienzo, piezasDelRelato, VOZ_APAGADA } from "@/lib/relato";
// La voz se baja ya generada desde el servidor (ver `lib/voz-servidor.ts`); mismo nombre para no
// tocar el resto del cuadro.
import { vozDelServidor as vozLocal } from "@/lib/voz-servidor";
// Solo el TIPO: `import type` se borra al compilar, asi que no arrastra three.js. La maquina de verdad
// se pide con `import()` y mucho mas abajo (ver `pedirMaquina3D`).
import type { Bolillero3D } from "@/lib/bolillero-3d";

/**
 * EL BOLILLERO. UNO SOLO, Y ES EL MISMO EN LOS DOS LADOS.
 *
 * Antes habia dos: uno 3D dentro de la app (`DrawBolillero3D`, con three.js) y otro dibujado para la
 * transmision. Dos maquinas para el mismo sorteo, y encima distintas: lo que el organizador veia en su
 * pantalla no era lo que salia al canal. Decidido: queda ESTE, que es el que se transmite.
 *
 * Por que este y no el 3D: es el que sale al aire, asi que **lo que se ve en la app es exactamente lo
 * que sale por el canal** -una sola verdad-, y ademas la app deja de arrastrar three.js en el camino
 * del inicio, que es lo que abre todo el mundo desde el telefono.
 *
 * Este componente dibuja el cuadro y nada mas. No pide camara, no pide pantalla y no lee el DOM: la
 * unica imagen que existe es la que el codigo pinta aca. Por eso se puede transmitir sin que se
 * filtre nada del telefono de nadie.
 *
 * Se expone el canvas por `ref` porque la transmision necesita capturarlo (`captureStream`): el mismo
 * cuadro que se ve es el que se manda. Lo captura un solo lugar: el control del aire. No hay una
 * segunda copia del cuadro en la pantalla.
 */

/** Un equipo del tablero: lo que se dibuja en su fila. */
type TableroEquipo = { badgeUrl?: string | null; nombre?: string; shortName: string };

/**
 * Una columna del tablero: un grupo (con sus equipos) o una llave (con su par).
 * Para los grupos, cada equipo va en su propia fila; para las llaves, los dos del par van juntos.
 */
type TableroItem = { detail?: string; equipos: TableroEquipo[]; title: string };

/** Un lugar del tablero que todavia no tiene equipo. */
const SIN_EQUIPO = /^(pendiente|libre|por sortear)$/i;

/**
 * Color estable por nombre: el mismo equipo tiene el mismo color siempre, sin guardar nada. Es lo que
 * hace legible una lista de dieciseis equipos cuando todavia no hay fotos de escudo.
 */
function colorEquipo(nombre: string) {
  let suma = 0;
  for (let i = 0; i < nombre.length; i += 1) suma = (suma * 31 + nombre.charCodeAt(i)) % 360;
  return `hsl(${suma} 58% 52%)`;
}

/**
 * LA MAQUINA DE VERDAD, PEDIDA SOLO CUANDO HACE FALTA.
 *
 * `lib/bolillero-3d.ts` se trae con `import()` -no con un import de arriba- por una razon concreta:
 * three.js pesa, y quien abre la app desde el telefono no tiene por que bajarlo para ver el inicio. El
 * pedido sale recien cuando este componente existe, o sea cuando se abre la pantalla del sorteo. Se
 * pide UNA vez por sesion: entrar y salir de la pantalla no la vuelve a bajar.
 *
 * Si el telefono no puede con WebGL -o el pedido falla-, devuelve `null` y el cuadro sigue dibujando la
 * maquina a mano. El aire NUNCA queda sin maquina: esto es un piso, no un techo.
 */
let maquina3D: Promise<Bolillero3D | null> | null = null;

function pedirMaquina3D() {
  if (!maquina3D) {
    maquina3D = import("@/lib/bolillero-3d")
      .then((modulo) => modulo.crearBolillero3D())
      .catch(() => null);
  }
  return maquina3D;
}

export const DrawMachineCanvas = forwardRef<HTMLCanvasElement, {
  /** Segundos que lleva al aire de verdad. El reloj del canal es este, no el de la pantalla. */
  aireSegundos?: number;
  /** Las bolillas que estan adentro, con el nombre que se ve en el canal. */
  bolillas: Array<{ id: string; shortName: string }>;
  /** Por que canal sale: el sello del pie lleva ESE logo. */
  canal?: CanalDeFulbito;
  /** Texto de la cinta de arriba cuando NO se esta transmitiendo ("Escenario listo", etc). */
  cinta: string;
  /** Cuenta regresiva antes de salir al aire. 0 = sin cuenta. */
  cuenta?: number;
  /** Si esta EN EL AIRE: cinta roja EN VIVO y reloj. */
  enVivo?: boolean;
  /** Si el show esta corriendo: las bolillas giran rapido y la maquina se sacude. */
  girando?: boolean;
  /** La bolilla que se acaba de sacar. */
  revelacion: DrawReveal;
  /**
   * Los lugares que ESTE torneo puede llegar a anunciar ("Zona B", "Llave 12", "local"). Salen de las
   * reglas del sorteo (ver `destinosPosibles` en lib/draw.ts): no son una lista fija, porque una liga
   * tiene un solo destino de grupo y un eliminatorio de 32 equipos tiene 16 llaves por lado.
   */
  destinos: string[];
  /** Los equipos anotados del torneo, con el nombre y el nombre corto que usa el sorteo. */
  equiposDeVoz: Array<{ nombre?: string; shortName: string }>;
  /** El tablero: los grupos (o las llaves) que se van llenando con cada bolilla. */
  tablero: TableroItem[];
  /** El nombre del torneo, arriba. */
  torneo: string;
}>(function DrawMachineCanvas(
  {
    aireSegundos = 0,
    bolillas,
    canal = "kick",
    cinta,
    cuenta = 0,
    destinos,
    enVivo = false,
    equiposDeVoz,
    girando = false,
    revelacion,
    tablero,
    torneo
  },
  ref
) {
  const cuadroRef = useRef<HTMLCanvasElement | null>(null);
  const relojRef = useRef<number | null>(null);
  const desdeRef = useRef(0);
  const sacudidaRef = useRef(0);
  const ultimaExtraccionRef = useRef(-1);
  // Los escudos ya pedidos, por direccion. El escudo es lo que hace que el tablero se vea como el de
  // un sorteo de verdad; se pide UNA vez por equipo y queda en memoria.
  const escudosRef = useRef<Map<string, HTMLImageElement>>(new Map());
  // La maquina de tres dimensiones, cuando el pedido diferido termino bien. Mientras sea `null`, el
  // cuadro dibuja la maquina a mano: no hay un solo instante sin maquina.
  const maquina3DRef = useRef<Bolillero3D | null>(null);
  // Cuando salio la bolilla que se esta mostrando: los tiempos de la puesta en escena salen de aca.
  const revelacionInicioRef = useRef(0);
  // Sonido: cual de los tiempos de la escena ya sono, y si el bolillero ya esta sonando.
  const faseSonidoRef = useRef(0);
  const bolilleroSonandoRef = useRef(false);
  const selloSonadoRef = useRef(-1);
  /*
   * EL CIERRE: CUANDO EL SORTEO TERMINA, SALE EL FIXTURE.
   *
   * `vioLaUltimaBolilla` es la parte delicada. El tablero puede estar lleno por dos motivos opuestos:
   * porque el sorteo acaba de terminar en esta pantalla, o porque el torneo YA venia sorteado y el
   * tablero se dibujo lleno desde el primer cuadro. En el segundo caso el cierre no corresponde -no
   * hubo nada que festejar, y tapar el tablero para siempre con un cartel de cierre seria un error
   * peor que no tenerlo-. Por eso el cierre solo se enciende si en ESTA pantalla salio la ultima
   * bolilla. Y una vez que se encendio no se vuelve a encender: se dibuja una vez y se va.
   */
  const vioLaUltimaBolillaRef = useRef(false);
  const cierreDesdeRef = useRef(0);

  const aireSegundosRef = useRef(aireSegundos);
  const bolillasRef = useRef(bolillas);
  const canalRef = useRef(canal);
  const cintaRef = useRef(cinta);
  const cuentaRef = useRef(cuenta);
  const enVivoRef = useRef(enVivo);
  const girandoRef = useRef(girando);
  const revelacionRef = useRef(revelacion);
  const tableroRef = useRef(tablero);
  const torneoRef = useRef(torneo);
  const destinosRef = useRef(destinos);
  const equiposDeVozRef = useRef(equiposDeVoz);
  /*
   * La "firma" de las piezas ya pedidas: los nombres de todas las piezas que el relator necesita.
   * Se vuelve a preparar SOLO cuando esa firma cambia, o sea cuando el torneo cambia de forma (se
   * anota un equipo nuevo, se pasa de 8 a 16, cambia el formato). Antes se preparaba una sola vez y
   * listo: si el torneo todavia no tenia todos los equipos anotados, los que llegaban despues se
   * quedaban sin voz propia.
   */
  const piezasPedidasRef = useRef("");
  useEffect(() => { aireSegundosRef.current = aireSegundos; }, [aireSegundos]);
  useEffect(() => { bolillasRef.current = bolillas; }, [bolillas]);
  useEffect(() => { canalRef.current = canal; }, [canal]);
  useEffect(() => { cintaRef.current = cinta; }, [cinta]);
  useEffect(() => { cuentaRef.current = cuenta; }, [cuenta]);
  useEffect(() => { enVivoRef.current = enVivo; }, [enVivo]);
  useEffect(() => { girandoRef.current = girando; }, [girando]);
  useEffect(() => { revelacionRef.current = revelacion; }, [revelacion]);
  useEffect(() => { tableroRef.current = tablero; }, [tablero]);
  useEffect(() => { torneoRef.current = torneo; }, [torneo]);
  useEffect(() => { destinosRef.current = destinos; }, [destinos]);
  useEffect(() => { equiposDeVozRef.current = equiposDeVoz; }, [equiposDeVoz]);

  /*
   * El pedido de la maquina de verdad. Se hace al montar este componente -o sea al abrir la pantalla
   * del sorteo- y no antes. Cuando llega, queda en la referencia y el bucle de dibujo la empieza a usar
   * sola: no hay que redibujar nada a mano, el proximo cuadro ya sale en tres dimensiones.
   *
   * No se apaga al desmontar a proposito: la maquina se pide una vez por sesion y se guarda arriba del
   * componente. Apagarla al salir de la pantalla obligaria a bajarla y a armarla de nuevo cada vez que
   * el organizador entra y sale, que es justo lo que no conviene en un telefono.
   */
  useEffect(() => {
    let vivo = true;
    void pedirMaquina3D().then((maquina) => {
      if (vivo && maquina) maquina3DRef.current = maquina;
    });
    return () => {
      vivo = false;
    };
  }, []);

  const reloj = useCallback((total: number) => {
    const m = Math.floor(total / 60).toString().padStart(2, "0");
    const s = Math.floor(total % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }, []);

  /**
   * El escudo del equipo, ya cargado.
   *
   * Se pide por NUESTRA direccion (`/api/live/escudo`) y no por la del almacenamiento: una imagen de
   * otro dominio "marca" el canvas, y un canvas marcado el navegador no lo deja transmitir. Es
   * exactamente el mismo camino que usa la transmision de un partido.
   *
   * Si el equipo no tiene escudo cargado -o todavia no llego-, devuelve null y se dibuja el circulo con
   * el color del equipo: el cuadro nunca queda con un hueco.
   */
  const escudo = useCallback((url?: string | null) => {
    if (!url) return null;
    const cache = escudosRef.current;
    let imagen = cache.get(url);
    if (!imagen) {
      imagen = new Image();
      imagen.src = `/api/live/escudo?url=${encodeURIComponent(url)}`;
      cache.set(url, imagen);
      return null;
    }
    return imagen.complete && imagen.naturalWidth > 0 ? imagen : null;
  }, []);

  /** El escudo encajado en una caja -respeta la forma, que no todas son cuadradas-, o la bolilla. */
  const dibujarEscudo = useCallback((
    lienzo: CanvasRenderingContext2D,
    url: string | null | undefined,
    nombre: string,
    cx: number,
    cy: number,
    caja: number
  ) => {
    const imagen = escudo(url);
    if (imagen) {
      const propio = imagen.naturalWidth / Math.max(1, imagen.naturalHeight);
      const ancho = propio >= 1 ? caja : caja * propio;
      const alto = propio >= 1 ? caja / propio : caja;
      lienzo.drawImage(imagen, cx - ancho / 2, cy - alto / 2, ancho, alto);
      return;
    }
    /* SIN ESCUDO SUBIDO NO VA UN CIRCULO PELADO.
       Se vio en la transmision de verdad: los equipos que no tienen escudo cargado quedaban como un
       punto de color y el tablero parecia sin terminar. Se dibuja un ESCUDO -la forma de escudo, con el
       color del equipo y sus iniciales-, que es lo que se hace en cualquier sorteo cuando todavia no
       hay escudo: se ve como una institucion, no como un hueco. */
    const anchoEscudo = caja;
    const altoEscudo = caja * 1.12;
    const x0 = cx - anchoEscudo / 2;
    const y0 = cy - altoEscudo / 2;
    lienzo.beginPath();
    lienzo.moveTo(x0, y0 + altoEscudo * 0.2);
    lienzo.lineTo(x0 + anchoEscudo / 2, y0);
    lienzo.lineTo(x0 + anchoEscudo, y0 + altoEscudo * 0.2);
    lienzo.lineTo(x0 + anchoEscudo, y0 + altoEscudo * 0.6);
    lienzo.quadraticCurveTo(x0 + anchoEscudo, y0 + altoEscudo, x0 + anchoEscudo / 2, y0 + altoEscudo);
    lienzo.quadraticCurveTo(x0, y0 + altoEscudo, x0, y0 + altoEscudo * 0.6);
    lienzo.closePath();
    lienzo.fillStyle = colorEquipo(nombre);
    lienzo.fill();
    lienzo.strokeStyle = "rgba(6,14,20,.35)";
    lienzo.lineWidth = 2;
    lienzo.stroke();
    /* LAS INICIALES TIENEN QUE ENTRAR EN EL ESCUDO, y con la caja chica no entraban: se midio en una
       captura de la placa de cierre, donde las tres letras se salian de la forma y llegaban a tocar el
       nombre del equipo. El escudo se angosta hacia abajo, asi que la letra se achica hasta que entra
       -con un piso, para que no quede ilegible-. Esto tambien arregla el tablero, que usa la misma caja. */
    const iniciales = nombre.slice(0, 3).toUpperCase();
    let tamano = Math.round(caja * 0.46);
    lienzo.font = `900 ${tamano}px system-ui, sans-serif`;
    lienzo.textAlign = "center";
    while (tamano > 8 && lienzo.measureText(iniciales).width > anchoEscudo * 0.78) {
      tamano -= 1;
      lienzo.font = `900 ${tamano}px system-ui, sans-serif`;
    }
    lienzo.fillStyle = "#fff";
    lienzo.fillText(iniciales, cx, cy + 1);
    lienzo.textAlign = "left";
  }, [escudo]);

  /* LAS PIEZAS DE LA VOZ LIBRE.
     Antes del sorteo no se sabe que equipo sale en que bolilla, asi que no se puede generar una frase
     por bolilla: se generan las piezas (los numeros, los nombres, los destinos) y en el aire se
     encadenan. Son unas 35 por torneo y se reusan. */
  /* Las piezas las arma `piezasDelRelato`: la misma funcion que despues las pide y las encadena. Antes
     habia una lista de claves aca y otra en el relator, y alcanzaba con que una letra cambiara en una
     sola de las dos para que la pieza no se encontrara, la frase cayera al respaldo del telefono y el
     video se quedara SIN VOZ, con el relato sonando solo en la habitacion. */
  /**
   * EL LOGO DE LA APP, PARA LA PLACA DE CIERRE.
   *
   * Es NUESTRO archivo (`/assets/logo-fulbito-transparente.png`), servido del mismo origen, asi que se puede
   * dibujar en el cuadro sin "marcarlo": una imagen de otro dominio ensucia el lienzo y un lienzo
   * ensuciado el navegador no lo deja transmitir. La primera vuelta solo pide la imagen; cuando llega, se
   * dibuja. Si no llega nunca, la placa se queda con su marca vectorial y no hay hueco.
   */
  const logoRef = useRef<HTMLImageElement | null>(null);
  /* Cuando arranca el PUENTE: el momento en que el bolillero se va y todavia no entro el fixture. */
  const puenteDesdeRef = useRef(0);
  const dibujarLogo = useCallback((lienzo: CanvasRenderingContext2D, cx: number, cy: number, alto: number) => {
    if (!logoRef.current) {
      const imagen = new Image();
      /* LA RUTA TIENE QUE SER LA DE VERDAD. Estaba pedido como `/logo-fulbito-transparente.png`, pero el
         archivo vive en `public/assets/`: daba 404, la imagen nunca cargaba (naturalWidth 0) y el logo no
         se dibujaba NUNCA -y como `dibujarLogo` siempre se pasa, tampoco caia al aro de respaldo-. El
         pedido "que cierre con el logo de la app" no se estaba cumpliendo. */
      imagen.src = "/assets/logo-fulbito-transparente.png";
      logoRef.current = imagen;
      return;
    }
    const imagen = logoRef.current;
    if (!imagen.complete || imagen.naturalWidth === 0) return;
    const proporcion = imagen.naturalWidth / Math.max(1, imagen.naturalHeight);
    lienzo.drawImage(imagen, cx - (alto * proporcion) / 2, cy - alto / 2, alto * proporcion, alto);
  }, []);

  const piezasDeVoz = useCallback(
    /* El torneo va incluido porque la pieza de la apertura lo nombra ("Sorteo de <torneo>. Empieza el
       sorteo."): sin el nombre no se generaria esa pieza y el anuncio volveria a quedarse sin viajar. */
    () => piezasDelRelato({ equipos: equiposDeVozRef.current, destinos: destinosRef.current, torneo: torneoRef.current }),
    []
  );

  const dibujar = useCallback(() => {
    const cuadro = cuadroRef.current;
    const lienzo = cuadro?.getContext("2d");
    if (!cuadro || !lienzo) {
      relojRef.current = window.requestAnimationFrame(dibujar);
      return;
    }
    const ancho = cuadro.width;
    const alto = cuadro.height;
    const transcurrido = Math.max(0, Math.floor((Date.now() - desdeRef.current) / 1000));
    const actual = revelacionRef.current;
    const alAire = enVivoRef.current;
    const show = alAire || girandoRef.current;

    // Cada extraccion nueva sacude la maquina un instante: se siente que paso algo.
    if (actual && actual.index !== ultimaExtraccionRef.current) {
      ultimaExtraccionRef.current = actual.index;
      sacudidaRef.current = 16;
      // Y arranca la puesta en escena de esa bolilla (los tiempos estan mas abajo).
      revelacionInicioRef.current = performance.now();
      faseSonidoRef.current = 0;
    }
    const sacudida = sacudidaRef.current;
    if (sacudida > 0) sacudidaRef.current = sacudida - 1;
    const salida = actual ? performance.now() - revelacionInicioRef.current : -1;

    /* EL SONIDO SIGUE A LA ESCENA.
       Cada momento tiene su sonido y suena UNA sola vez -no en cada cuadro, que seria un zumbido-.
       El bolillero suena mientras la maquina gira, tambien en el ensayo: el ensayo es para ver como va
       a quedar, y para eso hay que escucharlo. */
    const sonido = show ? sonidoDelSorteo() : null;
    if (sonido) {
      if (!bolilleroSonandoRef.current) {
        bolilleroSonandoRef.current = true;
        sonido.bolillero(true);
        /* El anuncio de apertura sale por la voz que SI viaja al canal (ver `anunciarElComienzo`): antes
           lo cantaba la voz del aparato y el video se quedaba sin el. */
        void anunciarElComienzo(torneoRef.current);
      }
      if (actual) {
        if (faseSonidoRef.current < 1) { sonido.salida(); faseSonidoRef.current = 1; }
        if (salida >= 620 && faseSonidoRef.current < 2) { sonido.golpe(); faseSonidoRef.current = 2; }
        if (salida >= 800 && faseSonidoRef.current < 3) { sonido.abrir(); faseSonidoRef.current = 3; }
        if (salida >= 1250 && faseSonidoRef.current < 4) {
          sonido.revelar();
          /* EL RELATO NO SALE DE ACA, Y ESO ES A PROPOSITO.
             El cuadro sabe cuando aparece el equipo, pero no puede frenar al show: el show saca la
             bolilla siguiente. Cuando el relato salia de este bloque, el cuadro cantaba por su cuenta
             mientras el show avanzaba por reloj, y con dieciseis bolillas los dos relojes se separaban
             -el relato terminaba hablando de un equipo que ya habia salido-. Ahora el relato vive en
             `lib/relato.ts`, lo pide el show y lo ESPERA. El momento es el mismo: este mismo cuadro,
             a los 1250 ms de que la bolilla aparece, que es lo que el show espera antes de cantar. */
          faseSonidoRef.current = 4;
        }
        if (salida >= 3150 && faseSonidoRef.current < 5) { sonido.aterrizar(); faseSonidoRef.current = 5; }
      }
    } else if (bolilleroSonandoRef.current) {
      bolilleroSonandoRef.current = false;
      sonidoDelSorteo()?.bolillero(false);
      // La despedida, por la misma via que el resto del relato: es lo que hace que el canal la escuche.
      void anunciarElCierre();
    }

    /* LA VOZ SE PREPARA FUERA DEL AIRE, Y UNA SOLA VEZ.
       Generar voz con WebAssembly come micro, y ese micro hace falta para transmitir con calidad: se
       prepara mientras el panel esta abierto y no se esta transmitiendo. Si el telefono no puede o el
       motor no esta, se marca y no se vuelve a intentar: no se gasta micro en algo que no va a andar. */
    if (!show) {
      const piezas = piezasDeVoz();
      const firma = piezas.length > 1 ? piezas.map((pieza) => pieza.clave).join("|") : "";
      if (firma && firma !== piezasPedidasRef.current) {
        piezasPedidasRef.current = firma;
        // Con la voz apagada no se prepara nada (ver `VOZ_APAGADA`).
    if (!VOZ_APAGADA) void vozLocal()?.preparar(piezas);
      }
    }

    const fondo = lienzo.createLinearGradient(0, 0, 0, alto);
    fondo.addColorStop(0, "#071a2c");
    fondo.addColorStop(0.55, "#05121f");
    fondo.addColorStop(1, "#02060c");
    lienzo.fillStyle = fondo;
    lienzo.fillRect(0, 0, ancho, alto);

    /* Las diagonales de luz del fondo de un sorteo de verdad. Son dos trazos: no cuestan nada y son
       lo que hace que el cuadro se lea como "transmision" y no como una pantalla de sistema. */
    lienzo.save();
    lienzo.globalAlpha = 0.14;
    lienzo.strokeStyle = "#7fe3ff";
    lienzo.lineWidth = 12;
    lienzo.beginPath();
    lienzo.moveTo(ancho * 0.62, -20);
    lienzo.lineTo(ancho * 0.94, alto + 20);
    lienzo.stroke();
    lienzo.beginPath();
    lienzo.moveTo(ancho * 0.2, alto + 30);
    lienzo.lineTo(ancho * 0.42, -30);
    lienzo.stroke();
    lienzo.restore();

    const luz = lienzo.createRadialGradient(ancho / 2, alto * 0.32, 20, ancho / 2, alto * 0.32, alto * 0.8);
    luz.addColorStop(0, "rgba(63,145,180,.18)");
    luz.addColorStop(1, "rgba(0,0,0,0)");
    lienzo.fillStyle = luz;
    lienzo.fillRect(0, 0, ancho, alto);

    // Cinta de arriba: marca, torneo, y a la derecha EN VIVO con reloj (o el estado del sorteo).
    lienzo.fillStyle = "rgba(6,14,20,.92)";
    lienzo.fillRect(0, 0, ancho, 78);
    lienzo.fillStyle = "#ffd24a";
    lienzo.fillRect(0, 76, ancho, 2);
    lienzo.textBaseline = "middle";
    lienzo.textAlign = "left";
    /* LA MARCA, CON EL LOGO DE VERDAD. Aca decia el texto "FULBITO ARENA" y el dueño pidio el logo
       original de la app. Si la imagen todavia no llego se deja el texto: nunca un hueco en el aire. */
    /* SE PIDE SIEMPRE, aunque todavia no se pueda dibujar, y despues se decide si va el texto de respaldo.
       El motivo es concreto: la imagen la crea `dibujarLogo` la primera vez que se la llama, asi que si se
       la guarda escondida detras de "si ya esta lista" NUNCA se la pide y el logo no aparece jamas -y queda
       el texto. Medido en el telefono: la captura mostraba "FULBITO ARENA" en texto con la guarda adelante. */
    /* EL LOGO, CON MOVIMIENTO CIRCULAR LENTO: "como un globo terraqueo", lo pidio el dueño. El logo de la
       app es un escudo REDONDO, asi que girarlo sobre su centro se lee como un globo dando vueltas; y el
       giro va acompañado de un arco dorado que barre el anillo, que es lo que da la sensacion de giro
       continuo. Una vuelta cada 24 segundos: se nota y no marea. Se pide siempre -aunque todavia no se
       pueda dibujar- porque es esta llamada la que carga la imagen la primera vez. */
    const giroDelLogo = (performance.now() / 24000) * Math.PI * 2;
    const centroDelLogo = 39 + Math.sin(performance.now() / 1500) * 2;
    lienzo.save();
    lienzo.translate(60, centroDelLogo);
    lienzo.rotate(giroDelLogo);
    dibujarLogo(lienzo, 0, 0, 40);
    lienzo.restore();
    lienzo.save();
    lienzo.strokeStyle = "rgba(255,210,74,.42)";
    lienzo.lineWidth = 2;
    lienzo.beginPath();
    lienzo.arc(60, centroDelLogo, 25, 0, Math.PI * 2);
    lienzo.stroke();
    lienzo.strokeStyle = "#ffd24a";
    lienzo.lineWidth = 2.5;
    lienzo.beginPath();
    lienzo.arc(60, centroDelLogo, 25, giroDelLogo * 2, giroDelLogo * 2 + 0.9);
    lienzo.stroke();
    lienzo.restore();
    const marca = logoRef.current;
    if (!(marca && marca.complete && marca.naturalWidth > 0)) {
      lienzo.fillStyle = "#f6f8fb";
      lienzo.font = "700 30px system-ui, sans-serif";
      lienzo.fillText("FULBITO ARENA", 34, 39);
    }
    /* LA CINTA ES UN PASE PROMOCIONAL, NO UN CARTEL FIJO.
       El dueño lo pidio asi: "la parte superior, utilizarla como esta, pero hacer tambien un pase, que cada
       4 segundos parezca FULBITO LATAM, despues fulbitoarena.com.ar, y despues un banner, como si fuese
       televisivo, siempre promocionando la app, que atrape la visual".

       Por eso la cinta rota entre cuatro pases y el TORNEO SE QUEDA UNO: es el dato que el publico necesita
       para saber que esta mirando, y sacarlo para poner promocion seria cambiar informacion por publicidad.
       Los otros tres son marca, direccion y banner. Entra desde la derecha con fundido -como un pase de
       television- en vez de aparecer de golpe; y el reloj es `performance.now()`, no el del show, para que
       la cinta siga viva aunque el sorteo este quieto. */
    const ahoraDeLaCinta = performance.now();
    const PASE_MS = 4000;
    const pases: Array<{ grande: string; chico?: string; dorado?: boolean; banner?: string }> = [
      { grande: torneoRef.current.slice(0, 42) },
      { grande: "FULBITO LATAM", chico: "EL SORTEO OFICIAL EN VIVO", dorado: true },
      { grande: "fulbitoarena.com.ar", dorado: true },
      { grande: "LA APP DE LOS TORNEOS", chico: "SORTEA · TRANSMITE · COMPARTE", dorado: true, banner: "DESCARGALA GRATIS" }
    ];
    const iPase = Math.floor(ahoraDeLaCinta / PASE_MS) % pases.length;
    const pase = pases[iPase];
    const enElPase = (ahoraDeLaCinta % PASE_MS) / PASE_MS;
    const alfaDelPase = Math.min(1, enElPase / 0.18) * Math.min(1, (1 - enElPase) / 0.18);
    const corrimiento = (1 - Math.min(1, enElPase / 0.25)) * 46;
    lienzo.save();
    lienzo.textAlign = "center";
    lienzo.globalAlpha = alfaDelPase;
    if (iPase === 0) {
      /* El torneo, como estaba. Se deja la MISMA llamada -mismo texto, mismas coordenadas- porque hay una
         prueba que la fija: es el dato que no se negocia con la promocion. */
      lienzo.font = "600 24px system-ui, sans-serif";
      lienzo.fillStyle = "rgba(226,236,245,.86)";
      lienzo.fillText(torneoRef.current.slice(0, 42), ancho / 2, 40);
    } else if (pase.banner) {
      // El banner: una cinta dorada con el aviso, como los promos de television.
      lienzo.fillStyle = "rgba(255,210,74,.94)";
      lienzo.beginPath();
      lienzo.roundRect(ancho / 2 - 168 + corrimiento, 20, 336, 36, 18);
      lienzo.fill();
      lienzo.fillStyle = "#08131d";
      lienzo.font = "800 19px system-ui, sans-serif";
      lienzo.fillText(pase.banner, ancho / 2 + corrimiento, 39);
      lienzo.fillStyle = pase.dorado ? "#ffd24a" : "rgba(226,236,245,.9)";
      lienzo.font = "700 15px system-ui, sans-serif";
      lienzo.fillText(pase.grande, ancho / 2 + corrimiento, 65);
    } else {
      lienzo.fillStyle = pase.dorado ? "#ffd24a" : "rgba(226,236,245,.92)";
      lienzo.font = "800 27px system-ui, sans-serif";
      lienzo.fillText(pase.grande, ancho / 2 + corrimiento, pase.chico ? 34 : 40);
      if (pase.chico) {
        lienzo.fillStyle = "rgba(226,236,245,.62)";
        lienzo.font = "600 13px system-ui, sans-serif";
        lienzo.fillText(pase.chico, ancho / 2 + corrimiento, 58);
      }
    }
    lienzo.globalAlpha = 1;
    lienzo.restore();
    lienzo.textAlign = "left";

    if (alAire) {
      lienzo.fillStyle = "#e03030";
      lienzo.beginPath();
      lienzo.roundRect(ancho - 302, 20, 118, 38, 19);
      lienzo.fill();
      lienzo.fillStyle = "#fff";
      lienzo.font = "800 19px system-ui, sans-serif";
      lienzo.textAlign = "center";
      lienzo.fillText("EN VIVO", ancho - 243, 40);
      lienzo.textAlign = "left";
      lienzo.font = "700 22px system-ui, sans-serif";
      lienzo.fillStyle = "rgba(226,236,245,.9)";
      lienzo.fillText(reloj(aireSegundosRef.current || transcurrido), ancho - 172, 40);
    } else {
      lienzo.textAlign = "right";
      lienzo.font = "700 20px system-ui, sans-serif";
      lienzo.fillStyle = "rgba(226,236,245,.72)";
      lienzo.fillText(cintaRef.current.slice(0, 26), ancho - 34, 40);
      lienzo.textAlign = "left";
    }

    /* LA MAQUINA: el bolillero, en la mitad izquierda. El tablero necesita la parte de abajo.
       Ahora se dibuja en TRES DIMENSIONES (ver `lib/bolillero-3d.ts`): vidrio con transmision, bronce y
       luz de estudio, que es lo que la hace parecer una maquina de sorteo y no un globo. La escena se
       PEGA adentro de este cuadro con `drawImage`, asi que sigue habiendo una sola imagen -la que sale
       al canal- y la regla del aire no se toca.
       El dibujo a mano queda abajo, de respaldo: si el telefono no puede con WebGL, el aire sale igual. */
    const cx = ancho * 0.24 + (sacudida ? (sacudida % 4) - 2 : 0);
    const cy = alto * 0.33;
    const radio = 116;
    const lista = bolillasRef.current.length
      ? bolillasRef.current
      : [{ id: "0", shortName: "FA" }];

    const maquina = maquina3DRef.current;
    if (maquina) {
      /* El recorte se centra donde el dibujo de siempre ponia su esfera y se escala contra el radio de
         esa esfera: la maquina cae exactamente en el lugar que el resto de la pantalla ya le reservaba,
         sin mover una sola pieza del tablero ni de la tarjeta de la extraccion. */
      maquina.mirar({ bolillas: lista, girando: show, sacudida, segundos: transcurrido });
      const marco = maquina.marco;
      const escala = radio / marco.radioFuente;
      /* EL APOYO, dibujado aca y no en la escena.
         Una maquina sin nada abajo parece flotar. Pero un piso de verdad dentro de la escena se corta
         contra el borde del recorte y deja a la vista un rectangulo -se midio y por eso el piso se saco
         (ver `lib/bolillero-3d.ts`)-. Esto es una mancha de degradado circular debajo de la base: apoya
         igual y no puede dejar ningun borde, porque no tiene esquinas. */
      const apoyoY = cy + radio * 1.3;
      const apoyo = lienzo.createRadialGradient(cx, apoyoY, 2, cx, apoyoY, radio * 0.72);
      apoyo.addColorStop(0, "rgba(0,0,0,.5)");
      apoyo.addColorStop(0.55, "rgba(0,0,0,.22)");
      apoyo.addColorStop(1, "rgba(0,0,0,0)");
      lienzo.save();
      lienzo.beginPath();
      lienzo.ellipse(cx, apoyoY, radio * 0.72, radio * 0.2, 0, 0, Math.PI * 2);
      lienzo.fillStyle = apoyo;
      lienzo.fill();
      lienzo.restore();
      lienzo.drawImage(
        maquina.lienzo,
        marco.origenX,
        marco.origenY,
        marco.lado,
        marco.lado,
        cx - marco.centroX * escala,
        cy - marco.centroY * escala,
        marco.lado * escala,
        marco.lado * escala
      );
    } else {
      const esfera = lienzo.createRadialGradient(cx - 40, cy - 44, 20, cx, cy, radio);
      esfera.addColorStop(0, "rgba(214,232,242,.20)");
      esfera.addColorStop(0.7, "rgba(120,164,186,.10)");
      esfera.addColorStop(1, "rgba(10,20,28,.10)");
      lienzo.fillStyle = esfera;
      lienzo.beginPath();
      lienzo.arc(cx, cy, radio, 0, Math.PI * 2);
      lienzo.fill();
      lienzo.strokeStyle = show ? "rgba(255,210,74,.75)" : "rgba(255,210,74,.45)";
      lienzo.lineWidth = 3;
      lienzo.stroke();

      const giro = (transcurrido * (show ? 0.85 : 0.5)) % (Math.PI * 2);
      lista.slice(0, 12).forEach((bolilla, indice) => {
        const angulo = giro + (indice / Math.max(1, lista.length)) * Math.PI * 2;
        const orbita = radio * (indice % 2 === 0 ? 0.58 : 0.36);
        const bx = cx + Math.cos(angulo) * orbita;
        const by = cy + Math.sin(angulo) * orbita * 0.62;
        const cercaDelTubo = Math.cos(angulo) > 0.86;
        const tamano = cercaDelTubo ? 29 : indice % 2 === 0 ? 26 : 22;
        if (cercaDelTubo) {
          // El "casi acierto": la bolilla que pasa por la boca se enciende. Es lo que sostiene la
          // mirada en un sorteo.
          lienzo.beginPath();
          lienzo.arc(bx, by, tamano + 10, 0, Math.PI * 2);
          lienzo.fillStyle = "rgba(255,210,74,.22)";
          lienzo.fill();
        }
        lienzo.beginPath();
        lienzo.arc(bx, by, tamano, 0, Math.PI * 2);
        lienzo.fillStyle = colorEquipo(bolilla.shortName);
        lienzo.fill();
        lienzo.strokeStyle = "rgba(6,14,20,.35)";
        lienzo.lineWidth = 2;
        lienzo.stroke();
        lienzo.fillStyle = "#fff";
        lienzo.font = `800 ${tamano * 0.52}px system-ui, sans-serif`;
        lienzo.textAlign = "center";
        lienzo.fillText(bolilla.shortName.slice(0, 4), bx, by + 1);
        lienzo.textAlign = "left";
      });
    }

    /* La boca de salida. OJO con el ancho: "SIN EXTRAER" es largo y, si no entra en la pastilla, las
       letras de las puntas quedan dibujadas sobre el fondo oscuro y desaparecen -se leia "IN EXTRAE"-.
       La pastilla se mide contra su propio texto. */
    const bocaTexto = actual ? `#${actual.index}` : "SIN EXTRAER";
    lienzo.font = "800 16px system-ui, sans-serif";
    const bocaAncho = Math.max(84, lienzo.measureText(bocaTexto).width + 30);
    lienzo.fillStyle = "rgba(255,210,74,.9)";
    lienzo.beginPath();
    lienzo.roundRect(cx + radio - 16, cy - 4, bocaAncho, 34, 17);
    lienzo.fill();
    lienzo.fillStyle = "#20180a";
    lienzo.textAlign = "center";
    lienzo.fillText(bocaTexto, cx + radio - 16 + bocaAncho / 2, cy + 13);
    lienzo.textAlign = "left";

    // La tarjeta de la extraccion: la bolilla, el equipo y a donde va.
    const panelX = ancho * 0.44;
    const panelAncho = ancho - panelX - 40;
    const panelAlto = 262;
    /* MIENTRAS PASA LA ESCENA, LA TARJETA SE CORRE A UN COSTADO.
       Si no, el mismo equipo aparece tres veces a la vez -en la escena, en la tarjeta y en el tablero-
       y la vista no sabe donde mirar. La escena manda: la tarjeta espera su turno con la luz baja. */
    const enEscena = Boolean(actual) && salida >= 0 && salida < 3150;
    lienzo.save();
    lienzo.globalAlpha = enEscena ? 0.26 : 1;
    /* EL MARCO DE LA TARJETA. El dueño pidio un "frame" en el fondo del recuadro donde aparece la bolilla:
       antes era un rectangulo oscuro con un filete fino y se perdia contra el fondo. Ahora lleva un fondo
       con degradado propio, un filete dorado doble (grueso afuera, fino adentro) y una banda detras del
       rotulo, que es lo que hace que se lea como marco y no como un rectangulo mas. */
    const fondoTarjeta = lienzo.createLinearGradient(panelX, 96, panelX, 96 + panelAlto);
    fondoTarjeta.addColorStop(0, "rgba(17,33,47,.95)");
    fondoTarjeta.addColorStop(1, "rgba(6,14,22,.92)");
    lienzo.fillStyle = fondoTarjeta;
    lienzo.beginPath();
    lienzo.roundRect(panelX, 96, panelAncho, panelAlto, 22);
    lienzo.fill();
    lienzo.save();
    lienzo.beginPath();
    lienzo.roundRect(panelX, 96, panelAncho, panelAlto, 22);
    lienzo.clip();
    lienzo.fillStyle = "rgba(255,210,74,.10)";
    lienzo.fillRect(panelX, 96, panelAncho, 48);
    lienzo.restore();
    lienzo.strokeStyle = "rgba(255,210,74,.72)";
    lienzo.lineWidth = 3;
    lienzo.beginPath();
    lienzo.roundRect(panelX, 96, panelAncho, panelAlto, 22);
    lienzo.stroke();
    lienzo.strokeStyle = "rgba(255,210,74,.20)";
    lienzo.lineWidth = 1;
    lienzo.beginPath();
    lienzo.roundRect(panelX + 8, 104, panelAncho - 16, panelAlto - 16, 16);
    lienzo.stroke();

    lienzo.textAlign = "center";
    const centro = panelX + panelAncho / 2;
    const centroTarjeta = 208;
    /* LA ULTIMA BOLILLA SE ANUNCIA COMO TAL. Es el momento que el publico espera, y antes se veia igual
       que la primera: "EXTRACCION 16/16". Ahora dice ULTIMA BOLA y va en dorado. */
    const esLaUltima = Boolean(actual && actual.total > 0 && actual.index >= actual.total - 1);
    lienzo.fillStyle = esLaUltima ? "#ffd24a" : "rgba(226,236,245,.62)";
    lienzo.font = esLaUltima ? "800 19px system-ui, sans-serif" : "700 18px system-ui, sans-serif";
    lienzo.fillText(
      actual
        ? esLaUltima
          ? `ULTIMA BOLA · ${actual.index}/${actual.total}`
          : `EXTRACCION ${actual.index}/${actual.total}`
        : "PROXIMA BOLILLA",
      centro,
      132
    );

    /* EL FONDO DE LA TARJETA, APROVECHADO.
       El dueño lo dijo asi: "en la parte donde tenemos el recuadro y adentro el equipo, podemos seguir
       aprovechando el fondo, queda como que podemos hacer algo mas que puede quedar mucho mejor". Y tenia
       razon: era un plano oscuro con un escudo en el medio. Ahora el fondo trabaja:
       (1) un reflector dorado detras del escudo que respira despacio;
       (2) el numero de la extraccion gigante y casi invisible, como marca de agua;
       (3) la TIRA DE AVANCE: una marca por bolilla, dorada si ya salio. Eso convierte el aire muerto de
           abajo en el dato que el publico quiere saber -cuanto falta-;
       (4) unas diagonales muy suaves, para que el fondo no sea un plano liso. */
    const ahoraDeLaTarjeta = performance.now();
    lienzo.save();
    lienzo.beginPath();
    lienzo.roundRect(panelX, 96, panelAncho, panelAlto, 22);
    lienzo.clip();
    lienzo.strokeStyle = "rgba(232,242,247,.045)";
    lienzo.lineWidth = 26;
    for (let franja = -1; franja < 8; franja += 1) {
      lienzo.beginPath();
      lienzo.moveTo(panelX + franja * 120, 96);
      lienzo.lineTo(panelX + franja * 120 - 90, 96 + panelAlto);
      lienzo.stroke();
    }
    const latido = 0.5 + 0.5 * Math.sin(ahoraDeLaTarjeta / 900);
    const reflector = lienzo.createRadialGradient(centro, centroTarjeta, 18, centro, centroTarjeta, 215);
    reflector.addColorStop(0, `rgba(255,210,74,${(0.15 + 0.07 * latido).toFixed(3)})`);
    reflector.addColorStop(1, "rgba(255,210,74,0)");
    lienzo.fillStyle = reflector;
    lienzo.beginPath();
    lienzo.arc(centro, centroTarjeta, 215, 0, Math.PI * 2);
    lienzo.fill();
    if (actual) {
      lienzo.textAlign = "center";
      lienzo.fillStyle = esLaUltima ? "rgba(255,210,74,.10)" : "rgba(232,242,247,.05)";
      lienzo.font = "900 150px system-ui, sans-serif";
      lienzo.fillText(String(actual.index), centro, centroTarjeta + 54);
    }
    lienzo.restore();
    if (actual && actual.total > 1 && actual.total <= 40) {
      const anchoUtil = panelAncho - 36;
      const paso = Math.min(20, Math.floor(anchoUtil / actual.total));
      const anchoMarca = Math.max(4, paso - 5);
      const arranqueMarcas = centro - ((actual.total - 1) * paso) / 2;
      /* PEGADA AL BORDE DE ABAJO. Medido en la captura del canvas real: con la tira a 30 px del borde
         caia ENCIMA de "Llave 8 / visitante" -las dos cosas van centradas, asi que se pisaban-. Ahora va
         en los ultimos 13 px de la tarjeta y mas baja (6 de alto), que es la unica banda libre. */
      const yMarcas = 96 + panelAlto - 13;
      for (let marca = 0; marca < actual.total; marca += 1) {
        lienzo.fillStyle = marca < actual.index ? "rgba(255,210,74,.9)" : "rgba(232,242,247,.14)";
        lienzo.beginPath();
        lienzo.roundRect(arranqueMarcas + marca * paso - anchoMarca / 2, yMarcas, anchoMarca, 6, 3);
        lienzo.fill();
      }
    }
    lienzo.textAlign = "center";

    lienzo.beginPath();
    lienzo.arc(centro, centroTarjeta, 58, 0, Math.PI * 2);
    lienzo.fillStyle = "#e8f2f7";
    lienzo.fill();
    /* El escudo real del equipo que acaba de salir: es lo que la gente quiere ver. Si el equipo
       todavia no tiene escudo cargado, se dibuja la forma de escudo con sus iniciales. */
    if (escudo(actual?.team.badgeUrl)) {
      lienzo.save();
      lienzo.beginPath();
      lienzo.arc(centro, centroTarjeta, 54, 0, Math.PI * 2);
      lienzo.clip();
      dibujarEscudo(lienzo, actual?.team.badgeUrl, actual?.team.shortName ?? "FA", centro, centroTarjeta, 96);
      lienzo.restore();
    } else {
      dibujarEscudo(lienzo, null, actual?.team.shortName ?? "FA", centro, centroTarjeta, 84);
    }
    lienzo.beginPath();
    lienzo.arc(centro, centroTarjeta, 58, 0, Math.PI * 2);
    lienzo.strokeStyle = "rgba(255,210,74,.8)";
    lienzo.lineWidth = 4;
    lienzo.stroke();

    lienzo.fillStyle = "#f6f8fb";
    lienzo.font = "800 31px system-ui, sans-serif";
    lienzo.fillText((actual?.team.name ?? "Equipo por revelar").slice(0, 26), centro, 296);
    lienzo.fillStyle = "rgba(226,236,245,.74)";
    lienzo.font = "600 21px system-ui, sans-serif";
    lienzo.fillText(actual ? actual.destination.slice(0, 34) : "El sorteo arranca en un momento", centro, 334);
    lienzo.textAlign = "left";
    lienzo.restore();

    /* EL TABLERO: los grupos que se van llenando, en el orden en que salen las bolillas. Es lo que se
       pidio: "que en base a los equipos que van saliendo se vayan acomodando en la pantalla".

       Y ENTRAN TODOS. Hasta aca esta linea decia `slice(0, 4)`: con una eliminacion de 16 (ocho llaves) o
       una copa de 32 (ocho zonas) el tablero dibujaba CUATRO columnas y las otras cuatro no existian en
       pantalla. El dueño lo reporto mirando justo esta pantalla, la del bolillero: "no dibuja en la
       pantalla las otras partes del fixture". Ahora se dibujan todas (ver la grilla mas abajo). */
    const filas = tableroRef.current;
    const tableroY = alto - 322;
    const tableroAlto = 252;
    lienzo.fillStyle = "rgba(4,10,18,.72)";
    lienzo.beginPath();
    lienzo.roundRect(24, tableroY, ancho - 48, tableroAlto, 20);
    lienzo.fill();
    /* DONDE QUEDA CADA EQUIPO. Se anota mientras se dibuja el tablero porque despues lo necesita el
       vuelo: el escudo que sale de la bola termina justo en su lugar, no en un lugar aproximado. */
    const slots = new Map<string, { x: number; y: number; ancho: number; alto: number }>();
    lienzo.strokeStyle = "rgba(127,227,255,.16)";
    lienzo.lineWidth = 2;
    lienzo.stroke();

    if (filas.length) {
      /* COMO SE ARMA CADA COLUMNA.
         Un grupo tiene SIEMPRE cuatro lugares -los que faltan se ven como "POR SORTEAR", que es lo que
         hace que se entienda que el tablero se esta llenando-. Una llave no: son los dos equipos del
         par, en la misma fila, uno contra el otro. */
      const esGrupos = filas.some((fila) => /^(grupo|zona)/.test(fila.title.trim().toLowerCase()));
      /* QUE ES CADA COLUMNA LO DECIDE LA FORMA DEL TORNEO, NO SI YA SALIO UNA BOLILLA.
         Antes esto pedia, ademas, que la columna tuviera al menos un equipo YA revelado. Consecuencia:
         al arrancar el show, las llaves que todavia no habian salido caian al dibujo de GRUPO y mostraban
         CUATRO filas "POR SORTEAR" en vez de una llave con su VS. Se veia raro de por si, y con las ocho
         llaves repartidas en dos filas se pisaba con la fila de abajo y se salia del recuadro (medido en
         la captura del canvas real: titulos de la segunda fila encima de las pastillas de la primera).
         La forma del tablero ya alcanza para decidirlo: en la eliminacion cada columna es UNA llave. */
      const esPar = (fila: TableroItem) => !esGrupos && filas.length > 1 && fila.equipos.length === 2;
      const porGrupo = Math.max(4, ...filas.map((fila) => (esPar(fila) ? 1 : fila.equipos.length)));
      /* CUANTAS COLUMNAS POR FILA, segun la forma del torneo. Las de GRUPO entran todas en UNA fila: son
         angostas y altas, con sus lugares apilados. Las de LLAVE van de a cuatro y en DOS filas, porque
         cada llave ocupa una sola fila y necesita ancho para los dos nombres y el VS del medio. Asi una
         copa de 32 (ocho zonas) y una eliminacion de 16 (ocho llaves) muestran las ocho. */
      const porFila = esGrupos ? Math.min(filas.length, 8) : Math.min(filas.length, 4);
      const cuantasFilas = Math.ceil(filas.length / porFila);
      const anchoCol = Math.min(300, (ancho - 96 - 14 * (porFila - 1)) / porFila);
      const pasoCol = anchoCol + 14;
      const anchoTotal = anchoCol * porFila + 14 * (porFila - 1);
      const arranque = (ancho - anchoTotal) / 2;
      // Con mas de dos filas el titulo se achica: si no, no queda alto para las filas.
      const altoTitulo = cuantasFilas > 2 ? 20 : 34;
      const altoBloque = (tableroAlto - 16 - 12 * (cuantasFilas - 1)) / cuantasFilas;
      // El alto de fila se calcula sobre las filas que la columna USA: un grupo tiene cuatro, una llave una.
      const filasPorColumna = esGrupos ? porGrupo : 1;
      const altoFila = Math.max(
        14,
        Math.min(44, (altoBloque - altoTitulo - 20 - (filasPorColumna - 1) * 6) / filasPorColumna)
      );
      /* EL ANCHO MANDA EN LA LETRA. Ocho zonas entran mucho mas angostas que cuatro llaves: si el texto no
         se achica, el nombre del equipo se sale de la pastilla. Y el recorte de caracteres acompaña. */
      const letraTitulo = Math.max(13, Math.min(22, anchoCol / 13));
      const letraEquipo = Math.max(11, Math.min(20, anchoCol / 14));
      const letraVacia = Math.max(10, Math.min(16, anchoCol / 17));
      const recorteEquipo = anchoCol < 200 ? 8 : 13;

      // La pastilla de una fila, con su escudo real adentro.
      const filaDeEquipo = (equipo: TableroEquipo, x: number, y: number) => {
        const acabaDeSalir = Boolean(actual && actual.team.shortName === equipo.shortName);
        /* Todavia no llego: su escudo esta volando por la pantalla. El lugar se marca en dorado y el
           equipo APARECE cuando el escudo aterriza. Antes el equipo ya estaba puesto antes de que la
           bolilla se abriera, y entonces el vuelo llegaba a un lugar que ya estaba lleno. */
        // El lugar se anota SIEMPRE: el escudo que vuela necesita saber a donde ir.
        slots.set(equipo.shortName, { ancho: anchoCol, alto: altoFila, x, y });
        if (acabaDeSalir && enEscena) {
          lienzo.beginPath();
          lienzo.roundRect(x, y, anchoCol, altoFila, 9);
          lienzo.fillStyle = "rgba(255,210,74,.10)";
          lienzo.fill();
          lienzo.strokeStyle = "rgba(255,210,74,.85)";
          lienzo.lineWidth = 3;
          lienzo.stroke();
          return;
        }
        lienzo.beginPath();
        lienzo.roundRect(x, y, anchoCol, altoFila, 9);
        lienzo.fillStyle = "rgba(240,246,252,.95)";
        lienzo.fill();
        if (acabaDeSalir) {
          lienzo.strokeStyle = "#ffd24a";
          lienzo.lineWidth = 3;
          lienzo.stroke();
        }
        const caja = altoFila * 0.8;
        dibujarEscudo(lienzo, equipo.badgeUrl, equipo.shortName, x + 9 + caja / 2, y + altoFila / 2, caja);
        lienzo.textAlign = "left";
        lienzo.fillStyle = "#071a2c";
        lienzo.font = `800 ${letraEquipo}px system-ui, sans-serif`;
        lienzo.fillText(equipo.shortName.toUpperCase().slice(0, recorteEquipo), x + 9 + caja + 9, y + altoFila / 2 + 1);
      };

      // El lugar que todavia no tiene equipo.
      const filaVacia = (x: number, y: number) => {
        lienzo.beginPath();
        lienzo.roundRect(x, y, anchoCol, altoFila, 9);
        lienzo.fillStyle = "rgba(255,255,255,.07)";
        lienzo.fill();
        lienzo.strokeStyle = "rgba(226,236,245,.18)";
        lienzo.lineWidth = 2;
        lienzo.stroke();
        lienzo.textAlign = "left";
        lienzo.fillStyle = "rgba(226,236,245,.42)";
        lienzo.font = `700 ${letraVacia}px system-ui, sans-serif`;
        lienzo.fillText("POR SORTEAR", x + 12, y + altoFila / 2 + 1);
      };

      // La llave: los dos equipos del par, uno contra el otro.
      const filaDeLlave = (equipos: TableroEquipo[], x: number, y: number) => {
        lienzo.beginPath();
        lienzo.roundRect(x, y, anchoCol, altoFila, 9);
        lienzo.fillStyle = "rgba(240,246,252,.95)";
        lienzo.fill();
        const caja = altoFila * 0.8;
        const medio = y + altoFila / 2;
        const centro = x + anchoCol / 2;
        const conocido = (indice: number) => !SIN_EQUIPO.test(equipos[indice]?.shortName ?? "");
        // El que acaba de salir no se dibuja todavia: su escudo esta volando hacia aca.
        const enVuelo = (indice: number) =>
          Boolean(enEscena && actual && equipos[indice] && actual.team.shortName === equipos[indice].shortName);
        if (enVuelo(0)) {
          lienzo.beginPath();
          lienzo.roundRect(x + 4, y + 3, anchoCol / 2 - 10, altoFila - 6, 7);
          lienzo.strokeStyle = "rgba(255,210,74,.85)";
          lienzo.lineWidth = 2;
          lienzo.stroke();
        }
        if (enVuelo(1)) {
          lienzo.beginPath();
          lienzo.roundRect(x + anchoCol / 2 + 6, y + 3, anchoCol / 2 - 10, altoFila - 6, 7);
          lienzo.strokeStyle = "rgba(255,210,74,.85)";
          lienzo.lineWidth = 2;
          lienzo.stroke();
        }
        if (conocido(0)) {
          // El lugar se anota SIEMPRE -el escudo que vuela necesita saber a donde ir-, aunque el
          // equipo todavia no se dibuje porque viene en camino.
          slots.set(equipos[0].shortName, { ancho: anchoCol / 2, alto: altoFila, x, y });
          if (!enVuelo(0)) {
            dibujarEscudo(lienzo, equipos[0].badgeUrl, equipos[0].shortName, x + 9 + caja / 2, medio, caja);
            lienzo.textAlign = "left";
            lienzo.fillStyle = "#071a2c";
            lienzo.font = "800 19px system-ui, sans-serif";
            lienzo.fillText(equipos[0].shortName.toUpperCase().slice(0, 10), x + 9 + caja + 7, medio + 1);
          }
        } else {
          lienzo.textAlign = "left";
          lienzo.fillStyle = "rgba(7,26,44,.42)";
          lienzo.font = "700 16px system-ui, sans-serif";
          lienzo.fillText("POR SORTEAR", x + 14, medio + 1);
        }
        lienzo.textAlign = "center";
        lienzo.fillStyle = "rgba(7,26,44,.5)";
        lienzo.font = "800 15px system-ui, sans-serif";
        lienzo.fillText("VS", centro, medio + 1);
        if (conocido(1)) {
          slots.set(equipos[1].shortName, { ancho: anchoCol / 2, alto: altoFila, x: x + anchoCol / 2, y });
          if (!enVuelo(1)) {
            lienzo.textAlign = "right";
            lienzo.fillStyle = "#071a2c";
            lienzo.font = "800 19px system-ui, sans-serif";
            lienzo.fillText(equipos[1].shortName.toUpperCase().slice(0, 10), x + anchoCol - 9 - caja - 7, medio + 1);
            dibujarEscudo(lienzo, equipos[1].badgeUrl, equipos[1].shortName, x + anchoCol - 9 - caja / 2, medio, caja);
          }
        } else {
          lienzo.textAlign = "right";
          lienzo.fillStyle = "rgba(7,26,44,.42)";
          lienzo.font = "700 16px system-ui, sans-serif";
          lienzo.fillText("POR SORTEAR", x + anchoCol - 14, medio + 1);
        }
        lienzo.textAlign = "left";
      };

      filas.forEach((fila, columna) => {
        // La grilla: cada columna sabe en que fila cae y donde arranca su bloque.
        const x = arranque + (columna % porFila) * pasoCol;
        const base = tableroY + 8 + Math.floor(columna / porFila) * (altoBloque + 12);
        lienzo.fillStyle = "#eaf3fb";
        lienzo.font = `800 ${letraTitulo}px system-ui, sans-serif`;
        lienzo.fillText(
          fila.title.toUpperCase().slice(0, Math.max(10, Math.floor(anchoCol / 11))),
          x + 4,
          base + Math.min(altoTitulo - 10, letraTitulo + 6)
        );

        if (esPar(fila)) {
          filaDeLlave(fila.equipos, x, base + altoTitulo);
          return;
        }
        for (let indice = 0; indice < porGrupo; indice += 1) {
          const y = base + altoTitulo + indice * (altoFila + 6);
          const equipo = fila.equipos[indice];
          if (equipo && !SIN_EQUIPO.test(equipo.shortName)) filaDeEquipo(equipo, x, y);
          else filaVacia(x, y);
        }
      });
    } else {
      lienzo.fillStyle = "rgba(226,236,245,.55)";
      lienzo.font = "700 20px system-ui, sans-serif";
      lienzo.fillText("COMO VA QUEDANDO EL SORTEO", 48, tableroY + 40);
      lienzo.fillStyle = "rgba(232,242,247,.55)";
      lienzo.fillText("Todavía no hay nada sorteado", 48, tableroY + 76);
    }

    /* ==========================================================================
       LA SALIDA AL LENTE. LA PUESTA EN ESCENA DE CADA BOLILLA.
       ==========================================================================
       Se pidio asi: "cuando sale una bola, la bola esa pegue en el lente de la pantalla, se abra,
       aparezca el equipo y se vaya a colocar en el lugar que corresponde en el fixture".

       Son cinco tiempos, todos contados desde que cambio la extraccion:
         0 - 620 ms    la bolilla sale de la boca y crece hacia la camara, con estela
         620 - 800     pega: flash blanco, onda dorada y sacudida de la maquina
         800 - 1250    la bolilla se abre en dos mitades y aparece el escudo del equipo
         1250 - 2400   el equipo se muestra en pantalla, con su nombre y a donde va
         2400 - 3150   el escudo vuela en arco hasta su lugar en el tablero, y el lugar late
       Despues queda en reposo hasta la proxima extraccion. Si la cadencia del show es mas rapida, la
       proxima extraccion simplemente reinicia la cuenta: nunca se superponen dos escenas. */
    if (actual && salida >= 0 && salida < 3150) {
      /* LA ESCENA VIVE ARRIBA. Se vio en la transmision real: con la escena centrada, el nombre del
         equipo y el destino caian ENCIMA de las columnas del tablero y se pisaban los textos. La
         escena ocupa la franja que va del encabezado al tablero, y ahi entra entera. */
      const destinoEscena = { x: ancho / 2, y: alto * 0.27 };
      lienzo.textAlign = "left";
      if (salida < 620) {
        const avance = salida / 620;
        const boca = { x: cx + radio - 16 + 70, y: cy + 13 };
        const x = boca.x + (destinoEscena.x - boca.x) * avance;
        const y = boca.y + (destinoEscena.y - boca.y) * avance;
        const escala = 1 + avance * 4.6;
        for (let estela = 3; estela >= 1; estela -= 1) {
          const atras = Math.max(0, avance - estela * 0.07);
          lienzo.beginPath();
          lienzo.arc(boca.x + (destinoEscena.x - boca.x) * atras, boca.y + (destinoEscena.y - boca.y) * atras, 26 * (1 + atras * 4.6) * (1 - estela * 0.18), 0, Math.PI * 2);
          lienzo.fillStyle = `rgba(232,242,247,${0.12 - estela * 0.03})`;
          lienzo.fill();
        }
        lienzo.beginPath();
        lienzo.arc(x, y, 26 * escala, 0, Math.PI * 2);
        lienzo.fillStyle = colorEquipo(actual.team.shortName);
        lienzo.fill();
        lienzo.strokeStyle = "rgba(255,255,255,.55)";
        lienzo.lineWidth = 3;
        lienzo.stroke();
        lienzo.fillStyle = "#fff";
        lienzo.font = `800 ${Math.round(13 * escala)}px system-ui, sans-serif`;
        lienzo.textAlign = "center";
        lienzo.fillText(actual.team.shortName.slice(0, 4), x, y + 1);
        lienzo.textAlign = "left";
      } else if (salida < 800) {
        const avance = (salida - 620) / 180;
        lienzo.fillStyle = `rgba(255,255,255,${0.88 * (1 - avance)})`;
        lienzo.fillRect(0, 0, ancho, alto);
        lienzo.beginPath();
        lienzo.arc(destinoEscena.x, destinoEscena.y, 60 + avance * 640, 0, Math.PI * 2);
        lienzo.strokeStyle = `rgba(255,210,74,${0.75 * (1 - avance)})`;
        lienzo.lineWidth = 10 * (1 - avance) + 2;
        lienzo.stroke();
      } else if (salida < 1250) {
        // La bolilla se abre: dos mitades que salen para arriba y para abajo, y el equipo entre ellas.
        const avance = (salida - 800) / 450;
        const separacion = avance * 300;
        const color = colorEquipo(actual.team.shortName);
        [1, -1].forEach((signo) => {
          lienzo.save();
          lienzo.beginPath();
          lienzo.rect(0, signo > 0 ? 0 : alto / 2, ancho, alto / 2);
          lienzo.clip();
          lienzo.globalAlpha = Math.max(0, 1 - avance * 1.15);
          lienzo.beginPath();
          lienzo.arc(destinoEscena.x, destinoEscena.y + signo * separacion, 150, 0, Math.PI * 2);
          lienzo.fillStyle = color;
          lienzo.fill();
          lienzo.strokeStyle = "rgba(255,255,255,.45)";
          lienzo.lineWidth = 3;
          lienzo.stroke();
          lienzo.restore();
        });
        const brillo = lienzo.createRadialGradient(destinoEscena.x, destinoEscena.y, 10, destinoEscena.x, destinoEscena.y, 280);
        brillo.addColorStop(0, `rgba(255,210,74,${0.45 * avance})`);
        brillo.addColorStop(1, "rgba(0,0,0,0)");
        lienzo.fillStyle = brillo;
        lienzo.fillRect(0, 0, ancho, alto);
        dibujarEscudo(lienzo, actual.team.badgeUrl, actual.team.shortName, destinoEscena.x, destinoEscena.y, 120 + avance * 90);
      } else if (salida < 2400) {
        const avance = (salida - 1250) / 1150;
        dibujarEscudo(lienzo, actual.team.badgeUrl, actual.team.shortName, destinoEscena.x, destinoEscena.y, 210);
        lienzo.textAlign = "center";
        lienzo.fillStyle = "#ffffff";
        lienzo.font = "900 56px system-ui, sans-serif";
        lienzo.fillText(actual.team.name.slice(0, 26), destinoEscena.x, destinoEscena.y + 140);
        lienzo.fillStyle = "#ffd24a";
        lienzo.font = "800 30px system-ui, sans-serif";
        lienzo.fillText(actual.destination.slice(0, 30), destinoEscena.x, destinoEscena.y + 178);
        lienzo.textAlign = "left";
        // Una franja de luz que barre la escena: es lo que hace que se lea como television.
        lienzo.save();
        lienzo.globalAlpha = 0.14 * (1 - avance);
        lienzo.fillStyle = "#ffffff";
        lienzo.fillRect(-260 + avance * (ancho + 520), 0, 130, alto);
        lienzo.restore();
      } else {
        // El escudo viaja hasta su lugar en el tablero y el lugar late cuando llega.
        const avance = (salida - 2400) / 750;
        const slot = slots.get(actual.team.shortName);
        if (slot) {
          const fin = { x: slot.x + slot.ancho / 2, y: slot.y + slot.alto / 2 };
          const curva = { x: (destinoEscena.x + fin.x) / 2, y: Math.min(destinoEscena.y, fin.y) - 190 };
          const resto = 1 - avance;
          const x = resto * resto * destinoEscena.x + 2 * resto * avance * curva.x + avance * avance * fin.x;
          const y = resto * resto * destinoEscena.y + 2 * resto * avance * curva.y + avance * avance * fin.y;
          dibujarEscudo(lienzo, actual.team.badgeUrl, actual.team.shortName, x, y, 130 - avance * 62);
          if (avance > 0.82) {
            const late = (avance - 0.82) / 0.18;
            lienzo.beginPath();
            lienzo.roundRect(slot.x - 5 - late * 12, slot.y - 5 - late * 12, slot.ancho + 10 + late * 24, slot.alto + 10 + late * 24, 12);
            lienzo.strokeStyle = `rgba(255,210,74,${0.9 * (1 - late)})`;
            lienzo.lineWidth = 4;
            lienzo.stroke();
          }
        }
      }
    }

    /* ==========================================================================
       LA FRANJA DEL CANAL, CADA 20 SEGUNDOS.
       ==========================================================================
       Se pidio una senal de television: "que salga el logo... cada 20 segundos, como que aparezca,
       transparente". Es el "sello" de un canal de aire. Va en el pie, que es el unico lugar donde no
       tapa ni el tablero ni la tarjeta del equipo, y sale con el logo del canal que se esta usando:
       si el sorteo sale por Kick, aparece Kick. */
    const cicloSello = transcurrido % 20;
    if (cicloSello < 5.4) {
      // Un aviso suave cuando entra la marca: es lo que hace un canal cuando pasa su sello.
      const vueltaSello = Math.floor(transcurrido / 20);
      if (selloSonadoRef.current !== vueltaSello) {
        selloSonadoRef.current = vueltaSello;
        sonido?.sello();
      }
      const aparece = Math.min(1, cicloSello / 0.5);
      const seVa = Math.min(1, (5.4 - cicloSello) / 0.5);
      const visible = Math.max(0, Math.min(aparece, seVa));
      const ySello = alto - 60;
      const xSello = 24 - (1 - visible) * 40;
      /* EL SELLO ROTA ENTRE LA MARCA Y EL COMERCIAL.
         Se pidio: "agregarle en el banner el link para descargar o transmitir sus torneos de la forma
         en que los estan viendo... como un comercial atractivo". La mitad de las veces va la marca con
         el canal, y la otra mitad el aviso con la direccion: el que esta mirando el sorteo de otro es
         exactamente quien puede querer el suyo. */
      const esMarca = Math.floor(transcurrido / 20) % 2 === 0;
      lienzo.save();
      lienzo.globalAlpha = 0.42 * visible;
      lienzo.fillStyle = "#04080d";
      lienzo.beginPath();
      lienzo.roundRect(xSello, ySello, esMarca ? 470 : 524, 46, 12);
      lienzo.fill();
      lienzo.strokeStyle = esMarca ? "rgba(127,227,255,.55)" : "rgba(255,210,74,.6)";
      lienzo.lineWidth = 2;
      lienzo.stroke();
      lienzo.globalAlpha = 0.94 * visible;
      lienzo.textAlign = "left";
      if (esMarca) {
        lienzo.fillStyle = "#9ef7ff";
        lienzo.font = "800 22px system-ui, sans-serif";
        lienzo.fillText("FULBITO", xSello + 20, ySello + 24);
        const anchoFulbito = lienzo.measureText("FULBITO").width;
        lienzo.fillStyle = "#ffffff";
        lienzo.fillText("ARENA", xSello + 20 + anchoFulbito + 8, ySello + 24);
        dibujarLogoDeCanal(lienzo, canalRef.current, xSello + 244, ySello + 9, 28);
      } else {
        lienzo.fillStyle = "#ffd24a";
        lienzo.font = "900 24px system-ui, sans-serif";
        lienzo.fillText("¿TU TORNEO ASÍ?", xSello + 20, ySello + 24);
        const anchoAviso = lienzo.measureText("¿TU TORNEO ASÍ?").width;
        lienzo.fillStyle = "#ffffff";
        lienzo.font = "800 22px system-ui, sans-serif";
        lienzo.fillText("fulbitoarena.com.ar", xSello + 34 + anchoAviso, ySello + 24);
      }
      lienzo.restore();
    }

    // Cuenta regresiva antes de salir al aire: los primeros cuadros que llegan al canal ya tienen
    // imagen, en vez de un rectangulo negro.
    if (cuentaRef.current > 0) {
      lienzo.fillStyle = "rgba(3,7,11,.72)";
      lienzo.fillRect(0, 0, ancho, alto);
      lienzo.textAlign = "center";
      lienzo.fillStyle = "#ffd24a";
      lienzo.font = "900 190px system-ui, sans-serif";
      lienzo.fillText(String(cuentaRef.current), ancho / 2, alto / 2 + 10);
      lienzo.fillStyle = "rgba(232,242,247,.92)";
      lienzo.font = "800 34px system-ui, sans-serif";
      // Ya al aire la cuenta es para el publico ("el sorteo empieza en 10"): por eso se dice distinto
      // que cuando todavia se esta saliendo.
      lienzo.fillText(alAire ? "EL SORTEO EMPIEZA EN" : "SALIENDO AL AIRE", ancho / 2, alto / 2 + 120);
      lienzo.textAlign = "left";
    }

    /*
     * ==========================================================================================
     * EL CIERRE DEL SORTEO: EL FIXTURE COMPLETO Y EL SALUDO A LOS EQUIPOS.
     * ==========================================================================================
     *
     * El sorteo termina y el publico se queda con una lista de zonas: lindo, pero no alcanza. Lo que
     * el equipo que acaba de salir sorteado quiere saber es CUANDO JUEGA Y CONTRA QUIEN, y el que
     * mira el canal quiere verlo tambien. Asi que cuando cae la ultima bolilla, el cuadro se da
     * vuelta y muestra el fixture entero -las cuatro zonas, sus equipos y las fechas de cada una-
     * y se despide deseandole suerte a todos.
     *
     * Las fechas NO se inventan ni se calculan de nuevo aca: salen de `fechasTodosContraTodos`, que
     * es la misma rotacion que arma el fixture que se guarda en la base. Si hubiera una segunda
     * implementacion, el fixture que sale al aire y el que se juega podrian no ser el mismo, y esa es
     * la peor clase de error: el que se ve.
     *
     * Se dibuja UNA vez, cuando el sorteo termina de verdad en esta pantalla, y dura lo que dura.
     * Despues el cuadro vuelve solo al tablero.
     */
    /* Los tiempos del cierre (`PUENTE_MS`, `CIERRE_MS`) viven arriba del archivo, en el modulo: se
       exportan porque el panel del aire los necesita para cortar la transmision. Ojo: `export` NO se puede
       poner aca adentro -esto es el cuerpo de la funcion de dibujo-; ya paso una vez y no compila. */
    const columnasDelCierre = tableroRef.current;
    const tableroCompleto =
      columnasDelCierre.length > 1 &&
      columnasDelCierre.every(
        (columna) => columna.equipos.length > 1 && columna.equipos.every((equipo) => !SIN_EQUIPO.test(equipo.shortName))
      );
    if (actual && typeof actual.index === "number" && typeof actual.total === "number" && actual.total > 0 && actual.index >= actual.total - 1) {
      vioLaUltimaBolillaRef.current = true;
    }
    /* EL PUENTE Y EL FIXTURE ARRANCAN JUNTOS. ESTO ES EL ARREGLO DE UNA REGRESION.
       El puente se dibujaba ANTES y RETRASABA la placa 2,6 s. Como la placa vive dentro de una ventana de
       26 s que arranca cuando termina el show, ese retraso se le descontaba al fixture: se recortaba, y si
       el tablero terminaba de llenarse tarde la placa no llegaba a entrar NUNCA. El dueño lo reporto tal
       cual: "ahora no se ve el fixture al final ni el logo de cierre".

       Ahora los dos relojes arrancan en el mismo instante y el puente se dibuja ENCIMA del arranque del
       fixture (mas abajo, despues de la placa). El publico ve lo mismo -la marca pegada al lente y despues
       el cuadro- pero el fixture conserva sus 26 segundos completos. */
    if (vioLaUltimaBolillaRef.current && tableroCompleto && !girandoRef.current && puenteDesdeRef.current === 0) {
      puenteDesdeRef.current = performance.now();
      // La placa arranca AHORA, no despues del puente.
      cierreDesdeRef.current = puenteDesdeRef.current;
      if (lienzo.canvas) lienzo.canvas.dataset.cierre = "en-curso";
    }

    const desdeElCierre = cierreDesdeRef.current ? performance.now() - cierreDesdeRef.current : -1;
    if (desdeElCierre >= 0 && desdeElCierre < CIERRE_MS) {
      // Entra y sale con un fundido: al canal nunca le llega un corte seco.
      lienzo.save();
      lienzo.globalAlpha = Math.min(1, desdeElCierre / 600) * Math.min(1, (CIERRE_MS - desdeElCierre) / 900);

      /* LA PLACA, EN SU PROPIO ARCHIVO.
         Vive en `lib/placa-de-cierre.ts` para poder mirarla sin hacer un sorteo entero cada vez: un
         arnes la dibuja en un lienzo suelto y la captura. Aca solo se la llama, con las MISMAS columnas
         que dibuja el tablero y el mismo `dibujarEscudo` que usa el aire. */
       /* QUE PLACA LE TOCA A ESTE TORNEO.
          La de zonas muestra la tabla y las fechas: es lo correcto cuando el fixture se juega dentro de
          cada zona y los cruces todavia no estan definidos (una copa no sabe QUE equipo de la zona A sale
          primero hasta que se juega, y dibujar "1A = Canals" seria inventar un clasificado: el peor error
          posible, porque se ve).
          En la ELIMINACION DIRECTA es al reves: los cruces YA estan sorteados y se conocen -la llave 1 es
          "Equipo 08 vs Equipo 12"-, asi que lo que corresponde es el CUADRO: el arbol de llaves con los
          conectores, que es lo que el dueño pedia ver al final del sorteo.
          Se distingue sin pedir un dato nuevo: en el tablero de la eliminacion cada columna es UNA llave
          y por eso trae exactamente DOS equipos. */
       const esCuadroDeLlaves =
         columnasDelCierre.length >= 2 && columnasDelCierre.every((columna) => columna.equipos.length === 2);

       if (esCuadroDeLlaves) {
         const cruces = columnasDelCierre.map((columna) => ({
           /* La plaza va VACIA a proposito: en la eliminacion directa los dos equipos ya estan sorteados y
              no hay "1A" ni "2B" que anunciar. Inventar una plaza seria anunciar un clasificado que no
              existe; la placa la omite cuando viene vacia. */
           local: {
             shortName: columna.equipos[0].shortName,
             nombre: columna.equipos[0].nombre,
             badgeUrl: columna.equipos[0].badgeUrl,
             plaza: ""
           },
           visitante: {
             shortName: columna.equipos[1].shortName,
             nombre: columna.equipos[1].nombre,
             badgeUrl: columna.equipos[1].badgeUrl,
             plaza: ""
           }
         }));
         dibujarPlacaDeLlaves(lienzo, {
           ancho,
           alto,
           canal: canalRef.current,
           cuadro: armarCuadro(cruces),
           dibujarEscudo,
           dibujarLogo,
           torneo: torneoRef.current,
           tiempo: desdeElCierre
         });
       } else {
         dibujarPlacaDeCierre(lienzo, {
           ancho,
           alto,
           canal: canalRef.current,
           columnas: columnasDelCierre,
           dibujarEscudo,
           dibujarLogo,
           torneo: torneoRef.current
         });
       }

       lienzo.restore();
     }

    /* EL PUENTE, AHORA ENCIMA DEL ARRANQUE DEL FIXTURE (arriba esta el por que de la mudanza).
       Se dibuja DESPUES de la placa: si fuera antes, la placa lo taparia y la marca no se veria nunca. */
    const desdeElPuente = puenteDesdeRef.current ? performance.now() - puenteDesdeRef.current : -1;
    if (desdeElPuente >= 0 && desdeElPuente < PUENTE_MS) {
      const alfa = Math.min(1, desdeElPuente / 450) * Math.min(1, (PUENTE_MS - desdeElPuente) / 600);
      lienzo.save();
      lienzo.fillStyle = `rgba(3,8,13,${(0.78 * alfa).toFixed(3)})`;
      lienzo.fillRect(0, 0, ancho, alto);
      // Semitransparente: marca de agua sobre el vidrio, no un cartel pegado. Se pide sin preguntar si esta
      // lista: si todavia no lo esta, esta misma llamada es la que carga la imagen.
      lienzo.globalAlpha = alfa * 0.55;
      dibujarLogo(lienzo, ancho / 2, alto * 0.42, 210);
      lienzo.globalAlpha = alfa;
      lienzo.textAlign = "center";
      lienzo.fillStyle = "#ffd24a";
      lienzo.font = "900 48px system-ui, sans-serif";
      lienzo.fillText("FULBITO LATAM", ancho / 2, alto * 0.42 + 168);
      lienzo.fillStyle = "rgba(226,236,245,.72)";
      lienzo.font = "600 21px system-ui, sans-serif";
      lienzo.fillText("EL SORTEO OFICIAL EN VIVO", ancho / 2, alto * 0.42 + 208);
      lienzo.textAlign = "left";
      lienzo.restore();
    }
    /* Y SE AVISA CUANDO EL CIERRE TERMINA DE VERDAD, en el propio elemento del lienzo.
       El panel del aire corta la transmision siete segundos despues de esto. Antes lo calculaba sumando
       tiempos desde que el show dejaba de estar en marcha, y esa cuenta no puede saber cuanto tarda el
       tablero en completarse: podia cortar antes de que la placa terminara. Esto es el dato real -lo que el
       cuadro esta dibujando-, no una estimacion, y no necesita ningun canal nuevo: es un atributo del
       lienzo. */
    if (lienzo.canvas && desdeElCierre >= CIERRE_MS && lienzo.canvas.dataset.cierre !== "listo") {
      lienzo.canvas.dataset.cierre = "listo";
    }

    relojRef.current = window.requestAnimationFrame(dibujar);
  }, [dibujarEscudo, dibujarLogo, escudo, piezasDeVoz, reloj]);

  /**
   * Dibuja desde que aparece, no desde que se transmite.
   *
   * En el panel de la app es la maquina del sorteo; en el aire es exactamente lo que sale. En los dos
   * casos tiene que estar pintada de entrada: el que va a transmitir mira y confirma con los ojos que
   * no hay nada suyo adentro, y en el canal los primeros cuadros ya tienen imagen.
   */
  useEffect(() => {
    desdeRef.current = Date.now();
    dibujar();
    return () => {
      if (relojRef.current) {
        window.cancelAnimationFrame(relojRef.current);
        relojRef.current = null;
      }
    };
  }, [dibujar]);

  return (
    <canvas
      className="draw-machine-canvas"
      height={720}
      ref={(nodo) => {
        cuadroRef.current = nodo;
        if (typeof ref === "function") ref(nodo);
        else if (ref) ref.current = nodo;
      }}
      width={1280}
    />
  );
});
