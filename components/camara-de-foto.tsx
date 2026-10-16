"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  CALIDAD_DE_CAPTURA,
  LADO_DE_CAPTURA,
  consejoDeLuz,
  medirLuz,
  promedioDeLuz,
  recorteCuadradoDelVideo,
  siluetaDeLaGuia,
  type LuzDeLaFoto
} from "@/lib/foto-con-camara";

/**
 * SACARSE LA FOTO ACA MISMO, CON UNA GUIA (16/10/2026)
 *
 * PEDIDO DEL DUENO: "si el usuario no tiene una foto que le guste y se quiere sacar una foto, el que la saque
 * y que tenga una guia, una silueta, para que quede perfecta en la card".
 *
 * POR QUE NO SE USA EL SELECTOR DE LA GALERIA CON `capture`. Existe -`<input capture="user">` abre la camara
 * del sistema-, pero la camara del sistema es una pantalla ajena: no se le puede poner la silueta, ni el
 * consejo de luz, ni forzar el encuadre cuadrado que la carta necesita. Y el encuadre es justo lo que hay que
 * controlar: el 8% de cada lado que la carta recorta se decide ACA.
 *
 * QUE MIRA LA GUIA, Y POR QUE ESOS NUMEROS. Salen de los presets (`lib/image-optimizer.ts`): la foto es
 * 640x640 y el avatar 320x320, los dos cuadrados, y la carta es 640x760. Con un origen cuadrado la carta
 * recorta los costados y nada mas, asi que la cabeza tiene que ir centrada y un poco arriba del medio. La
 * cuenta esta en `lib/foto-con-camara.ts` y la silueta se dibuja A PARTIR DE ELLA: no son numeros escritos
 * dos veces.
 *
 * LA FOTO SE ESPEJA, Y ES A PROPOSITO. La previa de una camara frontal se muestra como un espejo -asi uno se
 * reconoce-, y guardar la imagen SIN espejar daria una foto que no es la que la persona acaba de ver. Se
 * espeja en los dos lados: lo que ves es lo que se sube.
 *
 * LA CAMARA SE APAGA AL CERRAR. Parar las pistas del video es parte de cerrar: si no, la luz de la camara
 * queda prendida y parece que la app la dejo grabando.
 *
 * EL VIDEO LISTO NO SE ESPERA DE LA PROMESA DE `play()`, y esto se aprendio de un defecto propio, medido en el
 * telefono el 16/10/2026: `play()` puede quedar PENDIENTE para siempre -el navegador decide cuando arranca-, y
 * como la pantalla esperaba esa promesa, se quedaba en "Preparando la camara..." sin decir nada ni ofrecer
 * salida. Ahora "listo" se decide por los CUADROS: cuando el video tiene ancho, esta listo. Y si a los 8
 * segundos no hay imagen -permiso a medias, camara ocupada por otra app-, se dice y se ofrece elegir una foto
 * de la galeria. Nunca mas una pantalla trabada sin explicacion.
 */
const ESPERA_MAXIMA_DE_IMAGEN = 8000;

export function CamaraDeFoto({ onCapturar, onCerrar }: { onCapturar: (archivo: File) => void; onCerrar: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState("");
  const [sinImagen, setSinImagen] = useState(false);
  const [luz, setLuz] = useState<LuzDeLaFoto>("sin-datos");

  useEffect(() => {
    let activo = true;
    let stream: MediaStream | null = null;
    let reloj: number | null = null;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          if (activo) setError("Desde acá no podemos abrir tu cámara. Elegí una foto tuya.");
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "user", height: { ideal: 1280 }, width: { ideal: 1280 } }
        });
        if (!activo) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          /*
           * `muted` SE PONE COMO PROPIEDAD, Y ES LA DIFERENCIA ENTRE QUE HAYA IMAGEN O NO (16/10/2026).
           *
           * En React, `muted` en el JSX queda como ATRIBUTO, y la politica de reproduccion automatica de los
           * navegadores mira la PROPIEDAD `video.muted`. Un video que el navegador considera con sonido no se
           * reproduce solo: `play()` queda pendiente o se rechaza, y la camara se ve NEGRA aunque el permiso
           * este dado y el stream exista. Justo lo que se midio en el telefono. Se pone en los dos lados para
           * no depender de como lo trate esta version de React.
           */
          video.muted = true;
          video.defaultMuted = true;
          video.srcObject = stream;
          /* NO se espera: si el navegador la deja pendiente, no puede bloquear la pantalla. */
          void video.play().catch(() => null);
        }
        /* El aviso que faltaba: si no hay imagen, se dice y se ofrece la salida. */
        reloj = window.setTimeout(() => {
          if (activo && (videoRef.current?.videoWidth ?? 0) === 0) setSinImagen(true);
        }, ESPERA_MAXIMA_DE_IMAGEN);
      } catch {
        /* El permiso negado y la camara ocupada caen los dos aca, y la salida es la misma. */
        if (activo) setError("No pudimos abrir tu cámara. Elegí una foto tuya.");
      }
    })();

    return () => {
      activo = false;
      if (reloj) window.clearTimeout(reloj);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  /* Los cuadros son el anuncio de que la camara esta viva: se escuchan sus eventos, no una promesa. */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const cuandoHayaImagen = () => {
      if (video.videoWidth > 0) {
        setListo(true);
        setSinImagen(false);
      }
    };
    video.addEventListener("canplay", cuandoHayaImagen);
    video.addEventListener("loadedmetadata", cuandoHayaImagen);
    cuandoHayaImagen();
    return () => {
      video.removeEventListener("canplay", cuandoHayaImagen);
      video.removeEventListener("loadedmetadata", cuandoHayaImagen);
    };
  }, []);

  useEffect(() => {
    if (!listo) return;
    const latido = window.setInterval(() => {
      const video = videoRef.current;
      if (!video?.videoWidth) return;
      const lienzo = document.createElement("canvas");
      lienzo.width = 32;
      lienzo.height = 32;
      const contexto = lienzo.getContext("2d");
      if (!contexto) return;
      /* Se mide la luz de LO QUE SE VA A CAPTURAR -el cuadrado central-, no de todo el cuadro. */
      const recorte = recorteCuadradoDelVideo(video.videoWidth, video.videoHeight);
      contexto.drawImage(video, recorte.x, recorte.y, recorte.ancho, recorte.alto, 0, 0, 32, 32);
      setLuz(medirLuz(promedioDeLuz(contexto.getImageData(0, 0, 32, 32).data)));
    }, 700);
    return () => window.clearInterval(latido);
  }, [listo]);

  const capturar = useCallback(async () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const recorte = recorteCuadradoDelVideo(video.videoWidth, video.videoHeight);
    /*
     * Se captura al lado mas grande de los dos: el preset mas grande es 640, asi que 1080 sobra y deja margen
     * para reencuadrar. Si la camara no llega a tanto, se usa su propio ancho y no se inventa nada.
     */
    const lado = Math.max(1, Math.min(LADO_DE_CAPTURA, recorte.ancho));
    const lienzo = document.createElement("canvas");
    lienzo.width = lado;
    lienzo.height = lado;
    const contexto = lienzo.getContext("2d");
    if (!contexto) return;
    contexto.imageSmoothingQuality = "high";
    /* El espejo, para que la foto sea la que se vio en la previa. */
    contexto.translate(lado, 0);
    contexto.scale(-1, 1);
    contexto.drawImage(video, recorte.x, recorte.y, recorte.ancho, recorte.alto, 0, 0, lado, lado);
    contexto.setTransform(1, 0, 0, 1, 0, 0);

    /*
     * WEBP PRIMERO, que es lo pedido: "se tiene que subir en WebP". El JPEG queda solo para un navegador que
     * no sepa escribir WebP -hoy casi ninguno-, porque quedarse sin foto es peor que subir un JPEG.
     *
     * El peso final lo decide despues el optimizador, que reescala a los tres presets; por eso aca se captura
     * con calidad alta y se guarda una sola vez.
     */
    const blob =
      (await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, "image/webp", CALIDAD_DE_CAPTURA))) ??
      (await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, "image/jpeg", 0.95)));
    if (!blob) return;

    const tipo = blob.type || "image/webp";
    const extension = tipo.includes("webp") ? "webp" : "jpg";
    /* El nombre no se le muestra a nadie -el campo dice "Foto elegida"-, pero igual va neutro: si algun dia
       aparece, no puede decir como se guarda por dentro. */
    onCapturar(new File([blob], `mi-foto.${extension}`, { type: tipo }));
  }, [onCapturar]);

  const silueta = siluetaDeLaGuia();
  const hombros = `M${silueta.hombroIzquierdo} 100 C${silueta.hombroIzquierdo + 5} ${silueta.cuelloY + 9} 32 ${
    silueta.cuelloY
  } 50 ${silueta.cuelloY} C68 ${silueta.cuelloY} ${silueta.hombroDerecho - 5} ${silueta.cuelloY + 9} ${
    silueta.hombroDerecho
  } 100 Z`;
  const consejo = consejoDeLuz(luz);

  return (
    <div aria-label="Sacarme una foto" className="camara-de-foto" role="dialog">
      <div className="camara-de-foto__caja">
        <header className="camara-de-foto__cabecera">
          <strong>Sacate una foto</strong>
          <button onClick={onCerrar} type="button">
            Cerrar
          </button>
        </header>

        {error ? (
          <>
            <p className="camara-de-foto__error" role="alert">
              {error}
            </p>
            <button className="camara-de-foto__galeria" onClick={onCerrar} type="button">
              Elegir una foto tuya
            </button>
          </>
        ) : (
          <>
            <div className="camara-de-foto__marco">
              <video autoPlay className="camara-de-foto__video" muted playsInline ref={videoRef} />
              <svg className="camara-de-foto__silueta" preserveAspectRatio="none" viewBox="0 0 100 100">
                <defs>
                  {/* El agujero por donde se ve la cara: todo lo demas se oscurece. */}
                  <mask id="camara-de-foto-fuera">
                    <rect fill="#fff" height="100" width="100" />
                    <ellipse
                      cx="50"
                      cy={silueta.cabezaCentroY}
                      fill="#000"
                      rx={silueta.cabezaAncho / 2}
                      ry={silueta.cabezaAlto / 2}
                    />
                    <path d={hombros} fill="#000" />
                  </mask>
                </defs>
                <rect fill="rgba(3, 8, 16, .58)" height="100" mask="url(#camara-de-foto-fuera)" width="100" />
                <ellipse
                  cx="50"
                  cy={silueta.cabezaCentroY}
                  fill="none"
                  rx={silueta.cabezaAncho / 2}
                  ry={silueta.cabezaAlto / 2}
                  stroke="rgba(255, 228, 122, .92)"
                  strokeWidth="0.7"
                />
                <path d={hombros} fill="none" stroke="rgba(255, 228, 122, .55)" strokeWidth="0.7" />
              </svg>
            </div>

            <p className="camara-de-foto__ayuda">Poné tu cara en la silueta y sacá la foto.</p>
            {consejo ? (
              <p className="camara-de-foto__luz" role="status">
                {consejo}
              </p>
            ) : null}
            {sinImagen ? (
              <>
                <p className="camara-de-foto__error" role="alert">
                  No estamos viendo tu cámara. Fijate que esté permitida, o elegí una foto tuya.
                </p>
                <button className="camara-de-foto__galeria" onClick={onCerrar} type="button">
                  Elegir una foto tuya
                </button>
              </>
            ) : null}
            {/*
              Si ya se aviso que no hay imagen, el disparo deshabilitado NO se muestra: decir "Preparando la
              camara..." debajo del aviso de que la camara no da imagen es contradecirse en la misma pantalla.
              La salida es una sola -la galeria-, y se ve una sola.
            */}
            {sinImagen ? null : (
              <button className="camara-de-foto__disparo" disabled={!listo} onClick={capturar} type="button">
                {listo ? "Sacar la foto" : "Preparando la camara..."}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
