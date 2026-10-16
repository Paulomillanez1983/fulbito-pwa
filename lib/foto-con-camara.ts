/**
 * SACARSE LA FOTO CON LA CAMARA, CON UNA GUIA (16/10/2026)
 *
 * PEDIDO DEL DUENO, textual: "si el usuario no tiene una foto que le guste y se quiere sacar una foto, el
 * que la saque y que tenga una guia, una silueta, para que quede perfecta en la card".
 *
 * POR QUE NO ALCANZA CON EL SELECTOR DE ARCHIVOS. Hoy se elige una foto de la galeria, y por eso pasan cosas
 * como las que se midieron el 16/10/2026 en el equipo de prueba: de tres jugadores con foto, DOS subieron una
 * foto de una pantalla. Un cargador de archivos no puede pedir nada; una camara con guia si: le muestra a la
 * persona donde poner la cara, y saca la foto en el encuadre exacto que la carta necesita.
 *
 * EL ENCUADRE NO ES UN GUSTO, SALE DE LOS PRESETS (`lib/image-optimizer.ts`): `player_photo` es 640x640 y
 * `player_avatar` es 320x320 -los dos CUADRADOS- y `player_card` es 640x760. Con un cuadrado de origen, la
 * carta recorta un 8% de cada lado y nada mas: La cabeza tiene que estar centrada y en el medio del alto.
 * De ahi salen los numeros de `GUIA_DE_LA_CAPTURA`, que no son decoracion: son la cuenta.
 *
 * ESTE ARCHIVO NO TOCA LA CAMARA. Es la cuenta -el recorte y la luz-, para poder probarla con casos sin
 * prender ninguna camara. El pedido del permiso y el video viven en `components/camara-de-foto.tsx`.
 */

export type RecorteCuadrado = {
  alto: number;
  ancho: number;
  x: number;
  y: number;
};

/**
 * El cuadrado mas grande que entra en el video, centrado.
 *
 * Es el MISMO encuadre que se ve en la previa: la previa muestra el video con `object-fit: cover` dentro de
 * un cuadrado, y para un video mas ancho que alto eso deja a la vista justamente el cuadrado central. Si los
 * dos calculos se separaran, la guia mentiria: mostraria una cara encuadrada y despues capturaria otra cosa.
 */
export function recorteCuadradoDelVideo(anchoVideo: number, altoVideo: number): RecorteCuadrado {
  const lado = Math.min(anchoVideo, altoVideo);
  return {
    alto: lado,
    ancho: lado,
    x: Math.round((anchoVideo - lado) / 2),
    y: Math.round((altoVideo - lado) / 2)
  };
}

/**
 * DONDE TIENE QUE CAER LA CARA, medido dentro del recorte cuadrado y en proporciones (0 a 1).
 *
 * `centroDeLaCabeza` y `altoDeLaCabeza` son los dos numeros que importan: la cabeza va un poco mas arriba
 * del centro -como en cualquier retrato, para dejar aire abajo- y ocupa la mitad del alto. Eso hace que en el
 * avatar de 320x320 la cara se vea a buen tamano sin cortarse, y que en la carta de 640x760 -que recorta los
 * costados- siga entrando entera.
 */
export const GUIA_DE_LA_CAPTURA = {
  altoDeLaCabeza: 0.5,
  anchoDeLaCabeza: 0.42,
  centroDeLaCabeza: 0.44,
  /** Que parte del ancho ocupan los hombros, para que el cuerpo no se salga del cuadro. */
  anchoDeLosHombros: 0.94
} as const;

/** El lado al que se captura. Mas grande que el preset mas grande (640) para que el reescalado no pierda. */
export const LADO_DE_CAPTURA = 1080;

/**
 * La calidad de la captura. El pedido del dueno fue "del mayor nivel la foto, pero al menor costo en WebP":
 * se captura UNA vez a 0.92 -que es donde el ojo ya no distingue- y despues el optimizador reescala a los tres
 * presets, que son los que mandan en el peso final. Guardar la captura con mas calidad no agrega nada visible
 * y engorda el archivo que hay que subir por datos moviles.
 */
export const CALIDAD_DE_CAPTURA = 0.92;

export type LuzDeLaFoto = "bien" | "clara" | "muy-oscura" | "oscura" | "quemada" | "sin-datos";

/**
 * La luz, a partir del promedio de luminosidad (0 a 255).
 *
 * La camara frontal de un telefono, sola, no avisa que la cara quedo a contraluz: eso se ve DESPUES, en la
 * carta, cuando ya no tiene arreglo. Medir el promedio en vivo y decirlo con una linea es lo mas barato que
 * se puede hacer para que la foto salga bien de una.
 */
export function medirLuz(promedio: number): LuzDeLaFoto {
  if (!Number.isFinite(promedio) || promedio <= 0) return "sin-datos";
  if (promedio < 45) return "muy-oscura";
  if (promedio < 80) return "oscura";
  if (promedio <= 190) return "bien";
  if (promedio <= 225) return "clara";
  return "quemada";
}

/** El consejo que acompana a cada nivel de luz. Vacio cuando esta bien: si todo va bien, no se habla. */
export function consejoDeLuz(luz: LuzDeLaFoto): string {
  switch (luz) {
    case "muy-oscura":
      return "Hay muy poca luz. Pone tu cara frente a una ventana.";
    case "oscura":
      return "Esta oscuro. Busca un poco mas de luz.";
    case "clara":
      return "Mucha luz de frente. Gira un poco o alejate de la lampara.";
    case "quemada":
      return "La luz te quema la cara. Alejate de la luz o date vuelta.";
    default:
      return "";
  }
}

/** El promedio de luminosidad de un cuadro, con la formula que ya usa el ojo (0,299 R + 0,587 V + 0,114 A). */
export function promedioDeLuz(pixeles: Uint8ClampedArray): number {
  if (pixeles.length < 4) return 0;
  let suma = 0;
  let contados = 0;
  /* De a 4 pixeles: para saber si hay luz no hace falta mirar todos, y asi no se traba en un telefono. */
  for (let i = 0; i + 2 < pixeles.length; i += 16) {
    suma += 0.299 * pixeles[i] + 0.587 * pixeles[i + 1] + 0.114 * pixeles[i + 2];
    contados += 1;
  }
  return contados ? suma / contados : 0;
}

/**
 * LA SILUETA, EN COORDENADAS DE LA GUIA (0 a 100, como el `viewBox` del SVG).
 *
 * Se calcula desde `GUIA_DE_LA_CAPTURA` en vez de escribirse a mano: si alguien mueve la guia, la silueta se
 * mueve con ella. Dos numeros parecidos en dos lugares terminan diciendo cosas distintas, y ese es justo el
 * defecto que ya aparecio varias veces en este proyecto.
 */
export function siluetaDeLaGuia(): {
  cabezaAlto: number;
  cabezaAncho: number;
  cabezaCentroY: number;
  hombroDerecho: number;
  hombroIzquierdo: number;
  cuelloY: number;
} {
  const centavos = (valor: number) => Number(valor.toFixed(2));
  return {
    cabezaAlto: centavos(GUIA_DE_LA_CAPTURA.altoDeLaCabeza * 100),
    cabezaAncho: centavos(GUIA_DE_LA_CAPTURA.anchoDeLaCabeza * 100),
    cabezaCentroY: centavos(GUIA_DE_LA_CAPTURA.centroDeLaCabeza * 100),
    hombroDerecho: centavos(50 + (GUIA_DE_LA_CAPTURA.anchoDeLosHombros * 100) / 2),
    hombroIzquierdo: centavos(50 - (GUIA_DE_LA_CAPTURA.anchoDeLosHombros * 100) / 2),
    cuelloY: centavos(
      (GUIA_DE_LA_CAPTURA.centroDeLaCabeza + GUIA_DE_LA_CAPTURA.altoDeLaCabeza / 2) * 100
    )
  };
}
