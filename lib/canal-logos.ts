/**
 * LOS LOGOS DE LOS CANALES, EN UN SOLO LUGAR.
 *
 * Se dibujan con formas y texto, no con imagenes: la placa del aviso y el sello que aparece cada tanto
 * en la transmision tienen que verse SIEMPRE. Bajar un archivo del canal seria depender de que ese
 * archivo exista, de que el servidor lo deje traer y de que, si no llega, no quede un hueco en el vivo.
 *
 * Existe uno solo para los dos usos: si el logo de Kick cambia de forma, cambia en los dos lados.
 */

export type CanalDeFulbito = "kick" | "youtube";

/**
 * Dibuja el logo del canal encajado en una caja de alto `alto`.
 *
 * `x` e `y` son la esquina de arriba a la izquierda de la caja. Devuelve el ancho que uso, para que el
 * que dibuja pueda seguir escribiendo al lado.
 */
export function dibujarLogoDeCanal(
  ctx: CanvasRenderingContext2D,
  canal: CanalDeFulbito,
  x: number,
  y: number,
  alto: number
): number {
  const radio = Math.round(alto * 0.28);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  if (canal === "kick") {
    const ancho = Math.round(alto * 2.8);
    ctx.fillStyle = "#53fc18";
    ctx.beginPath();
    ctx.roundRect(x, y, ancho, alto, radio);
    ctx.fill();
    ctx.fillStyle = "#08130a";
    ctx.font = `900 ${Math.round(alto * 0.54)}px system-ui, sans-serif`;
    ctx.fillText("KICK", x + Math.round(alto * 0.42), y + Math.round(alto / 2) + 1);
    return ancho;
  }
  const ancho = Math.round(alto * 3.8);
  ctx.fillStyle = "#ff2d2d";
  ctx.beginPath();
  ctx.roundRect(x, y, ancho, alto, radio);
  ctx.fill();
  const triangulo = Math.round(alto * 0.52);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(x + Math.round(alto * 0.42), y + (alto - triangulo) / 2);
  ctx.lineTo(x + Math.round(alto * 0.42), y + (alto + triangulo) / 2);
  ctx.lineTo(x + Math.round(alto * 0.42) + Math.round(triangulo * 0.86), y + alto / 2);
  ctx.closePath();
  ctx.fill();
  ctx.font = `900 ${Math.round(alto * 0.5)}px system-ui, sans-serif`;
  ctx.fillText("YouTube", x + Math.round(alto * 1.12), y + Math.round(alto / 2) + 1);
  return ancho;
}
