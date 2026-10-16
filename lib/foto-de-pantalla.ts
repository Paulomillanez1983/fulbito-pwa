"use client";

/**
 * ¿ESTA FOTO ES UNA CAPTURA DE PANTALLA? (16/10/2026)
 *
 * POR QUE EXISTE, medido en las fotos reales del equipo de prueba: de tres jugadores con foto, DOS habian
 * subido una foto de una pantalla en vez de una foto suya. Una era una captura del celular -con la barra de
 * estado y la de navegacion de Android adentro, y la interfaz de una app- y la otra era una foto de la
 * pantalla de un videojuego, con las lineas de escaneo del monitor. En un circulo de 34 pixeles las dos se
 * ven como una mancha, y el que las mira no piensa "subi una foto mala": piensa "la app se ve mal".
 *
 * Peor todavia: el recorte de fondo le ACERTABA a esas dos -el segmentador encuentra "una persona", la que
 * esta DENTRO de la pantalla- y fallaba en la unica foto real. O sea, sin este filtro, la app premiaba lo
 * que hay que rechazar.
 *
 * NO SE PUEDE ADIVINAR CON CERTEZA, y por eso la decision se toma con TRES senales que juntas son duras:
 *
 *   1. DATOS DE CAMARA. Un archivo salido de una camara trae marca, modelo y hora de captura en su EXIF.
 *      Una captura de pantalla no tiene nada de eso: la fabrica el sistema operativo, no un lente. Si hay
 *      datos de camara, la foto es de una camara y NO se rechaza: se corta aca. Es la senal que manda.
 *   2. FORMA DE PANTALLA. Las pantallas de telefono son largas y angostas (de 1,7 a 2,5 veces mas altas que
 *      anchas, entre 700 y 1600 pixeles de lado corto). Una foto de camara es 4:3, 3:2 o 1:1, siempre por
 *      debajo de 1,5. Un escudo de equipo tampoco tiene forma de pantalla.
 *   3. BARRAS DE UN SOLO COLOR. Arriba y abajo de una captura estan la barra de estado y la de navegacion,
 *      que son franjas de un solo color. Se mide que parte de cada franja es del mismo color.
 *
 * ES DELIBERADAMENTE CONSERVADOR. Un falso positivo le prohibe subir a alguien su foto legitima, que es
 * mucho peor que un avatar feo; y por eso, ademas, la pantalla que lo aplica ofrece "usar igual" y el
 * mensaje dice "parece", no "es". Nunca deja a nadie sin salida.
 *
 * NO DETECTA TODAVIA LA FOTO DE UNA PANTALLA hecha con la camara (la del videojuego): esa SI trae datos de
 * camara, asi que pasa el filtro por diseno. Para eso hace falta mirar el patron de lineas de escaneo, que
 * es otro trabajo. Queda anotado y no disimulado.
 */

export type SenalesDeLaFoto = {
  alto: number;
  ancho: number;
  /** El formato real del archivo, en minusculas: `png`, `jpeg`, `webp`, `heic`, `otro`. */
  formato: string;
  /** Si el archivo trae marca, modelo u hora de captura. Una foto de camara SIEMPRE los trae. */
  traeDatosDeCamara: boolean;
  /** De 0 a 1: que parte de la franja de abajo es de un solo color (la barra de navegacion). */
  uniformidadAbajo: number;
  /** De 0 a 1: que parte de la franja de arriba es de un solo color (la barra de estado). */
  uniformidadArriba: number;
};

/** Lo que dice la app cuando rechaza una foto. Una linea, y con la salida a la vista. */
export const MOTIVO_CAPTURA_DE_PANTALLA =
  "Esto parece una foto de una pantalla. Sacate una foto de frente, con buena luz y la cara bien visible: en tu carta se va a ver mucho mejor.";

/** A partir de aca se considera que la franja es "de un solo color". */
const UMBRAL_DE_BARRA = 0.55;

/** Marcas que deja una camara en el archivo. Con UNA alcanza para descartar la captura. */
const MARCAS_DE_CAMARA = [
  "Make",
  "Model",
  "LensModel",
  "DateTimeOriginal",
  "ExposureTime",
  "FNumber",
  "FocalLength",
  "ISO"
];

/**
 * Proporciones de pantalla de telefono. El rango deja afuera, por si solo, cualquier foto de camara: las
 * camaras disparan en 4:3 (1,33), 3:2 (1,5) o 1:1, y ninguna de esas llega a 1,7.
 */
const PROPORCION_MINIMA = 1.7;
const PROPORCION_MAXIMA = 2.5;
/** Lado corto de una pantalla de telefono, en pixeles. */
const LADO_CORTO_MINIMO = 700;
const LADO_CORTO_MAXIMO = 1600;

export function esFormaDePantallaDeTelefono(ancho: number, alto: number): boolean {
  if (!ancho || !alto) return false;
  const corto = Math.min(ancho, alto);
  const largo = Math.max(ancho, alto);
  if (corto < LADO_CORTO_MINIMO || corto > LADO_CORTO_MAXIMO) return false;
  const proporcion = largo / corto;
  return proporcion >= PROPORCION_MINIMA && proporcion <= PROPORCION_MAXIMA;
}

/**
 * La decision. Es una funcion pura a proposito: asi se puede probar con casos -incluidos los que NO deben
 * rechazarse- en vez de mirar el codigo.
 */
export function pareceCapturaDePantalla(senales: SenalesDeLaFoto): boolean {
  /* 1. Con datos de camara, es una foto. Se corta aca y no se mira nada mas. */
  if (senales.traeDatosDeCamara) return false;
  /* 2. Sin forma de pantalla no hay nada que sospechar. */
  if (!esFormaDePantallaDeTelefono(senales.ancho, senales.alto)) return false;
  /*
   * 3. Ya esta la forma de una pantalla y no hay camara detras. Ahora:
   *    - un PNG con esa forma lo produce el sistema operativo al capturar la pantalla;
   *    - y si ademas hay una franja de un solo color arriba o abajo, estan las barras del sistema.
   */
  return (
    senales.formato === "png" ||
    senales.uniformidadArriba >= UMBRAL_DE_BARRA ||
    senales.uniformidadAbajo >= UMBRAL_DE_BARRA
  );
}

/** Cuanta parte de una franja horizontal es de un solo color. Una barra de estado da casi 1. */
export function uniformidadDeBanda(pixeles: Uint8ClampedArray, ancho: number, desde: number, hasta: number): number {
  const cuenta = new Map<number, number>();
  let total = 0;
  for (let y = desde; y < hasta; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      const i = (y * ancho + x) * 4;
      if (i + 2 >= pixeles.length) continue;
      /* Se cuantiza a 5 bits por canal: dos pixeles casi iguales caen en la misma celda, que es lo que
         interesa -una barra con un degradado leve sigue siendo una barra-. */
      const clave = ((pixeles[i] >> 3) << 10) | ((pixeles[i + 1] >> 3) << 5) | (pixeles[i + 2] >> 3);
      cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
      total += 1;
    }
  }
  if (!total) return 0;
  let mayor = 0;
  for (const valor of cuenta.values()) if (valor > mayor) mayor = valor;
  return mayor / total;
}

/** El formato segun el archivo. Se mira el tipo y, si no dice nada, la firma de los primeros bytes. */
export function formatoDelArchivo(file: File, bytes: Uint8Array): string {
  const tipo = (file.type || "").toLowerCase();
  if (tipo.includes("png")) return "png";
  if (tipo.includes("jpeg") || tipo.includes("jpg")) return "jpeg";
  if (tipo.includes("webp")) return "webp";
  if (tipo.includes("hei") || tipo.includes("heif")) return "heic";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "webp";
  return "otro";
}

/**
 * Mide las senales en el propio telefono. NO manda nada a ningun lado, igual que el recorte.
 *
 * Si algo falla devuelve senales que NO parecen una captura: ante la duda, se deja pasar la foto. Es la
 * misma regla que el resto de la app -fallar hacia el lado del usuario, nunca hacia el del bloqueo-.
 */
export async function medirSenalesDeLaFoto(file: File): Promise<SenalesDeLaFoto> {
  const enBlanco: SenalesDeLaFoto = {
    alto: 0,
    ancho: 0,
    formato: "otro",
    traeDatosDeCamara: true,
    uniformidadAbajo: 1,
    uniformidadArriba: 1
  };

  try {
    /* Los datos de camara y la firma del formato viven en el arranque del archivo: alcanza con la cabecera,
       y asi no se lee entera una foto de 12 megapixeles para nada. */
    const cabecera = new Uint8Array(await file.slice(0, 98304).arrayBuffer());
    const formato = formatoDelArchivo(file, cabecera);
    const texto = Array.from(cabecera, (byte) => String.fromCharCode(byte)).join("");
    const traeDatosDeCamara = MARCAS_DE_CAMARA.some((marca) => texto.includes(marca));

    const imagen = await new Promise<HTMLImageElement>((resolver, rechazar) => {
      const url = URL.createObjectURL(file);
      const creada = new Image();
      creada.onload = () => {
        URL.revokeObjectURL(url);
        resolver(creada);
      };
      creada.onerror = () => {
        URL.revokeObjectURL(url);
        rechazar(new Error("No se pudo leer la imagen."));
      };
      creada.src = url;
    });

    const ancho = 96;
    const alto = Math.max(1, Math.round((imagen.naturalHeight / imagen.naturalWidth) * ancho));
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const contexto = lienzo.getContext("2d", { willReadFrequently: true });
    if (!contexto) return { ...enBlanco, ancho: imagen.naturalWidth, alto: imagen.naturalHeight, formato, traeDatosDeCamara };

    contexto.drawImage(imagen, 0, 0, ancho, alto);
    const pixeles = contexto.getImageData(0, 0, ancho, alto).data;
    const franja = Math.max(2, Math.round(alto * 0.08));

    return {
      alto: imagen.naturalHeight,
      ancho: imagen.naturalWidth,
      formato,
      traeDatosDeCamara,
      uniformidadAbajo: uniformidadDeBanda(pixeles, ancho, alto - franja, alto),
      uniformidadArriba: uniformidadDeBanda(pixeles, ancho, 0, franja)
    };
  } catch {
    return enBlanco;
  }
}
