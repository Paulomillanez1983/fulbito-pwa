import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

/**
 * Los materiales con los que se dibujan las placas de Fulbito Arena.
 *
 * Vive aparte porque ahora las usan dos placas: la horizontal que se ve al compartir el enlace
 * (`opengraph-image.tsx`) y la vertical que el profe se baja para el estado de WhatsApp o una
 * historia de Instagram. Las dos tienen que verse de la misma marca: mismo escudo, misma
 * tipografia, mismo azul de fondo. Si cada una cargara sus propios materiales, en dos meses se
 * parecen cada vez menos.
 *
 * Solo funciona en el runtime de Node (lee archivos del disco), y por eso quien las use tiene que
 * declarar `export const runtime = "nodejs"`.
 */

/**
 * El dominio que se imprime en las placas.
 *
 * ES A PROPOSITO UNA CONSTANTE PROPIA Y NO `NEXT_PUBLIC_SITE_URL`, aunque suenen a lo mismo y uno
 * tenga ganas de unificarlas.
 *
 * `NEXT_PUBLIC_SITE_URL` es infraestructura: la usa el login para armar a donde vuelve el usuario
 * despues de entrar con Google. Cambiarla por un dominio que todavia no resuelve no rompe una
 * placa: rompe el login de todo el mundo. Esto, en cambio, es lo que se imprime en una imagen.
 * Son dos cosas con dos consecuencias muy distintas si salen mal, asi que van separadas.
 *
 * `fulbitoarena.com.ar` YA RESUELVE y sirve la app (comprobado: A 64.29.17.65 / 64.29.17.1, HTTP 200
 * por Vercel). Las variantes con "v" —`fulvito.com.ar` y `fulvitoarena.com.ar`— NO existen: dan
 * NXDOMAIN. Es un dato que se consulta y no se recuerda, porque los dos nombres suenan igual al
 * dictarlos. Ver `scripts/verificar-dominios.mjs`, que es lo que contesta esto sin adivinar.
 */
export const DOMINIO_PUBLICO = "fulbitoarena.com.ar";

export const SITIO_VISIBLE = DOMINIO_PUBLICO;

/**
 * El techo para la foto del profe.
 *
 * Una foto de mas de esto haria perder mas tiempo dibujando que lo que aporta: el robot que pide
 * la placa (WhatsApp, Facebook) tiene paciencia limitada, y si tarda demasiado muestra el enlace
 * pelado, que es exactamente lo que estas placas vienen a evitar.
 */
export const LIMITE_FOTO_BYTES = 3_500_000;

/**
 * El techo de lo que se baja ANTES de procesarla. Es mas alto que el anterior a proposito: la foto
 * que llega puede ser un original de celular de varios megas, y el limite real se aplica despues de
 * achicarla. Si no se cortara tambien aca, un archivo enorme se comeria la memoria del servidor
 * antes de que sharp llegue a tocarlo.
 */
const LIMITE_CRUDO_BYTES = 12_000_000;

/** El lado maximo al que se achica una foto. Mas grande que esto no mejora ninguna placa. */
const LADO_MAXIMO_FOTO = 1200;

export const AZUL_MARCA = "#050b18";

export async function archivoComoDataUrl(rutaRelativa: string, tipo: string) {
  try {
    const bytes = await readFile(path.join(process.cwd(), rutaRelativa));
    return `data:${tipo};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

/**
 * La foto del profe, bajada y metida en la placa como data URL.
 *
 * Se baja nosotros y no se le pasa la URL a `next/og` para que la busque el, por dos razones: un
 * servidor de imagenes lento hace que la placa tarde, y si la URL es privada o pide credenciales,
 * del otro lado falla en silencio y sale una placa vacia.
 *
 * Devolver `null` NO es un error: es la placa sin foto, que se dibuja igual mas grande el nombre.
 */
/**
 * Recorta la foto a la ventana del panel: acercada, centrada en horizontal y anclada al techo.
 *
 * SE HACE EN TRES PASOS Y NO EN UNO porque la orientacion EXIF se aplica al DIBUJAR, no al leer los
 * metadatos: calcular la ventana con los metadatos de la foto sin rotar da un recorte corrido en las
 * fotos de celular, que son casi todas. Primero se endereza, despues se miden las medidas de verdad,
 * y recien ahi se calcula la ventana.
 */
async function recortarAlPanel(crudo: Buffer, panel: { ancho: number; alto: number; acercar?: number }) {
  const enderezada = await sharp(crudo).rotate().toBuffer();
  const meta = await sharp(enderezada).metadata();
  const anchoFoto = meta.width ?? 0;
  const altoFoto = meta.height ?? 0;
  if (!anchoFoto || !altoFoto) throw new Error("la foto no tiene medidas");

  const aspecto = panel.ancho / panel.alto;
  const acercar = panel.acercar ?? ACERCAMIENTO_DE_FOTO;

  /* La ventana se achica por el acercamiento y toma la forma del panel. Si al hacerlo se sale del
     ancho de la foto, manda el ancho y se recalcula el alto: nunca se pide una ventana que la foto
     no tiene, que es como `extract` devuelve un error o una imagen negra. */
  let altoVentana = Math.round(altoFoto / acercar);
  let anchoVentana = Math.round(altoVentana * aspecto);
  if (anchoVentana > anchoFoto) {
    anchoVentana = anchoFoto;
    altoVentana = Math.round(anchoVentana / aspecto);
  }

  return sharp(enderezada)
    .extract({
      left: Math.round((anchoFoto - anchoVentana) / 2),
      top: 0,
      width: anchoVentana,
      height: altoVentana
    })
    .resize(panel.ancho, panel.alto, { fit: "cover" })
    .jpeg({ quality: 82 })
    .toBuffer();
}

/**
 * Cuanto se ACERCA la foto en las placas.
 *
 * POR QUE HACE FALTA UN NUMERO FIJO, Y NO DEJAR QUE LO DECIDA LA FOTO. El usuario mando dos fichas
 * para comparar y dijo que le gustaba mas una que la otra. Las dos placas tienen el mismo diseno: lo
 * unico que cambiaba era el encuadre de la foto. Medido, las dos fotos estan normalizadas a 512x512,
 * asi que el recorte automatico era identico — la diferencia es que en una la cara ocupa casi todo
 * el cuadro y en la otra comparte el cuadro con el cuarto donde se saco.
 *
 * Con la regla vieja, la placa heredaba el encuadre de la foto: la ficha del retrato se veia como un
 * retrato y la de la foto casera se veia como una foto casera. Con un acercamiento fijo, las dos se
 * ven parecidas. Se probaron 1,15 / 1,25 / 1,30 / 1,35 sobre las dos fotos reales: 1,25 es el punto
 * donde la cara de la foto lejana crece de verdad y la del retrato no pierde nada.
 *
 * EL RECORTE VA ANCLADO AL TECHO (no centrado) y eso es lo que lo vuelve seguro: la ventana arranca
 * en el borde de arriba y come desde abajo. Asi arriba NUNCA se pierde nada —la cabeza entera
 * sobrevive en cualquier foto— y lo que se recorta es pecho y ambiente, que es lo prescindible.
 */
const ACERCAMIENTO_DE_FOTO = 1.25;

/**
 * La foto de la placa, ya recortada al panel y en JPEG.
 *
 * `recorte` es la geometria del panel donde va a ir: con ella se calcula la ventana sobre la foto
 * ORIGINAL y se escala al tamano final. Se recorta antes de escalar, y no al reves, por una razon
 * concreta que ya salio mal en una prueba: recortar despues de escalar obliga a calcular el sobrante
 * sobre el tamano real que devuelve el escalado, que no es el que se pidio, y el recorte termina
 * corrido hacia un costado.
 */
export async function fotoComoDataUrl(
  url: string | null,
  recorte?: { ancho: number; alto: number; acercar?: number }
) {
  if (!url) return null;
  try {
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!respuesta.ok) return null;

    const tipo = respuesta.headers.get("content-type") ?? "";
    if (!tipo.startsWith("image/")) return null;

    const crudo = Buffer.from(await respuesta.arrayBuffer());
    if (!crudo.length || crudo.length > LIMITE_CRUDO_BYTES) return null;

    /*
     * SE NORMALIZA A JPEG, Y ESTO NO ES UN LUJO: ES LA DIFERENCIA ENTRE UNA PLACA Y UN ERROR.
     *
     * Las fotos que sube la gente quedan guardadas en .webp (asi las guarda el alta de perfil), y
     * el dibujante que usa `next/og` (satori) NO sabe leer webp: tira "TypeError: u2 is not
     * iterable", la placa devuelve 500 y en WhatsApp aparece el enlace pelado. Se descubrio con la
     * primera ficha real, no con las de prueba: las de prueba no tenian foto.
     *
     * Pasar la foto por sharp la convierte a un formato que si entiende, y de paso la achica: una
     * foto de 4000 px de ancho no mejora una placa de 1200 y la hace mas lenta.
     *
     * Si sharp falla —formato raro, archivo corrupto, sharp no disponible— se devuelve null y la
     * placa se dibuja sin foto. Una placa sin foto sirve; una que devuelve 500, no.
     */
    const normalizada = recorte
      ? await recortarAlPanel(crudo, recorte)
      : await sharp(crudo)
          // respeta la orientacion EXIF: si no, las fotos de celular salen acostadas
          .rotate()
          .resize({ width: LADO_MAXIMO_FOTO, height: LADO_MAXIMO_FOTO, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 82 })
          .toBuffer();

    if (!normalizada.length || normalizada.length > LIMITE_FOTO_BYTES) return null;

    return `data:image/jpeg;base64,${normalizada.toString("base64")}`;
  } catch {
    return null;
  }
}

/**
 * La tipografia de marca, la misma que ya usan las otras placas del proyecto (Anton, SIL Open Font
 * License, en `public/fonts`).
 *
 * Si el archivo no esta, se sigue sin ella: `next/og` trae una por defecto. El nombre no queda con
 * el ancho de la marca, pero la placa sale.
 */
/**
 * Baja un archivo estatico del propio sitio, como respaldo.
 *
 * POR QUE HACE FALTA EL RESPALDO, Y NO ES TEORIA: en produccion, leer los archivos de `public/` con
 * `readFile` desde una funcion de Vercel NO siempre funciona, porque el empaquetado no incluye esa
 * carpeta para la funcion —los archivos de `public/` los sirve el CDN, no el servidor—. El
 * resultado fue una placa sin escudo: el logo estaba en el repositorio, se servia bien por HTTP, y
 * aun asi no aparecia en la imagen. Se veia a simple vista (el wordmark arrancaba pegado al margen,
 * sin el badge a la izquierda) pero no daba ningun error.
 *
 * El respaldo lo pide por HTTP al propio dominio, que es la via que SI anda en produccion. Cuesta
 * un pedido extra y solo se usa cuando la lectura del disco falla.
 */
async function desdeElSitio(ruta: string, tipo: string) {
  try {
    const respuesta = await fetch(`https://${DOMINIO_PUBLICO}${ruta}`, {
      signal: AbortSignal.timeout(6000),
      cache: "no-store"
    });
    if (!respuesta.ok) return null;
    const bytes = Buffer.from(await respuesta.arrayBuffer());
    if (!bytes.length || bytes.length > LIMITE_FOTO_BYTES) return null;
    return `data:${tipo};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

/**
 * Un material de marca se busca UNA vez por proceso, no una vez por placa.
 *
 * MEDIDO EN PRODUCCION EL 2026-10-05, y es buena parte del tiempo de la placa: en Vercel, leer
 * `public/` con `readFile` no funciona —los archivos de `public/` los sirve el CDN, no la funcion—,
 * asi que la tipografia y el escudo SIEMPRE caen al respaldo por HTTP. Medido con cronometro:
 * 170 KB de fuente en 0,48 s y 64 KB de escudo en 0,21 s, en CADA dibujo. Son archivos de la marca
 * y no cambian entre un pedido y el siguiente.
 *
 * NO SE GUARDA EL FALLO, a proposito: si la red se cae justo en el primer pedido, ese pedido sale
 * sin marca —como hasta hoy— pero el siguiente lo vuelve a intentar, en vez de arrastrar la placa
 * vacia hasta que la funcion se recicle.
 */
function unaVezPorProceso<T>(traer: () => Promise<T | null>) {
  let enCurso: Promise<T | null> | null = null;
  return (): Promise<T | null> => {
    if (!enCurso) {
      enCurso = traer().catch(() => null);
      void enCurso.then((valor) => {
        if (!valor) enCurso = null;
      });
    }
    return enCurso;
  };
}

const traerFuenteDeMarca = unaVezPorProceso(async () => {
  try {
    const delDisco = await readFile(path.join(process.cwd(), "public", "fonts", "anton-regular.ttf"));
    if (delDisco?.length) return delDisco;
  } catch {
    // Sigue por el respaldo: es el caso normal en produccion.
  }
  try {
    const respuesta = await fetch(`https://${DOMINIO_PUBLICO}/fonts/anton-regular.ttf`, {
      signal: AbortSignal.timeout(6000),
      cache: "no-store"
    });
    if (!respuesta.ok) return null;
    const bytes = Buffer.from(await respuesta.arrayBuffer());
    return bytes.length ? bytes : null;
  } catch {
    return null;
  }
});

export async function fuenteDeMarca() {
  return traerFuenteDeMarca();
}

/**
 * El escudo, para las placas.
 *
 * Primero intenta leerlo del disco (rapido) y si no, lo baja del propio sitio. La segunda via es la
 * que funciona en produccion: leer `public/` desde la funcion no es confiable, y sin este respaldo
 * las placas salian SIN LOGO, en silencio y sin error.
 */
const traerEscudo = unaVezPorProceso(async () => {
  const delDisco = await archivoComoDataUrl(
    path.join("public", "assets", "logo-fulbito-transparente.png"),
    "image/png"
  );
  if (delDisco) return delDisco;
  return desdeElSitio("/assets/logo-fulbito-transparente.png", "image/png");
});

export async function escudoComoDataUrl() {
  return traerEscudo();
}

/**
 * El bloque de marca de las placas: el escudo y el lockup "FULBITO ARENA / TORNEOS BARRIALES".
 *
 * VIVE ACA Y NO EN CADA PLACA PORQUE ES LO QUE MAS SE REPITE Y LO QUE MAS SE DESPEGA. Las dos
 * placas (la horizontal que se ve al compartir el enlace y la vertical que el profe sube al estado)
 * ya compartian los materiales —escudo, tipografia, azul— pero cada una armaba el lockup a mano, con
 * sus propios tamanos. Asi es como dos piezas de la misma marca empiezan a parecerse cada vez menos:
 * alguien toca una y se olvida de la otra. Ahora el bloque se dibuja en un solo lugar y cada placa
 * solo dice a que escala lo quiere.
 *
 * NO ES UN COMPONENTE DE REACT Y SE LLAMA COMO FUNCION. `next/og` dibuja con satori, que recorre el
 * arbol de elementos y NO ejecuta componentes: si esto se usara como `<BloqueDeMarca />`, satori
 * veria una etiqueta que no sabe dibujar. Llamandolo como funcion devuelve elementos planos, que es
 * lo unico que satori entiende.
 *
 * SI EL ESCUDO NO CARGO, SE DIBUJA LA MARCA IGUAL. Antes, cuando el escudo venia nulo, el bloque
 * desaparecia entero y la placa quedaba con el wordmark pegado al margen — sin marca, en silencio,
 * que es justo el defecto que ya paso una vez. Ahora cae en un anillo dorado con la inicial, asi que
 * la placa nunca se queda sin la marca, ni siquiera cuando falla la carga.
 */
export function bloqueDeMarca(
  escudo: string | null,
  opciones: { escudo?: number; titulo?: number; subtitulo?: number } = {}
) {
  const lado = opciones.escudo ?? 76;
  const titulo = opciones.titulo ?? 30;
  const subtitulo = opciones.subtitulo ?? 13;

  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      {escudo ? (
        <img alt="" height={lado} src={escudo} style={{ objectFit: "contain" }} width={lado} />
      ) : (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: lado,
            height: lado,
            border: "3px solid #f1c75b",
            borderRadius: 999,
            color: "#f1c75b",
            fontSize: Math.round(lado * 0.54),
            fontWeight: 900
          }}
        >
          F
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", marginLeft: Math.round(lado * 0.22) }}>
        <span style={{ fontSize: titulo, fontWeight: 900, letterSpacing: 3 }}>FULBITO ARENA</span>
        <span style={{ fontSize: subtitulo, fontWeight: 700, letterSpacing: 4, color: "#8fd8ff" }}>
          TORNEOS BARRIALES
        </span>
      </div>
    </div>
  );
}
