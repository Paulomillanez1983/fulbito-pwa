"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { CircleStop, Play, RadioTower } from "lucide-react";

import { sonidoDelSorteo } from "@/lib/draw-audio";
import type { BolillaSorteada } from "@/lib/draw-panel";
import { frasesDelSorteo, piezasDelRelato, VOZ_APAGADA } from "@/lib/relato";
// La voz se baja ya generada desde el servidor (ver `lib/voz-servidor.ts`); mismo nombre para no
// tocar el resto del panel.
import { vozDelServidor as vozLocal } from "@/lib/voz-servidor";

/**
 * EL AIRE DEL SORTEO: EL CONTROL, NO OTRA MAQUINA.
 *
 * Aca vivia un SEGUNDO bolillero: este panel dibujaba su propio `DrawMachineCanvas` mientras el panel
 * del sorteo mostraba el suyo. Dos maquinas en la misma pantalla, una grande arriba y una chica abajo,
 * y el dueno pregunto lo obvio: "no entiendo por que esta arriba el mas grande y abajo el mas chico".
 *
 * Decidido: el cuadro es UNO SOLO -el que esta a la vista en el panel del sorteo- y este componente lo
 * recibe por `cuadroRef` y lo captura. Lo que se transmite es, literalmente, el cuadro que el
 * organizador esta mirando: no hay una segunda copia que pueda quedar distinta.
 *
 * Por que se puede transmitir sin filtrar nada: la unica fuente de imagen es ese canvas. No se pide
 * camara (`getUserMedia`), no se pide la pantalla del telefono (`getDisplayMedia`) y no se copia el DOM
 * (`html2canvas`). Lo que el codigo no dibuja, no sale.
 *
 * El camino al canal es el de un partido: el ofrecimiento va a `/api/live/puente/whip`, que verifica el
 * permiso y le agrega las credenciales; el video viaja del telefono al puente (MediaMTX) por UDP y de
 * ahi sale por RTMP, al canal de Kick o al de YouTube.
 */

export type DrawAirEstado = "listo" | "conectando" | "al-aire" | "error";

export function DrawBroadcast({
  canal,
  cuadroRef,
  enMarcha,
  isReady,
  onAire,
   onArrancarShow,
   onCanal,
   onReproducirGuardado,
   onSortearOficial,
   tieneSorteoGuardado,
   tournamentId,
   destinos,
   equiposDeVoz
}: {
  /** Las palabras que puede llegar a decir el relator ("Zona B", "Llave 12"): con ellas se generan las piezas. */
  destinos: string[];
  /** Los equipos anotados, con el nombre corto que usa el sorteo. */
  equiposDeVoz: Array<{ nombre?: string; shortName: string }>;
  /* El canal es del que manda, no de este panel: el aviso previo tiene que mandar al MISMO canal por
     el que sale la transmision, y con dos estados distintos podrian decir cosas distintas. */
  canal: "kick" | "youtube";
  onCanal: (canal: "kick" | "youtube") => void;
  /** El cuadro de la app: el unico. De aca sale la imagen. */
  cuadroRef: RefObject<HTMLCanvasElement | null>;
  /** Si el show ya esta corriendo (las bolillas girando). */
  enMarcha: boolean;
  /** El cupo esta completo: el sorteo de verdad se hace con el boton del bolillero. */
  isReady: boolean;
  /** Le avisa a la app el estado del aire, para que el boton diga lo mismo. */
  onAire?: (estado: DrawAirEstado, cuenta: number, segundos: number) => void;
  /** Arranca el show: el boton hace las dos cosas, girar y salir. */
  onArrancarShow: () => void;
   /** El cupo esta completo: la cuenta termina y se hace el sorteo de verdad. */
   onSortearOficial: () => void;
   /** El torneo ya tiene su sorteo guardado: hay que CONTARLO, no volver a sortearlo. */
   tieneSorteoGuardado?: boolean;
   /** Reproduce el show sobre el sorteo que ya esta guardado (las bolillas salen igual). */
   onReproducirGuardado?: () => void;
   tournamentId: string;
 }) {
  const equipoRef = useRef<RTCPeerConnection | null>(null);
  const salidaRef = useRef<MediaStream | null>(null);

  const [cuenta, setCuenta] = useState(0);
  const [detalle, setDetalle] = useState("Sale solo el gráfico del sorteo. Nada del teléfono.");
  const [estado, setEstado] = useState<DrawAirEstado>("listo");
  const [segundos, setSegundos] = useState(0);
  /**
   * LA TRAZA YA NO SE MUESTRA. Estuvo un tiempo a la vista para diagnostico, pero el organizador no tiene
 * por que leer `guardado=… · cupo=… · canal=… · rama=…`: es lenguaje tecnico en la pantalla del que
 * maneja el torneo. `traza` se sigue anotando por dentro para poder diagnosticar, pero no se publica.
   *
   * Por que existe: el boton del aire no daba NINGUNA senal cuando no hacia nada, asi que no habia forma
   * de saber -ni desde el telefono ni desde una captura- si el problema era el permiso, el cupo, el
   * sorteo guardado o el propio aire. Esto deja escrito en el panel que rama tomo y con que estado, para
   * que una sola captura alcance.
   */
  const [traza, setTraza] = useState("");

  /**
   * EL SELECTOR DE TORNEO.
   *
   * Por que existe: este panel trabajaba siempre sobre el torneo que la app elegia sola, asi que el
   * organizador no tenia forma de decir "quiero manejar este otro". Ahora elige de una lista, y todo lo
   * que hay arriba -el bolillero, el tablero, el boton de sortear- pasa a ser el del torneo elegido.
   *
   * Cada torneo trae su `sorteado`, que es el dato que decide si el boton de sortear queda habilitado o
   * inhabilitado. La lista la arma el servidor con la sesion del usuario (ver `GET /api/tournaments`), asi
   * que solo aparecen los torneos que esta cuenta maneja.
   */
  const [torneos, setTorneos] = useState<Array<{ id: string; nombre: string; sorteado: boolean; bolillas?: BolillaSorteada[] }>>([]);

  useEffect(() => {
    let vivo = true;
    void fetch("/api/tournaments")
      .then((respuesta) => (respuesta.ok ? respuesta.json() : { torneos: [] }))
      .then((datos: { torneos?: Array<{ id: string; nombre: string; sorteado: boolean; bolillas?: BolillaSorteada[] }> }) => {
        if (vivo && Array.isArray(datos.torneos)) setTorneos(datos.torneos);
      })
      // Si la lista no llega, el panel sigue funcionando con el torneo de siempre: el selector es un
      // atajo, no un requisito.
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  /**
   * CAMBIAR DE TORNEO ES CAMBIAR LA DIRECCION, y no un estado interno.
   *
   * Se navega a `?torneo=<id>` porque ese parametro ya existe y ya hace exactamente esto: la app entera
   * -los equipos, la tabla, los partidos y este panel- pasa a ser la del torneo pedido, y los datos los
   * vuelve a traer el servidor. Guardarlo en un estado local dejaria media pantalla en un torneo y media
   * en el otro.
   *
   * Se conserva la pestaña en la que esta el usuario; si no hay ninguna, se pide Inicio, que es donde
   * vive este panel.
   */
  /**
   * LA VOZ DEL RELATO SE PREPARA ACA, ANTES DEL AIRE, Y SU ESTADO SE VE.
   *
   * POR QUE ACA Y NO EN EL CUADRO
   *
   * Porque el cuadro se desmonta apenas el torneo tiene un sorteo guardado -lo reemplaza la tarjeta de
   * "Sorteo finalizado"- y este panel, en cambio, esta montado todo el rato que el organizador mira la
   * pantalla. Ese rato es la unica oportunidad de generar las piezas: si el cuadro fuera el unico que las
   * pide, con un sorteo ya hecho no se generarian nunca.
   *
   * POR QUE IMPORTA TANTO
   *
   * De las dos voces que hay, **solo la voz libre viaja al canal**: se arma con piezas generadas en el
   * propio telefono y sale por el motor de sonido. La otra -la del aparato- se escucha en la habitacion y
   * NO llega al video. Si las piezas no estan listas a la hora de salir, el relato cae a la del aparato y
   * **la transmision sale sin voz**, aunque en el lugar se escuche perfecto. Es un sintoma que no se ve
   * hasta que alguien mira el video, asi que el estado tiene que estar a la vista ANTES de transmitir.
   */
  /* LAS ORACIONES ENTERAS, SI EL SORTEO YA ESTA HECHO.
     El servidor manda quien salio en cada bolilla y a donde fue (`GET /api/tournaments`), y con eso cada
     bolilla tiene SU frase completa en lugar de cuatro audios pegados. Sale de la lista que ya se pide
     para el selector, asi que no agrega una consulta ni depende de que el cuadro este montado. */
  const bolillas = torneos.find((torneo) => torneo.id === tournamentId)?.bolillas ?? [];
  const frases = frasesDelSorteo({ bolillas });
  const piezasRef = useRef({ equipos: equiposDeVoz, destinos, frases });
  piezasRef.current = { equipos: equiposDeVoz, destinos, frases };
  const firmaDeVoz = `${equiposDeVoz.map((equipo) => equipo.shortName).join("|")}@${destinos.join("|")}@${bolillas
    .map((bolilla) => `${bolilla.shortName}${bolilla.destino}`)
    .join("|")}`;

  /* LA CUENTA REGRESIVA DEL RELATO.
     La voz se genera en el telefono y tarda, y hasta que esta pronta el relato NO sale en el video. El
     organizador se quedaba leyendo "Preparando la voz..." sin saber cuanto faltaba, que es lo mismo que no
     decirle nada. Aca se estima con lo que se MIDE en este aparato: se anota cuanto arranco y cuantas
     piezas habia, y con el ritmo real (piezas por segundo) se calcula lo que falta para el total. No es un
     numero inventado ni un adorno: es el ritmo de este telefono, y se corrige solo mientras avanza. */
  const [faltan, setFaltan] = useState<number | null>(null);
  useEffect(() => {
    let reloj: { t: number; cuantas: number } | null = null;
    const mirar = window.setInterval(() => {
      const motor = vozLocal();
      if (!motor) return;
      const cuantas = motor.cuantas();
      const ahora = Date.now();
      if (motor.estado() === "lista" || cuantas === 0) {
        if (motor.estado() === "lista") setFaltan(null);
        return;
      }
      const total = piezasDelRelato(piezasRef.current).length;
      if (!reloj) {
        reloj = { t: ahora, cuantas };
        return;
      }
      const hechas = cuantas - reloj.cuantas;
      if (hechas <= 0) return;
      const porMilisegundo = hechas / (ahora - reloj.t);
      const restantes = Math.max(0, total - cuantas);
      /* Si ya no quedan piezas NO se borra la cuenta: se deja la ultima. Medido en el telefono, la cuenta
         aparecia y despues desaparecia mientras el aviso seguia diciendo "Preparando..." -y eso pasa
         porque quedan piezas por generar y lo que falta es la descarga del modelo de voz, que no es una
         pieza-. Una cuenta que se esfuma deja al organizador peor que antes: no sabe si falta poco o si se
         rompio. La cuenta se borra recien cuando el estado dice "lista". */
      if (restantes > 0) setFaltan(Math.max(1, Math.round(restantes / porMilisegundo / 1000)));
    }, 1500);
    return () => window.clearInterval(mirar);
  }, []);

  const [vozEstado, setVozEstado] = useState("sin-empezar");

  useEffect(() => {
    if (!piezasRef.current.equipos.length) return;
    let vivo = true;
    // Con la voz apagada no se prepara nada: no hay espera ni trabajo de mas (ver `VOZ_APAGADA`).
    if (VOZ_APAGADA) return;
    void vozLocal()?.preparar(piezasDelRelato(piezasRef.current));
    // El estado se mira aparte porque la generacion es larga y no avisa: lo unico que se puede hacer es
    // preguntarle cada tanto como va.
    const mirar = window.setInterval(() => {
      if (vivo) setVozEstado(vozLocal()?.estado() ?? "sin-motor");
    }, 1200);
    return () => {
      vivo = false;
      window.clearInterval(mirar);
    };
  }, [firmaDeVoz]);

  /*
    CON LA VOZ A MEDIO HACER NO SE SALE AL AIRE. ESTE ERA EL AGUJERO POR EL QUE SE PERDIA LA VOZ.

    La unica voz que llega al canal es la que viene en audio y pasa por el motor de sonido. Si el relato
    todavia no tiene sus audios, cae al respaldo del aparato -`speechSynthesis`-, que sale por el parlante
    y NO se puede capturar: el organizador la escucha en la app y el canal sale mudo. Es exactamente lo
    que paso al aire.

    Preparar la voz de un torneo entero tarda minutos la primera vez (el motor tarda unos 5 segundos por
    frase y un sorteo tiene decenas). Con el boton encendido, alcanzaba con apurarse para transmitir sin
    voz, sin que nada lo impidiera. Ahora el boton espera y dice cuanto falta.

    OJO con "sin-empezar": eso quiere decir que no hay frases que preparar -un torneo de prueba sin
    equipos, por ejemplo-, y en ese caso NO se puede dejar el boton apagado para siempre.
  */
  const vozPendiente = vozEstado === "bajando" || vozEstado === "generando";

  const cambiarDeTorneo = useCallback((id: string) => {
    if (!id || id === tournamentId) return;
    const destino = new URL(window.location.href);
    destino.searchParams.set("torneo", id);
    if (!destino.searchParams.get("tab")) destino.searchParams.set("tab", "home");
    window.location.assign(destino.toString());
  }, [tournamentId]);

  const reloj = useCallback((total: number) => {
    const m = Math.floor(total / 60).toString().padStart(2, "0");
    const s = Math.floor(total % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }, []);

  // El reloj de la sesion: corre mientras se esta al aire.
  useEffect(() => {
    if (estado !== "al-aire") return;
    const latido = window.setInterval(() => setSegundos((n) => n + 1), 1000);
    return () => window.clearInterval(latido);
  }, [estado]);

  // La app necesita saber lo mismo que dice este panel: si no, el boton de arriba mentiria.
  useEffect(() => {
    onAire?.(estado, cuenta, segundos);
  }, [cuenta, estado, onAire, segundos]);

  /**
   * Le pide al navegador H.264 primero: es lo que el puente puede reenviar por RTMP. Es la MISMA
   * funcion que usa la transmision de un partido: si el puente reenvia bien una cosa y la otra no, no
   * tiene sentido que cada pantalla elija su codec por su cuenta.
   */
  const preferirH264 = useCallback((equipo: RTCPeerConnection) => {
    const codecs = RTCRtpSender.getCapabilities("video")?.codecs ?? [];
    const h264 = codecs.filter((codec) => codec.mimeType.toLowerCase() === "video/h264");
    if (!h264.length) return;
    const resto = codecs.filter((codec) => codec.mimeType.toLowerCase() !== "video/h264");
    for (const transceptor of equipo.getTransceivers()) {
      if (transceptor.sender.track?.kind === "video" && "setCodecPreferences" in transceptor) {
        transceptor.setCodecPreferences([...h264, ...resto]);
      }
    }
  }, []);

  /** Corta la transmision, NO el dibujo: el lienzo sigue pintado y listo para volver a salir. */
  const cortar = useCallback(() => {
    sonidoDelSorteo()?.callar();
    equipoRef.current?.close();
    equipoRef.current = null;
    salidaRef.current?.getTracks().forEach((pista) => pista.stop());
    salidaRef.current = null;
    setCuenta(0);
    setEstado("listo");
    setDetalle("Se cortó la transmisión. El gráfico sigue listo para volver a salir.");
  }, []);

  /**
   * EL CORTE AUTOMATICO: SIETE SEGUNDOS DESPUES DE LA PLACA.
   *
   * POR QUE ACA Y NO EN EL CUADRO. El cuadro sabe cuando termina su placa, pero el que manda en el aire es
   * este panel: es el dueño del WebRTC y de `cortar`. Avisar desde el cuadro obligaba a cruzar el dato por
   * `arena-experience` -que esta al limite de su tamaño- y por tres archivos. Aca alcanza con lo que YA
   * llega: `enMarcha` es el show corriendo, y el instante en que deja de estarlo es exactamente cuando la
   * placa entra en pantalla. Se corta lo que dura el cierre completo (el puente de la marca mas la placa)
   * mas los siete segundos que pidio el dueño.
   *
   * NO HAY QUE ELEGIR POR TIPO DE SORTEO, y eso es lo bueno: la placa arranca cuando el show termina de
   * verdad, asi que el corte se acomoda solo al torneo de 4, de 16 o de 32 sin contar partidos ni bolillas.
   *
   * Y NO PUEDE CORTAR DE MAS: si nada esta al aire no hace nada, y si el organizador corta a mano el
   * temporizador se cae solo, porque al dejar de estar "al-aire" este efecto se limpia.
   */
  /* EL CORTE AUTOMATICO: SIETE SEGUNDOS DESPUES DE QUE EL CUADRO TERMINA DE VERDAD.
     El aviso lo da el PROPIO CUADRO: mientras dibuja la placa escribe `data-cierre="en-curso"` y cuando el
     cierre termina lo pasa a `"listo"` sobre el elemento del lienzo.
     Antes esto se calculaba sumando tiempos desde que el show dejaba de estar en marcha, y esa cuenta no
     puede saber cuanto tarda el tablero en completarse: podia cortar la transmision con la placa todavia
     en pantalla -que es exactamente el "no se ve el fixture al final ni el logo de cierre" del dueño-. Con
     el dato real del cuadro, el corte cae siempre siete segundos despues del cierre, sea el torneo de 4, de
     16 o de 32.
     Se mira cada medio segundo y se corta UNA sola vez. Si nada esta al aire no hace nada, y si el
     organizador corta a mano el temporizador se cae solo. */
  const corteYaPedidoRef = useRef(false);
  const corteAutomaticoRef = useRef(0);
  useEffect(() => {
    if (estado !== "al-aire") {
      window.clearTimeout(corteAutomaticoRef.current);
      corteYaPedidoRef.current = false;
      return;
    }
    const mirar = window.setInterval(() => {
      if (corteYaPedidoRef.current) return;
      if (cuadroRef.current?.dataset.cierre !== "listo") return;
      corteYaPedidoRef.current = true;
      const segundos = 7;
      setDetalle(`El sorteo terminó. La transmisión se corta sola en ${segundos} segundos.`);
      corteAutomaticoRef.current = window.setTimeout(cortar, segundos * 1000);
    }, 500);
    return () => window.clearInterval(mirar);
  }, [cortar, estado]);

  async function salirAlAire() {
    // Desde el toque se mide la cuenta: el publico tiene que ver el cierre de la cuenta, no el final.
    const toque = performance.now();

    /*
      PRIMERO EL SHOW EN PANTALLA, DESPUES LA CAPTURA.
      Con el torneo ya sorteado y el show quieto, el panel dibuja la tarjeta "Sorteo finalizado" EN LUGAR
      del bolillero (ver `drawCompleted`), asi que no hay lienzo que capturar. Por eso, cuando hay sorteo
      guardado, el show se arranca ANTES de capturar: eso monta el lienzo. Sin esto, transmitir un torneo
      ya sorteado -el caso normal: se sortea y despues se transmite- respondia "No se encontro el grafico
      del sorteo", que es un callejon sin salida: desde ahi no habia nada que hacer.
      Se espera a que el lienzo exista, con un tope, para no colgar el boton si algo no monta.
    */
    if (tieneSorteoGuardado && !enMarcha) {
      setEstado("conectando");
      setDetalle("Preparando el show del sorteo…");
      onReproducirGuardado?.();
      const limite = performance.now() + 2500;
      while (!cuadroRef.current && performance.now() < limite) {
        await new Promise((seguir) => window.requestAnimationFrame(() => seguir(null)));
      }
    }

    const cuadro = cuadroRef.current;
    if (!cuadro) {
      setEstado("error");
      setDetalle("No se encontró el gráfico del sorteo. Cerrá y volvé a abrir la pantalla.");
      return;
    }
    try {
      setEstado("conectando");
      setDetalle("Conectando con el puente…");

      const salida = cuadro.captureStream(30);
      salidaRef.current = salida;

      const equipo = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      equipoRef.current = equipo;
      /* EL SONIDO VA DENTRO DEL MISMO FLUJO QUE EL VIDEO. ESTO ES EL ARREGLO DE "EN KICK NO SE ESCUCHA".
         Antes la pista de audio se agregaba con un flujo PROPIO, armado aparte solo para ella, o sea
         separada de la del video. El telefono la escuchaba igual -el motor de sonido tambien suena en el
         parlante, ver `lib/draw-audio.ts`-, pero el puente que reenvia a Kick toma los datos del primer
         flujo: se quedaba con el video y TIRABA EL AUDIO. Por eso el dueño reporto exactamente eso: "la voz
         se escucha cuando el sorteo esta dentro del celular, pero en la transmision de Kick no se escucha".
         Ahora la pista se suma al flujo del video ANTES de armar el equipo, asi que las dos viajan juntas en
         la misma seccion del SDP y el puente no tiene de donde elegir. */
      const pistaDeAudio = sonidoDelSorteo()?.pistaDeAudio();
      if (pistaDeAudio && !salida.getAudioTracks().length) salida.addTrack(pistaDeAudio);
      for (const pista of salida.getTracks()) equipo.addTrack(pista, salida);
      preferirH264(equipo);

      /*
       * EL TOPE DEL BITRATE DEL SORTEO: MAS BAJO QUE EL DE UN PARTIDO, Y A PROPOSITO.
       *
       * La transmision de un partido ya tiene su tope (3 Mbps, ver `phone-broadcast`), pero la del
       * sorteo NO tenia ninguno: sin tope, WebRTC sube todo lo que la red le permita y con buena señal
       * puede pedir 6 u 8 Mbps. En el canal eso no se ve mejor -el techo lo pone Kick- y se lo llevan
       * la subida del telefono y el egreso de la maquina de Oracle, que es el recurso que hay que
       * cuidar: el puente reenvia el video tal cual, sin transcodificar, asi que cada Mbps de mas es
       * ancho de banda puro, de ida y de vuelta.
       *
       * Y no es el mismo numero que el de un partido, porque no es el mismo contenido. Un partido es
       * movimiento: 3 Mbps con la preferencia en "balanced". Esto es un tablero que casi no se mueve,
       * con nombres de equipos y numeros que hay que poder leer: **2 Mbps alcanzan y sobran** para
       * 720p30 de graficos, y con la preferencia en `maintain-resolution` el codificador prefiere
       * perder cuadros antes que desenfocar la letra (al reves que en un partido, donde un cuadro
       * perdido se nota y una letra un poco blanda no).
       *
       * El `contentHint` en "text" es el que cierra la cuenta: le dice al codificador que lo que hay
       * que cuidar es el detalle fino de las letras, asi que a igual bitrate la imagen sale mas nitida.
       * Se gasta menos y se ve mejor: no es una compensacion, es la misma decision.
       */
      try {
        const enviadorVideo = equipo.getSenders().find((item) => item.track?.kind === "video");
        if (enviadorVideo) {
          const parametros = enviadorVideo.getParameters();
          parametros.encodings = (parametros.encodings?.length ? parametros.encodings : [{}]).map((codificacion) => ({
            ...codificacion,
            maxBitrate: 2000000
          }));
          parametros.degradationPreference = "maintain-resolution";
          await enviadorVideo.setParameters(parametros);
        }
        const pistaDelCuadro = salida.getVideoTracks()[0];
        if (pistaDelCuadro && "contentHint" in pistaDelCuadro) pistaDelCuadro.contentHint = "text";
      } catch {
        // Si el telefono no deja tocar los parametros, el sorteo sale igual: esto mejora, no habilita.
      }

      const oferta = await equipo.createOffer();
      await equipo.setLocalDescription(oferta);
      await new Promise<void>((listo) => {
        if (equipo.iceGatheringState === "complete") return listo();
        const mirar = () => {
          if (equipo.iceGatheringState === "complete") {
            equipo.removeEventListener("icegatheringstatechange", mirar);
            listo();
          }
        };
        equipo.addEventListener("icegatheringstatechange", mirar);
        window.setTimeout(listo, 4000);
      });

      /* SI SE SALE POR YOUTUBE, PRIMERO HAY QUE CREAR LA PUBLICACION.
         En Kick la clave del canal publica sola: se empuja el video y sale. En YouTube no: el puente
         empuja a la clave FIJA del canal, y esa clave no muestra nada si no hay una publicacion
         esperandola. Por eso, eligiendo YouTube, se crea la publicacion antes de conectar: cuando
         llegue el video, ya hay donde mostrarlo. Si esto falla se avisa, que es mejor que salir al
         aire con la certeza de que nadie lo va a ver. */
      if (canal === "youtube") {
        const publicacion = await fetch("/api/live/youtube/sorteo", {
          body: JSON.stringify({ tournamentId }),
          headers: { "Content-Type": "application/json" },
          method: "POST"
        });
        if (!publicacion.ok) {
          const datos = (await publicacion.json().catch(() => null)) as { error?: string; reason?: string } | null;
          throw new Error(datos?.error ?? datos?.reason ?? `YouTube no acepto la transmision (${publicacion.status}).`);
        }
      }

      // El ofrecimiento va a una ruta nuestra: el servidor verifica el permiso y agrega las
      // credenciales del puente. El navegador nunca las ve.
      const respuesta = await fetch(
        `/api/live/puente/whip?tournamentId=${encodeURIComponent(tournamentId)}&canal=${canal}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/sdp" },
          body: equipo.localDescription?.sdp ?? ""
        }
      );
      if (!respuesta.ok) {
        const texto = (await respuesta.text()).trim();
        throw new Error(texto || `El puente respondió ${respuesta.status}.`);
      }
      await equipo.setRemoteDescription({ type: "answer", sdp: await respuesta.text() });

      try {
        await navigator.wakeLock?.request("screen");
      } catch {
        // Si el telefono no lo permite, igual se transmite: solo hay que no bloquearlo a mano.
      }

      /* PRIMERO AL AIRE, DESPUES LA CUENTA.
         Se pidio que el sorteo no sea tan inmediato y que los diez segundos se vean en el canal. Si la
         cuenta corriera antes de conectar, el publico se la perderia: cuando arranca el canal todavia
         no hay imagen. Entonces se sale al aire -el cuadro ya esta pintado, asi que el canal recibe
         imagen desde el primer cuadro- y recien ahi se cuenta 10..1. */
      setSegundos(0);
      setEstado("al-aire");
      /* LA CUENTA TERMINA A LOS 24 SEGUNDOS DEL TOQUE, y la cuenta se calcula sola.
         El vivo no aparece en el canal en el mismo instante en que se conecta: Kick (o YouTube) tarda
         unos segundos en mostrarlo. Si la cuenta fuera un numero fijo, el publico veria el final de la
         cuenta o una pantalla quieta, segun como venga la conexion.
         Midiendo desde el toque: si la conexion tarda poco, la cuenta es mas larga; si tarda mucho,
         mas corta. Lo que el publico ve al entrar es siempre el cierre de la cuenta, y cuando llega a
         cero arranca el sorteo. */
      const restante = Math.max(1, Math.round(24 - (performance.now() - toque) / 1000));
      setDetalle(`Al aire. El sorteo empieza en ${restante} segundos.`);
      for (let n = restante; n >= 1; n -= 1) {
        if (!equipoRef.current) return; // se corto mientras contaba
        setCuenta(n);
        sonidoDelSorteo()?.cuenta(n);
        await new Promise((seguir) => window.setTimeout(seguir, 1000));
      }
      setCuenta(0);

      /*
       * Y AHORA SI, EL SORTEO QUE EL PUBLICO VIENE A VER. Tres casos, y el orden importa:
       *
       * 1. El torneo YA TIENE su sorteo guardado -el caso normal: se sortea y despues se transmite-.
       *    Antes este caso caia en `onSortearOficial()`, que arranca con
       *    `if (!canManage || savedDraw) return;`: salia al aire, contaba 24...1 y despues NO hacia nada,
       *    sin avisar. El publico quedaba mirando un tablero quieto para siempre: "nunca sortea".
       *    Ahora se reproduce el sorteo guardado, que es lo unico que tiene sentido aca: no se vuelve a
       *    sortear (eso lo cuida la auditoria del 409) y las bolillas salen igual.
       * 2. El cupo esta completo y todavia no hay sorteo: se hace el sorteo de verdad.
       * 3. Si no, el ensayo, que igual se ve.
       */
      setTraza(
        tieneSorteoGuardado ? "guardado → reproducir" : isReady ? "cupo completo → sortear" : !enMarcha ? "ensayo → show" : "nada (ya estaba marchando)"
      );
      if (tieneSorteoGuardado) onReproducirGuardado?.();
      else if (isReady) onSortearOficial();
      else if (!enMarcha) onArrancarShow();

      setDetalle("Estás al aire. Lo que sale al canal es solo el gráfico del sorteo.");
    } catch (error) {
      cortar();
      setEstado("error");
      setDetalle(error instanceof Error ? error.message : "No se pudo empezar a transmitir.");
    }
  }

  useEffect(() => () => cortar(), [cortar]);

  return (
    <section className="draw-broadcast" aria-label="Transmitir el sorteo">
      <span className="draw-broadcast__kicker"><RadioTower size={14} />Transmitir en vivo</span>
      <p className="draw-broadcast__nota">
        Sale <b>solo el gráfico del sorteo</b>: el bolillero, la bolilla que sale y el tablero. No se
        ve tu pantalla, ni tus notificaciones, ni nada de tu teléfono.
      </p>

      {/*
        EL SELECTOR DE TORNEO. Solo aparece si hay mas de uno: con un solo torneo, un desplegable de una
        sola opcion es ruido. Cada opcion dice si ese torneo ya tiene su sorteo hecho, que es lo que el
        usuario necesita saber ANTES de elegirlo.
      */}
      {torneos.length > 1 ? (
        <label className="draw-broadcast__torneo">
          <span>Torneo que estás manejando</span>
          <select onChange={(evento) => cambiarDeTorneo(evento.target.value)} value={tournamentId}>
            {torneos.map((torneo) => (
              <option key={torneo.id} value={torneo.id}>
                {torneo.nombre}{torneo.sorteado ? " · ya sorteado" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="draw-broadcast__acciones">
        <div className="draw-broadcast__canal" role="group" aria-label="Canal">
          <button className={canal === "kick" ? "is-activo" : ""} onClick={() => onCanal("kick")} type="button">Kick</button>
          <button className={canal === "youtube" ? "is-activo" : ""} onClick={() => onCanal("youtube")} type="button">YouTube</button>
        </div>
        {estado === "al-aire" ? (
          <button className="is-cortar" onClick={cortar} type="button"><CircleStop size={15} />Cortar</button>
        ) : (
          /*
            CON EL SORTEO YA HECHO EL BOTON NO SE APAGA: TRANSMITE EL SHOW QUE YA EXISTE.

            Antes se apagaba, y era un resto de cuando este caso no funcionaba: se salia al aire, se
            contaba 24...1 y el tablero quedaba quieto, asi que apagarlo evitaba la confusion. Pero
            `salirAlAire()` ya lo resuelve bien -con el sorteo guardado reproduce el show que hay-, y
            apagarlo dejaba al organizador SIN NINGUNA forma de transmitir un torneo ya sorteado, que es
            el caso normal: se sortea y despues se transmite.

            Volver a SORTEAR sigue siendo invalido y lo cuida el 409 de la ruta. Lo que se transmite es
            el show guardado, que no toca la base.
          */
          <button className="is-primary" disabled={estado === "conectando" || vozPendiente} onClick={() => void salirAlAire()} type="button">
            <RadioTower size={15} />{estado === "conectando" ? "Conectando…" : estado === "error" ? "Reintentar" : vozPendiente ? (faltan ? `Preparando la voz · ~${faltan}s` : "Preparando la voz…") : tieneSorteoGuardado ? "Transmitir el show del sorteo" : isReady ? "Sortear y transmitir en vivo" : "Transmitir en vivo"}
            {/* La cuenta regresiva del relato, en el propio boton: es el que se aprieta para transmitir y el
                que hasta ahora no decia cuanto faltaba esperar. */
            }
            {faltan && !vozPendiente && vozEstado !== "lista" && vozEstado !== "sin-voz" && vozEstado !== "sin-motor" ? ` · relato en ~${faltan}s` : ""}
          </button>
        )}
      </div>

      {/*
        VER EL SHOW, SIN SALIR AL AIRE.

        Con el torneo ya sorteado el bolillero queda apagado ("Sorteo hecho", paso 2 en hecho), y hasta ahora
        el organizador NO tenia ninguna forma de volver a ver el sorteo: ni para revisarlo, ni para ensayar
        antes de transmitir, ni para mostrarselo a alguien. La unica salida era salir al aire a ciegas.

        Esto corre el show en la pantalla sobre el sorteo que ya esta guardado: misma animacion, mismos datos
        (las bolillas salen y el tablero se llena). Y como el canvas es EL MISMO que va al canal, lo que se ve
        aca es exactamente lo que se veria transmitiendo. No toca la base ni vuelve a sortear.
      */}
      {tieneSorteoGuardado && !enMarcha ? (
        <button className="is-ver-show" onClick={() => onReproducirGuardado?.()} type="button">
          <Play size={15} />Ver el show del sorteo
        </button>
      ) : null}

      {/* POR QUE EL BOTON ESTA APAGADO: dicho con todas las letras, para que no parezca una falla. */}
      {tieneSorteoGuardado ? (
        <p className="draw-broadcast__nota">
          Este torneo <b>ya tiene su sorteo hecho</b>. No se vuelve a sortear —es la auditoría del
          sorteo, y es lo que garantiza que lo que ya salió al aire no se pueda cambiar después—, pero
          sí se puede <b>transmitir el show de ese sorteo</b>: las bolillas salen igual, con los mismos
          datos guardados y sin tocar nada.
        </p>
      ) : null}

      <p className={estado === "error" ? "draw-broadcast__estado is-error" : "draw-broadcast__estado"}>
        <b>{estado === "al-aire" ? `Al aire · ${reloj(segundos)}` : estado === "conectando" ? "Conectando" : estado === "error" ? "No salió" : "Listo"}</b>
        <small>{detalle}</small>
      </p>

      {/* LA VOZ, A LA VISTA. Es la unica forma de que el organizador sepa si el relato va a salir en el
          video: la voz libre si, la del aparato no. Se dice antes de transmitir, no despues. */}
      {vozEstado === "lista" ? (
        <p className="draw-broadcast__estado">
          <small>Relato listo: la voz del sorteo sale en el video.</small>
        </p>
      ) : vozEstado === "sin-voz" || vozEstado === "sin-motor" ? (
        <p className="draw-broadcast__nota" data-voz="sin-voz">
          <b>Este teléfono no puede generar la voz del relato.</b> El sorteo sale igual, con su música y
          sus voces, pero <b>sin relator en el video</b>: el relato se escucha solo donde estás.
        </p>
      ) : (
        <p className="draw-broadcast__nota" data-voz="preparando">
          <b>Preparando la voz del relato…</b>
          {faltan ? <> <b>faltan ~{faltan} s</b>.</> : <> <b>unos segundos</b>.</>} Todavía no transmitas: hasta que diga{" "}
          <b>lista</b>, el relato se escuchará donde estás pero <b>no saldrá en el video</b>.
        </p>
      )}
    </section>
  );
}
