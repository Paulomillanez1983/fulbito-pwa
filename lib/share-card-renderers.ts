import { storedImageFrameTransform, type StoredImageFrameShape } from "@/lib/image-frame";
import type { ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, FieldMode, FriendlyMatch } from "@/lib/types";

export type ShareFormationSlot = { x: number; y: number; label: string };
export type ShareFormationPreset = { id: string; name: string; shape: string; slots: ShareFormationSlot[] };
type RoundSummary = { label: string; matches: ArenaMatch[]; finalCount: number };

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function teamBadgeCardImage(team?: ArenaTeam | null) {
  return team?.badge_card_url || team?.badge_icon_url || team?.badge_url || "";
}

function playerAvatarImage(player?: ArenaPlayer | null) {
  return player?.avatar_url || player?.photo_url || player?.card_photo_url || "";
}

function playerCardImage(player?: ArenaPlayer | null) {
  return player?.card_photo_url || player?.photo_url || player?.avatar_url || "";
}

function formatDate(value: string | null) {
  if (!value) return "A confirmar";
  const source = new Date(value);
  const argentinaTime = new Date(source.getTime() - 3 * 60 * 60 * 1000);
  const days = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = days[argentinaTime.getUTCDay()];
  const date = String(argentinaTime.getUTCDate()).padStart(2, "0");
  const month = months[argentinaTime.getUTCMonth()];
  const hour = String(argentinaTime.getUTCHours()).padStart(2, "0");
  const minute = String(argentinaTime.getUTCMinutes()).padStart(2, "0");
  return `${day}, ${date} ${month}, ${hour}:${minute}`;
}

function fieldModeCompactLabel(mode: FieldMode | string) {
  return mode.replace("v", "vs");
}

function friendlyResultLabel(match: FriendlyMatch) {
  return match.status === "final" && match.home_score !== null && match.away_score !== null
    ? `${match.home_score} - ${match.away_score}`
    : "";
}

function getPlayerInitials(player?: ArenaPlayer | null) {
  return player?.display_name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "FA";
}

function getPlayerRating(player: ArenaPlayer, team?: ArenaTeam) {
  const position = (player.position ?? "").toLowerCase();
  const positionBoost = position.includes("arquero") ? 5 : position.includes("delantero") ? 4 : position.includes("volante") ? 3 : 2;
  const cardPenalty = (player.yellow_cards ?? 0) + (player.red_cards ?? 0) * 4;
  const base = 67 + positionBoost + Math.min(player.goals * 4, 20) + Math.min(team?.played ?? 0, 10) - cardPenalty;
  return Math.max(48, Math.min(99, base));
}

function getPlayerStatus(player: ArenaPlayer) {
  if ((player.red_cards ?? 0) > 0) return "Suspendido";
  return "Disponible";
}

function playerPositionCode(player: ArenaPlayer) {
  const position = (player.position ?? "").toLowerCase();
  if (position.includes("arquero") || position.includes("arq")) return "ARQ";
  if (position.includes("def")) return "DEF";
  if (position.includes("vol") || position.includes("med")) return "MED";
  if (position.includes("del") || position.includes("ata")) return "DEL";
  // El pivot es un puesto propio del futbol 5 y caia en el generico "JUG", que no dice nada.
  if (position.includes("piv")) return "PIV";
  return "JUG";
}

function playerGameStats(player: ArenaPlayer, team?: ArenaTeam) {
  const rating = getPlayerRating(player, team);
  const played = team?.played ?? 0;
  const goals = player.goals ?? 0;
  const cards = (player.yellow_cards ?? 0) + (player.red_cards ?? 0) * 2;
  const position = playerPositionCode(player);
  return [
    { label: "VEL", value: Math.max(42, Math.min(99, rating - 4 + Math.min(played, 8))) },
    { label: "GOL", value: Math.max(38, Math.min(99, 58 + Math.min(goals * 7, 35))) },
    { label: "PAS", value: Math.max(44, Math.min(96, rating - 2 + (position === "MED" ? 6 : 0))) },
    { label: "REG", value: Math.max(45, Math.min(97, rating + (position === "DEL" ? 3 : 0))) },
    { label: "DEF", value: Math.max(35, Math.min(96, rating - 14 + (position === "DEF" || position === "ARQ" ? 14 : 0))) },
    { label: "FIS", value: Math.max(45, Math.min(97, rating - cards * 3 + Math.min(played, 6))) }
  ];
}

function playerTraitTitle(player: ArenaPlayer, team?: ArenaTeam) {
  const position = playerPositionCode(player);
  const rating = getPlayerRating(player, team);
  if (position === "ARQ") return rating >= 72 ? "La Muralla" : "Reflejos";
  if (position === "DEF") return rating >= 72 ? "El Patron" : "Marca Firme";
  if (position === "MED") return rating >= 72 ? "Motor" : "Salida Clara";
  if (position === "DEL") return rating >= 72 ? "El Tanque" : "Pura Red";
  return rating >= 72 ? "Clave Del Equipo" : "Jugador De Club";
}

function shareFileName(value: string) {
  const slug = slugify(value || "jugador");
  return slug ? `fulbito-card-${slug}.webp` : "fulbito-card.webp";
}

function teamLineupFileName(value: string) {
  const slug = slugify(value || "equipo");
  return slug ? `fulbito-plantel-${slug}.webp` : "fulbito-plantel.webp";
}

function fixtureShareFileName(value: string, kind: "partido" | "grupo" | "tabla") {
  const slug = slugify(value || kind);
  return slug ? `fulbito-${kind}-${slug}.webp` : `fulbito-${kind}.webp`;
}

function venueRegistrationShareFileName() {
  return "fulbito-alta-canchas.webp";
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.lineTo(x + width - safeRadius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  ctx.lineTo(x + width, y + height - safeRadius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  ctx.lineTo(x + safeRadius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  ctx.lineTo(x, y + safeRadius);
  ctx.quadraticCurveTo(x, y, x + safeRadius, y);
  ctx.closePath();
}

function frameShapePath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, shape: StoredImageFrameShape) {
  ctx.beginPath();
  if (shape === "circle") {
    ctx.arc(x + width / 2, y + height / 2, Math.min(width, height) / 2, 0, Math.PI * 2);
  } else if (shape === "shield") {
    ctx.moveTo(x + width * 0.5, y + height * 0.015);
    ctx.lineTo(x + width * 0.88, y + height * 0.12);
    ctx.lineTo(x + width * 0.98, y + height * 0.43);
    ctx.lineTo(x + width * 0.78, y + height * 0.78);
    ctx.lineTo(x + width * 0.5, y + height * 0.99);
    ctx.lineTo(x + width * 0.22, y + height * 0.78);
    ctx.lineTo(x + width * 0.02, y + height * 0.43);
    ctx.lineTo(x + width * 0.12, y + height * 0.12);
  } else if (shape === "hex") {
    ctx.moveTo(x + width * 0.5, y);
    ctx.lineTo(x + width * 0.94, y + height * 0.25);
    ctx.lineTo(x + width * 0.94, y + height * 0.75);
    ctx.lineTo(x + width * 0.5, y + height);
    ctx.lineTo(x + width * 0.06, y + height * 0.75);
    ctx.lineTo(x + width * 0.06, y + height * 0.25);
  } else {
    roundRectPath(ctx, x, y, width, height, Math.min(width, height) * 0.18);
    return;
  }
  ctx.closePath();
}

function drawCoverImage(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const ratio = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * ratio;
  const drawHeight = image.naturalHeight * ratio;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function drawFadedCoverImage(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const layer = document.createElement("canvas");
  layer.width = Math.max(1, Math.round(width));
  layer.height = Math.max(1, Math.round(height));
  const layerCtx = layer.getContext("2d");
  if (!layerCtx) {
    drawCoverImage(ctx, image, x, y, width, height);
    return;
  }
  drawCoverImage(layerCtx, image, 0, 0, layer.width, layer.height);
  layerCtx.globalCompositeOperation = "destination-in";
  const fade = layerCtx.createLinearGradient(0, 0, 0, layer.height);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(.62, "rgba(0,0,0,1)");
  fade.addColorStop(.82, "rgba(0,0,0,.62)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  layerCtx.fillStyle = fade;
  layerCtx.fillRect(0, 0, layer.width, layer.height);
  ctx.drawImage(layer, x, y, width, height);
}

function drawContainImage(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const ratio = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * ratio;
  const drawHeight = image.naturalHeight * ratio;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function drawFramedBadge(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number, frame: unknown) {
  const transform = storedImageFrameTransform(frame, "shield");
  const padding = Math.max(4, Math.min(width, height) * 0.08);
  const imageX = x + padding;
  const imageY = y + padding;
  const imageWidth = width - padding * 2;
  const imageHeight = height - padding * 2;
  const ratio = Math.min(imageWidth / image.naturalWidth, imageHeight / image.naturalHeight) * transform.zoom;
  const drawWidth = image.naturalWidth * ratio;
  const drawHeight = image.naturalHeight * ratio;
  const drawX = imageX + (imageWidth - drawWidth) / 2 + transform.offsetX * imageWidth;
  const drawY = imageY + (imageHeight - drawHeight) / 2 + transform.offsetY * imageHeight;
  ctx.save();
  frameShapePath(ctx, x, y, width, height, transform.shape);
  ctx.clip();
  ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
  ctx.restore();
}

function drawShareBackground(ctx: CanvasRenderingContext2D, width: number, height: number, stadium: HTMLImageElement | null, accent = "#ffdf6f") {
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#061c2c");
  bg.addColorStop(.48, "#07121f");
  bg.addColorStop(1, "#02060b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  if (stadium) {
    ctx.save();
    ctx.globalAlpha = .28;
    drawCoverImage(ctx, stadium, 0, 0, width, height);
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = .34;
  ctx.fillStyle = "#122a3d";
  for (let x = -120; x < width + 120; x += 86) {
    ctx.fillRect(x, 0, 16, height);
  }
  ctx.globalAlpha = .18;
  ctx.strokeStyle = "#5bf5ff";
  ctx.lineWidth = 2;
  for (let x = -width; x < width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + width * .72, height);
    ctx.stroke();
  }
  ctx.restore();
  const glow = ctx.createRadialGradient(width / 2, height * .22, 20, width / 2, height * .22, width * .58);
  glow.addColorStop(0, `${accent}55`);
  glow.addColorStop(1, "rgba(255, 223, 111, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
}

function drawSocialBadge(ctx: CanvasRenderingContext2D, team: ArenaTeam | null | undefined, image: HTMLImageElement | null, x: number, y: number, size: number) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.45)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "rgba(4, 12, 22, .86)";
  roundRectPath(ctx, x, y, size, size, Math.max(18, size * .2));
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = team?.primary_color || "#ffdf6f";
  ctx.lineWidth = Math.max(5, size * .045);
  roundRectPath(ctx, x + 4, y + 4, size - 8, size - 8, Math.max(16, size * .18));
  ctx.stroke();
  if (image) {
    drawFramedBadge(ctx, image, x + size * .12, y + size * .12, size * .76, size * .76, team?.badge_frame);
  } else {
    ctx.fillStyle = "#ffdf6f";
    ctx.font = `900 ${Math.max(28, size * .24)}px Arial`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(team?.short_name ?? "FC", x + size / 2, y + size / 2, size * .78);
  }
  ctx.restore();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

function drawWrappedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines = 3) {
  const words = text.split(/\s+/).filter(Boolean);
  let line = "";
  let lines = 0;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines += 1;
      line = word;
      if (lines >= maxLines) return;
    } else {
      line = testLine;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

function loadCanvasImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function createVenueRegistrationShareFile() {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar la placa de canchas.");

  const [stadium, brand] = await Promise.all([
    loadCanvasImage("/assets/arena-stadium-bg-v2.webp"),
    loadCanvasImage("/assets/fubia-2026-ball-brand.webp")
  ]);

  drawShareBackground(ctx, canvas.width, canvas.height, stadium, "#77ffb5");

  const field = ctx.createLinearGradient(0, 760, 0, 1320);
  field.addColorStop(0, "rgba(15, 130, 73, .9)");
  field.addColorStop(.48, "rgba(24, 174, 94, .92)");
  field.addColorStop(1, "rgba(7, 54, 37, .96)");
  ctx.fillStyle = field;
  ctx.fillRect(0, 760, canvas.width, 590);
  ctx.save();
  ctx.globalAlpha = .25;
  ctx.fillStyle = "#ffffff";
  for (let x = 0; x < canvas.width; x += 135) {
    ctx.fillRect(x, 760, 68, 590);
  }
  ctx.strokeStyle = "rgba(255,255,255,.42)";
  ctx.lineWidth = 5;
  roundRectPath(ctx, 150, 845, 780, 400, 28);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(540, 1045, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.42)";
  ctx.shadowBlur = 28;
  ctx.fillStyle = "rgba(4, 12, 22, .78)";
  roundRectPath(ctx, 82, 92, 916, 610, 44);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(119,255,181,.42)";
  ctx.lineWidth = 3;
  roundRectPath(ctx, 82, 92, 916, 610, 44);
  ctx.stroke();
  ctx.restore();

  if (brand) {
    ctx.save();
    ctx.shadowColor = "rgba(119,255,181,.35)";
    ctx.shadowBlur = 28;
    drawContainImage(ctx, brand, 120, 124, 124, 124);
    ctx.restore();
  }

  ctx.fillStyle = "#77ffb5";
  ctx.font = "900 30px Arial";
  ctx.fillText("FULBITO ARENA", 270, 160);
  ctx.fillStyle = "#dfffea";
  ctx.font = "900 28px Arial";
  ctx.fillText("ALTA DE CANCHAS", 270, 198);

  ctx.fillStyle = "#fff8dd";
  ctx.font = "900 82px Arial";
  drawWrappedText(ctx, "TU CANCHA ENTRA EN MODO JUEGO", 120, 322, 830, 92, 3);

  ctx.fillStyle = "#d7f8ea";
  ctx.font = "700 34px Arial";
  drawWrappedText(
    ctx,
    "Mapa, WhatsApp, fotos, precios, torneos e invitaciones para atraer equipos desde Fulbito.",
    122,
    574,
    820,
    44,
    3
  );

  const chipGradient = ctx.createLinearGradient(120, 715, 960, 715);
  chipGradient.addColorStop(0, "#ffe58a");
  chipGradient.addColorStop(1, "#16d47d");
  ctx.fillStyle = chipGradient;
  roundRectPath(ctx, 120, 710, 840, 82, 41);
  ctx.fill();
  ctx.fillStyle = "#06111c";
  ctx.font = "900 34px Arial";
  ctx.textAlign = "center";
  ctx.fillText("REGISTRO GRATIS + CANCHA PRO PARA DESTACARTE", 540, 762, 760);
  ctx.textAlign = "left";

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.38)";
  ctx.shadowBlur = 22;
  ctx.fillStyle = "rgba(4, 12, 22, .82)";
  roundRectPath(ctx, 126, 950, 828, 176, 36);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255,223,111,.36)";
  ctx.lineWidth = 3;
  roundRectPath(ctx, 126, 950, 828, 176, 36);
  ctx.stroke();
  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 38px Arial";
  ctx.fillText("Registrala desde Fulbito", 180, 1018);
  ctx.fillStyle = "#e9f7ef";
  ctx.font = "700 30px Arial";
  ctx.fillText("Mas visibilidad, mas reservas y torneos propios.", 180, 1072, 720);
  ctx.restore();

  if (brand) drawContainImage(ctx, brand, 820, 1150, 150, 150);
  ctx.fillStyle = "rgba(255,255,255,.82)";
  ctx.font = "800 28px Arial";
  ctx.fillText("Marketing Fulbito", 122, 1238);

  const blob = await canvasToBlob(canvas, "image/webp", .9) ?? await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("No se pudo generar la placa de canchas.");
  return new File([blob], venueRegistrationShareFileName(), { type: blob.type || "image/webp" });
}

/**
 * Dibuja la carta del jugador: la FOTO al mando, el OVR en un disco dorado y el borde
 * iridiscente de las versiones "de coleccion".
 *
 * Decisiones de diseno, y por que:
 *
 *  - **La foto manda.** Ocupa la parte de arriba de lado a lado, sin ventana: es lo primero que
 *    mira el ojo y lo que hace que la carta sea DE ESA persona y no una ficha generica.
 *  - **El OVR va en un disco dorado montado sobre el borde** entre la foto y los datos. El numero
 *    es el dato que se presume al compartir, asi que tiene peso propio y no compite con nada.
 *  - **El velo es lo unico que hace legible el conjunto.** La foto se funde con la franja de datos
 *    con un degradado, nunca con un corte seco: si no, la carta se ve armada en dos pedazos.
 *  - **Formato vertical 5:7 (900x1260).** Entra completo en un estado de WhatsApp y en una
 *    historia, que es donde estas cartas se comparten de verdad.
 *  - **Legible en miniatura.** El OVR y el nombre sobreviven a una reduccion fuerte; las barras de
 *    atributos se pueden perder sin que la carta deje de entenderse. Por eso el orden de la
 *    jerarquia es foto > OVR > nombre > atributos.
 *  - **El borde iridiscente senala jerarquia**, como el color en una carta coleccionable.
 *  - **Funciona con y sin recorte de fondo.** Las fotos viejas del equipo son JPG sin transparencia:
 *    la foto se dibuja en modo "cubrir", asi que una foto recortada queda flotando sobre la carta y
 *    una foto con fondo queda integrada por el velo. Nunca se rompe.
 */
export async function createPlayerCardShareFile(player: ArenaPlayer, team?: ArenaTeam) {
  const ANCHO = 900;
  const ALTO = 1260;
  const ALTO_FOTO = 812;
  const MARGEN = 74;

  const canvas = document.createElement("canvas");
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar la carta.");

  const rating = getPlayerRating(player, team);
  const status = getPlayerStatus(player);
  const positionCode = playerPositionCode(player);
  const traitTitle = playerTraitTitle(player, team);
  const [portrait, badge] = await Promise.all([
    loadCanvasImage(playerCardImage(player)),
    loadCanvasImage(teamBadgeCardImage(team))
  ]);

  const acento = status === "Suspendido" ? "#ff6b84" : "#f0c14b";

  /* 1. Base: negro azulado en degradado, el mismo tono de la app. */
  const fondo = ctx.createLinearGradient(0, 0, ANCHO, ALTO);
  fondo.addColorStop(0, "#16202e");
  fondo.addColorStop(.45, "#0d1420");
  fondo.addColorStop(1, "#05080d");
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, ANCHO, ALTO);

  /* 2. La foto, de lado a lado, recortada para cubrir el area sin deformarse. */
  if (portrait) {
    const escala = Math.max(ANCHO / portrait.width, ALTO_FOTO / portrait.height);
    const ancho = portrait.width * escala;
    const alto = portrait.height * escala;
    // Se apoya arriba: en un retrato lo que importa (la cara) suele estar en la parte superior.
    ctx.drawImage(portrait, (ANCHO - ancho) / 2, -(alto - ALTO_FOTO) * 0.18, ancho, alto);
  } else {
    const sinFoto = ctx.createLinearGradient(0, 0, ANCHO, ALTO_FOTO);
    sinFoto.addColorStop(0, "#103d5d");
    sinFoto.addColorStop(1, "#0d1222");
    ctx.fillStyle = sinFoto;
    ctx.fillRect(0, 0, ANCHO, ALTO_FOTO);
    ctx.fillStyle = "#ffdf6f";
    ctx.font = "900 190px Arial";
    ctx.textAlign = "center";
    ctx.fillText(getPlayerInitials(player), ANCHO / 2, ALTO_FOTO / 2 + 60);
    ctx.textAlign = "left";
  }

  /* 3. Velo superior: da fondo al escudo y al nombre del club sobre la foto. */
  const superior = ctx.createLinearGradient(0, 0, 0, 260);
  superior.addColorStop(0, "rgba(5,8,13,.82)");
  superior.addColorStop(1, "rgba(5,8,13,0)");
  ctx.fillStyle = superior;
  ctx.fillRect(0, 0, ANCHO, 260);

  /* 4. Escudo del club, arriba a la derecha. */
  if (badge) {
    drawFramedBadge(ctx, badge, ANCHO - 194, 66, 118, 118, team?.badge_frame);
  }

  /* 5. Velo inferior: funde la foto con la franja de datos. Nunca un corte seco. */
  const inferior = ctx.createLinearGradient(0, 430, 0, ALTO_FOTO);
  inferior.addColorStop(0, "rgba(11,17,25,0)");
  inferior.addColorStop(.62, "rgba(11,17,25,.7)");
  inferior.addColorStop(1, "#0b1119");
  ctx.fillStyle = inferior;
  ctx.fillRect(0, 430, ANCHO, ALTO_FOTO - 430);

  /* 6. Franja de datos: el fondo de la mitad de abajo. */
  const franja = ctx.createLinearGradient(0, ALTO_FOTO, 0, ALTO);
  franja.addColorStop(0, "#0b1119");
  franja.addColorStop(1, "#101927");
  ctx.fillStyle = franja;
  ctx.fillRect(0, ALTO_FOTO, ANCHO, ALTO - ALTO_FOTO);

  /* 7. Borde iridiscente + brillo diagonal: la parte "de coleccion". */
  const holo = ctx.createLinearGradient(0, 0, ANCHO, ALTO);
  holo.addColorStop(0, "#f0c14b");
  holo.addColorStop(.26, "#7ce0c0");
  holo.addColorStop(.5, "#7aa8ff");
  holo.addColorStop(.72, "#e07cf0");
  holo.addColorStop(1, "#f0c14b");
  ctx.strokeStyle = holo;
  ctx.lineWidth = 10;
  roundRectPath(ctx, 22, 22, ANCHO - 44, ALTO - 44, 54);
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = .13;
  const brillo = ctx.createLinearGradient(120, 180, ANCHO - 120, 760);
  brillo.addColorStop(.28, "rgba(0,0,0,0)");
  brillo.addColorStop(.5, "#7ce0c0");
  brillo.addColorStop(.72, "rgba(0,0,0,0)");
  ctx.fillStyle = brillo;
  ctx.fillRect(22, 22, ANCHO - 44, ALTO - 44);
  ctx.restore();

  /* 8. El OVR, en un disco dorado montado sobre el borde de la franja. */
  const discoX = ANCHO - 178;
  const discoY = ALTO_FOTO;
  const disco = ctx.createLinearGradient(discoX - 92, discoY - 92, discoX + 92, discoY + 92);
  disco.addColorStop(0, "#f9dc8b");
  disco.addColorStop(.55, "#eec256");
  disco.addColorStop(1, "#b8862a");
  ctx.fillStyle = disco;
  ctx.beginPath();
  ctx.arc(discoX, discoY, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0b1119";
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#0b1119";
  ctx.font = "900 84px Arial";
  ctx.fillText(String(rating), discoX, discoY + 8);
  ctx.font = "800 21px Arial";
  ctx.fillText("OVR", discoX, discoY + 42);
  ctx.textAlign = "left";

  /* 9. Nombre, apellido y dorsal. */
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 92px Arial";
  ctx.fillText((player.alias || player.display_name || "Jugador").toUpperCase().slice(0, 10), MARGEN, 900);
  ctx.fillStyle = acento;
  ctx.font = "800 27px Arial";
  ctx.fillText((player.display_name || "").toUpperCase().slice(0, 24), MARGEN, 942);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(240,193,75,.92)";
  ctx.font = "900 96px Arial";
  ctx.fillText(String(player.jersey_number ?? "--"), discoX - 128, 900);
  ctx.textAlign = "left";

  /* 10. Puesto y rasgo. */
  ctx.fillStyle = "rgba(232,238,247,.86)";
  ctx.font = "800 29px Arial";
  ctx.fillText(`${positionCode} · ${(player.position ?? "Jugador").toUpperCase()}`.slice(0, 28), MARGEN, 986);
  ctx.fillStyle = "rgba(240,193,75,.78)";
  ctx.font = "800 24px Arial";
  ctx.fillText(traitTitle.toUpperCase().slice(0, 22), MARGEN, 1018);

  /* 11. Las seis estadisticas, en dos columnas con barra: se pueden perder sin romper la carta. */
  const stats = playerGameStats(player, team).slice(0, 6);
  stats.forEach((stat, index) => {
    const columna = index % 2;
    const fila = Math.floor(index / 2);
    const x = MARGEN + columna * 396;
    const y = 1068 + fila * 46;
    const maxAncho = 320;
    ctx.fillStyle = "rgba(159,180,204,.92)";
    ctx.font = "800 21px Arial";
    ctx.fillText(stat.label, x, y);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 25px Arial";
    ctx.fillText(String(stat.value), x + maxAncho, y);
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(159,180,204,.2)";
    ctx.fillRect(x, y + 8, maxAncho, 5);
    const relleno = ctx.createLinearGradient(x, 0, x + maxAncho, 0);
    relleno.addColorStop(0, "#7ce0c0");
    relleno.addColorStop(1, "#f0c14b");
    ctx.fillStyle = relleno;
    ctx.fillRect(x, y + 8, maxAncho * Math.max(0, Math.min(1, stat.value / 99)), 5);
  });

  /* 12. Sello. */
  ctx.fillStyle = "rgba(240,193,75,.8)";
  ctx.font = "800 21px Arial";
  ctx.textAlign = "center";
  ctx.fillText("FULBITO", ANCHO / 2, ALTO - 44);
  ctx.textAlign = "left";

  const blob = await canvasToBlob(canvas, "image/webp", .9) ?? await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("No se pudo generar la imagen.");
  return new File([blob], shareFileName(player.alias || player.display_name), { type: blob.type || "image/webp" });
}

export async function createTeamLineupShareFile(
  team: ArenaTeam,
  slots: ShareFormationSlot[],
  players: Array<ArenaPlayer | null>,
  benchPlayers: ArenaPlayer[],
  mode: FieldMode,
  preset: ShareFormationPreset
) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1520;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar la plantilla.");

  const badgeUrl = teamBadgeCardImage(team);
  const badge = await loadCanvasImage(badgeUrl);
  const starterImages = await Promise.all(players.map((player) => loadCanvasImage(playerAvatarImage(player) || playerCardImage(player))));
  const bench = benchPlayers.slice(0, 8);
  const benchImages = await Promise.all(bench.map((player) => loadCanvasImage(playerAvatarImage(player) || playerCardImage(player))));

  const bg = ctx.createLinearGradient(0, 0, 1080, 1520);
  bg.addColorStop(0, "#061b2c");
  bg.addColorStop(.48, "#07121f");
  bg.addColorStop(1, "#02060b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1520);

  ctx.globalAlpha = .36;
  ctx.fillStyle = "#132a40";
  for (let x = -80; x < 1160; x += 92) {
    ctx.fillRect(x, 0, 18, 1520);
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 34px Arial";
  ctx.fillText("FULBITO ARENA", 70, 82);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 78px Arial";
  ctx.fillText(team.name.toUpperCase().slice(0, 19), 70, 166);
  ctx.fillStyle = "rgba(255,255,255,.76)";
  ctx.font = "800 30px Arial";
  ctx.fillText(`${mode} / ${preset.shape} / ${players.filter(Boolean).length} titulares`, 72, 216);

  if (badge) {
    drawFramedBadge(ctx, badge, 884, 48, 126, 126, team.badge_frame);
  }

  const pitch = { x: 70, y: 270, width: 940, height: 830 };
  const pitchBg = ctx.createLinearGradient(pitch.x, pitch.y, pitch.x + pitch.width, pitch.y + pitch.height);
  pitchBg.addColorStop(0, "#0aa65e");
  pitchBg.addColorStop(.5, "#08763f");
  pitchBg.addColorStop(1, "#0ab56b");
  ctx.fillStyle = pitchBg;
  roundRectPath(ctx, pitch.x, pitch.y, pitch.width, pitch.height, 42);
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, pitch.x, pitch.y, pitch.width, pitch.height, 42);
  ctx.clip();
  ctx.globalAlpha = .42;
  ctx.fillStyle = "#053b22";
  for (let x = pitch.x; x < pitch.x + pitch.width; x += pitch.width / 7) {
    ctx.fillRect(x, pitch.y, pitch.width / 14, pitch.height);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(255,255,255,.55)";
  ctx.lineWidth = 5;
  ctx.strokeRect(pitch.x + 50, pitch.y + 50, pitch.width - 100, pitch.height - 100);
  ctx.beginPath();
  ctx.moveTo(pitch.x + pitch.width / 2, pitch.y + 50);
  ctx.lineTo(pitch.x + pitch.width / 2, pitch.y + pitch.height - 50);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pitch.x + pitch.width / 2, pitch.y + pitch.height / 2, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(pitch.x + pitch.width / 2 - 190, pitch.y + 50, 380, 104);
  ctx.strokeRect(pitch.x + pitch.width / 2 - 190, pitch.y + pitch.height - 154, 380, 104);
  ctx.restore();

  const renderCtx = ctx;
  function drawPlayer(player: ArenaPlayer | null, image: HTMLImageElement | null, x: number, y: number, small = false) {
    const ctx = renderCtx;
    const size = small ? 66 : 78;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.48)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = player ? "rgba(4, 12, 22, .88)" : "rgba(5, 12, 19, .74)";
    roundRectPath(ctx, x - size / 2 - 8, y - size / 2 - 8, size + 16, size + 18, 20);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = player ? "#ffdf6f" : "rgba(255,255,255,.24)";
    ctx.lineWidth = 4;
    roundRectPath(ctx, x - size / 2, y - size / 2, size, size, 18);
    ctx.stroke();
    roundRectPath(ctx, x - size / 2, y - size / 2, size, size, 18);
    ctx.clip();
    if (image) {
      drawCoverImage(ctx, image, x - size / 2, y - size / 2, size, size);
    } else {
      ctx.fillStyle = player ? "#102d42" : "#17202b";
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      ctx.fillStyle = "#ffdf6f";
      ctx.font = `900 ${small ? 22 : 26}px Arial`;
      ctx.textAlign = "center";
      ctx.fillText(player ? getPlayerInitials(player) : "FA", x, y + 8);
    }
    ctx.restore();
    if (!player) return;
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffdf6f";
    ctx.font = `900 ${small ? 22 : 26}px Arial`;
    ctx.fillText(String(player.jersey_number ?? "--"), x, y + size / 2 + 30);
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${small ? 20 : 24}px Arial`;
    ctx.fillText((player.alias || player.display_name).slice(0, 11), x, y + size / 2 + 58);
    ctx.textAlign = "left";
  }

  slots.forEach((slot, index) => {
    const player = players[index] ?? null;
    const x = pitch.x + (slot.x / 100) * pitch.width;
    const y = pitch.y + (slot.y / 100) * pitch.height;
    drawPlayer(player, starterImages[index], x, y);
  });

  ctx.fillStyle = "rgba(2, 7, 14, .78)";
  roundRectPath(ctx, 70, 1160, 940, 250, 34);
  ctx.fill();
  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 30px Arial";
  ctx.fillText("SUPLENTES", 110, 1210);
  if (bench.length) {
    bench.forEach((player, index) => {
      const x = 145 + (index % 4) * 250;
      const y = 1280 + Math.floor(index / 4) * 104;
      drawPlayer(player, benchImages[index], x, y, true);
    });
  } else {
    ctx.fillStyle = "rgba(255,255,255,.68)";
    ctx.font = "800 30px Arial";
    ctx.fillText("Banco sin jugadores cargados", 110, 1286);
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,.72)";
  ctx.font = "800 26px Arial";
  ctx.fillText("Plantilla generada en Fulbito Arena", 540, 1460);
  ctx.textAlign = "left";

  const blob = await canvasToBlob(canvas, "image/webp", .88) ?? await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("No se pudo generar la plantilla.");
  return new File([blob], teamLineupFileName(team.name), { type: blob.type || "image/webp" });
}

export async function createMatchFixtureShareFile(match: ArenaMatch, tournament: ArenaTournament | null) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar el fixture.");

  const [stadium, homeBadge, awayBadge, brand] = await Promise.all([
    loadCanvasImage("/assets/arena-stadium-bg-v2.webp"),
    loadCanvasImage(teamBadgeCardImage(match.homeTeam)),
    loadCanvasImage(teamBadgeCardImage(match.awayTeam)),
    loadCanvasImage("/assets/fubia-2026-ball-brand.webp")
  ]);

  drawShareBackground(ctx, 1080, 1350, stadium, "#ffdf6f");
  ctx.strokeStyle = "#d9a83a";
  ctx.lineWidth = 10;
  roundRectPath(ctx, 46, 46, 988, 1258, 56);
  ctx.stroke();

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 34px Arial";
  ctx.fillText("FULBITO ARENA", 80, 104);
  ctx.fillStyle = "rgba(255,255,255,.82)";
  ctx.font = "800 26px Arial";
  ctx.fillText(tournament?.name?.toUpperCase().slice(0, 34) || "PARTIDO OFICIAL", 80, 146);
  if (brand) drawContainImage(ctx, brand, 884, 72, 112, 112);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 74px Arial";
  ctx.textAlign = "center";
  ctx.fillText(match.status === "final" ? "RESULTADO FINAL" : "PROXIMO PARTIDO", 540, 244);
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 34px Arial";
  ctx.fillText([match.group_code ? `GRUPO ${match.group_code}` : match.phase, match.round_name].filter(Boolean).join(" / ").toUpperCase(), 540, 296);

  const homeName = match.homeTeam?.name ?? "Local";
  const awayName = match.awayTeam?.name ?? "Visitante";
  const cardY = 360;
  const drawTeamPanel = (team: ArenaTeam | null | undefined, image: HTMLImageElement | null, x: number, align: "left" | "right") => {
    ctx.fillStyle = "rgba(2, 8, 14, .78)";
    roundRectPath(ctx, x, cardY, 362, 430, 34);
    ctx.fill();
    drawSocialBadge(ctx, team, image, x + 86, cardY + 48, 190);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 40px Arial";
    ctx.textAlign = "center";
    drawWrappedText(ctx, team?.name ?? (align === "left" ? "Local" : "Visitante"), x + 181, cardY + 294, 292, 46, 2);
    ctx.fillStyle = team?.primary_color || "#ffdf6f";
    ctx.font = "900 30px Arial";
    ctx.fillText(team?.short_name ?? (align === "left" ? "LOC" : "VIS"), x + 181, cardY + 396);
  };
  drawTeamPanel(match.homeTeam, homeBadge, 92, "left");
  drawTeamPanel(match.awayTeam, awayBadge, 626, "right");

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 74px Arial";
  ctx.textAlign = "center";
  ctx.fillText(match.status === "final" ? `${match.home_score ?? 0} - ${match.away_score ?? 0}` : "VS", 540, 590);

  ctx.fillStyle = "rgba(2, 8, 14, .82)";
  roundRectPath(ctx, 108, 860, 864, 238, 36);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,223,111,.52)";
  ctx.lineWidth = 3;
  roundRectPath(ctx, 108, 860, 864, 238, 36);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 30px Arial";
  ctx.fillText("FECHA", 148, 926);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 44px Arial";
  ctx.fillText(formatDate(match.scheduled_at).toUpperCase(), 148, 984);
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 30px Arial";
  ctx.fillText("CANCHA", 148, 1046);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 38px Arial";
  drawWrappedText(ctx, match.venue?.name ?? "Cancha a confirmar", 148, 1098, 760, 42, 2);

  ctx.fillStyle = "rgba(255,255,255,.78)";
  ctx.font = "800 28px Arial";
  ctx.textAlign = "center";
  ctx.fillText("Compartilo por WhatsApp y segui el torneo en Fulbito Arena", 540, 1216);
  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 24px Arial";
  ctx.fillText("PUBLICIDAD Y FIXTURE EN UNA SOLA APP", 540, 1260);

  const blob = await canvasToBlob(canvas, "image/webp", .9) ?? await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("No se pudo generar el fixture.");
  return new File([blob], fixtureShareFileName(`${homeName}-vs-${awayName}`, "partido"), { type: blob.type || "image/webp" });
}

export async function createFriendlyMatchShareFile(match: FriendlyMatch) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar el amistoso.");

  const [stadium, homeBadge, awayBadge, brand] = await Promise.all([
    loadCanvasImage("/assets/arena-stadium-bg-v2.webp"),
    loadCanvasImage(teamBadgeCardImage(match.homeTeam)),
    loadCanvasImage(teamBadgeCardImage(match.awayTeam)),
    loadCanvasImage("/assets/fubia-2026-ball-brand.webp")
  ]);

  drawShareBackground(ctx, 1080, 1350, stadium, "#5bf5ff");
  ctx.strokeStyle = "#d9a83a";
  ctx.lineWidth = 10;
  roundRectPath(ctx, 46, 46, 988, 1258, 56);
  ctx.stroke();

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 34px Arial";
  ctx.fillText("FULBITO ARENA", 80, 104);
  ctx.fillStyle = "rgba(255,255,255,.82)";
  ctx.font = "800 26px Arial";
  ctx.fillText(match.status === "final" ? "RESULTADO AMISTOSO" : match.status === "open" ? "INVITACION AMISTOSO" : "AMISTOSO CONFIRMADO", 80, 146);
  if (brand) drawContainImage(ctx, brand, 884, 72, 112, 112);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 74px Arial";
  ctx.textAlign = "center";
  ctx.fillText(match.status === "final" ? "RESULTADO FINAL" : match.status === "open" ? "BUSCAMOS RIVAL" : "PARTIDO CONFIRMADO", 540, 244);
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 34px Arial";
  ctx.fillText(fieldModeCompactLabel(match.field_mode).toUpperCase(), 540, 296);

  const cardY = 360;
  const drawTeamPanel = (team: ArenaTeam | null | undefined, image: HTMLImageElement | null, x: number, fallback: string) => {
    ctx.fillStyle = "rgba(2, 8, 14, .78)";
    roundRectPath(ctx, x, cardY, 362, 430, 34);
    ctx.fill();
    drawSocialBadge(ctx, team, image, x + 86, cardY + 48, 190);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 40px Arial";
    ctx.textAlign = "center";
    drawWrappedText(ctx, team?.name ?? fallback, x + 181, cardY + 294, 292, 46, 2);
    ctx.fillStyle = team?.primary_color || "#ffdf6f";
    ctx.font = "900 30px Arial";
    ctx.fillText(team?.short_name ?? (team ? "CLUB" : "RIVAL"), x + 181, cardY + 396);
  };

  drawTeamPanel(match.homeTeam, homeBadge, 92, "Local");
  drawTeamPanel(match.awayTeam, awayBadge, 626, match.status === "open" ? "Rival pendiente" : "Visitante");

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 74px Arial";
  ctx.textAlign = "center";
  ctx.fillText(friendlyResultLabel(match) || "VS", 540, 590);

  ctx.fillStyle = "rgba(2, 8, 14, .82)";
  roundRectPath(ctx, 108, 860, 864, 238, 36);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,223,111,.52)";
  ctx.lineWidth = 3;
  roundRectPath(ctx, 108, 860, 864, 238, 36);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 30px Arial";
  ctx.fillText("FECHA", 148, 926);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 44px Arial";
  ctx.fillText(formatDate(match.scheduled_at).toUpperCase(), 148, 984);
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 30px Arial";
  ctx.fillText("CANCHA", 148, 1046);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 38px Arial";
  drawWrappedText(ctx, match.venue?.name ?? "Cancha a confirmar", 148, 1098, 760, 42, 2);

  ctx.fillStyle = "rgba(255,255,255,.78)";
  ctx.font = "800 28px Arial";
  ctx.textAlign = "center";
  ctx.fillText("Compartilo por WhatsApp y movelo con Fulbito Arena", 540, 1216);
  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 24px Arial";
  ctx.fillText("MARKETING BARRIAL + AMISTOSOS + EQUIPOS", 540, 1260);

  const blob = await canvasToBlob(canvas, "image/webp", .9) ?? await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("No se pudo generar el amistoso.");
  const homeName = match.homeTeam?.name ?? "local";
  const awayName = match.awayTeam?.name ?? "rival";
  return new File([blob], fixtureShareFileName(`${homeName}-vs-${awayName}`, "partido"), { type: blob.type || "image/webp" });
}
export async function createGroupFixtureShareFile({
  group,
  groupCode,
  matches,
  tournament
}: {
  group: ArenaTeam[];
  groupCode: string;
  matches: ArenaMatch[];
  tournament: ArenaTournament | null;
}) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1520;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar el grupo.");

  const [stadium, brand, ...badges] = await Promise.all([
    loadCanvasImage("/assets/arena-stadium-bg-v2.webp"),
    loadCanvasImage("/assets/fubia-2026-ball-brand.webp"),
    ...group.map((team) => loadCanvasImage(teamBadgeCardImage(team)))
  ]);

  drawShareBackground(ctx, 1080, 1520, stadium, "#5bf5ff");
  ctx.strokeStyle = "#d9a83a";
  ctx.lineWidth = 10;
  roundRectPath(ctx, 46, 46, 988, 1428, 56);
  ctx.stroke();

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 34px Arial";
  ctx.fillText("FULBITO ARENA", 80, 104);
  ctx.fillStyle = "rgba(255,255,255,.82)";
  ctx.font = "800 26px Arial";
  ctx.fillText(tournament?.name?.toUpperCase().slice(0, 34) || "TORNEO", 80, 146);
  if (brand) drawContainImage(ctx, brand, 884, 72, 112, 112);

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 84px Arial";
  ctx.fillText(`GRUPO ${groupCode}`, 540, 250);
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 30px Arial";
  ctx.fillText("TABLA + INTEGRANTES + PROXIMOS PARTIDOS", 540, 302);

  const tableX = 88;
  const rowWidth = 904;
  const rowHeight = 118;
  ctx.fillStyle = "rgba(2, 8, 14, .82)";
  roundRectPath(ctx, tableX, 360, rowWidth, 118 + Math.max(group.length, 4) * rowHeight, 36);
  ctx.fill();
  ctx.fillStyle = "rgba(255,223,111,.14)";
  roundRectPath(ctx, tableX + 18, 378, rowWidth - 36, 74, 22);
  ctx.fill();
  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 26px Arial";
  ctx.textAlign = "left";
  ctx.fillText("#", tableX + 46, 426);
  ctx.fillText("EQUIPO", tableX + 194, 426);
  ctx.textAlign = "center";
  ["PJ", "DG", "PTS"].forEach((label, index) => ctx.fillText(label, tableX + 610 + index * 108, 426));

  const teamsToRender = group.length ? group : [];
  teamsToRender.forEach((team, index) => {
    const y = 482 + index * rowHeight;
    ctx.strokeStyle = "rgba(255,255,255,.12)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tableX + 30, y - 22);
    ctx.lineTo(tableX + rowWidth - 30, y - 22);
    ctx.stroke();
    ctx.fillStyle = "#ffdf6f";
    ctx.font = "900 34px Arial";
    ctx.textAlign = "center";
    ctx.fillText(String(index + 1), tableX + 58, y + 42);
    drawSocialBadge(ctx, team, badges[index] ?? null, tableX + 104, y - 26, 76);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 32px Arial";
    ctx.textAlign = "left";
    ctx.fillText(team.name.slice(0, 22), tableX + 198, y + 18);
    ctx.fillStyle = "rgba(255,255,255,.66)";
    ctx.font = "800 24px Arial";
    ctx.fillText(team.short_name, tableX + 198, y + 54);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 30px Arial";
    [team.played ?? 0, team.goalDiff ?? 0, team.points ?? 0].forEach((value, valueIndex) => {
      ctx.fillText(String(value), tableX + 610 + valueIndex * 108, y + 28);
    });
  });

  for (let index = teamsToRender.length; index < 4; index += 1) {
    const y = 482 + index * rowHeight;
    ctx.fillStyle = "rgba(255,255,255,.44)";
    ctx.font = "800 28px Arial";
    ctx.textAlign = "left";
    ctx.fillText("Equipo por definir", tableX + 198, y + 26);
  }

  const fixtureY = 360 + 118 + Math.max(group.length, 4) * rowHeight + 58;
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 30px Arial";
  ctx.textAlign = "left";
  ctx.fillText("PROXIMOS CRUCES", 108, fixtureY);
  const nextMatches = matches.filter((match) => match.status !== "final").slice(0, 4);
  if (nextMatches.length) {
    nextMatches.forEach((match, index) => {
      const y = fixtureY + 44 + index * 82;
      ctx.fillStyle = "rgba(2, 8, 14, .76)";
      roundRectPath(ctx, 108, y, 864, 62, 18);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 25px Arial";
      ctx.textAlign = "left";
      const home = match.homeTeam?.short_name ?? "LOC";
      const away = match.awayTeam?.short_name ?? "VIS";
      ctx.fillText(`${home} vs ${away}`, 136, y + 40);
      ctx.fillStyle = "rgba(255,255,255,.72)";
      ctx.font = "800 22px Arial";
      ctx.textAlign = "right";
      ctx.fillText(formatDate(match.scheduled_at), 944, y + 40);
    });
  } else {
    ctx.fillStyle = "rgba(255,255,255,.7)";
    ctx.font = "800 30px Arial";
    ctx.fillText("Fixture a confirmar.", 108, fixtureY + 58);
  }

  ctx.fillStyle = "rgba(255,255,255,.78)";
  ctx.font = "800 28px Arial";
  ctx.textAlign = "center";
  ctx.fillText("Compartilo al grupo de WhatsApp y trae a todos a Fulbito Arena", 540, 1404);
  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 24px Arial";
  ctx.fillText("TABLAS, PARTIDOS, PLANTELES Y SPONSORS", 540, 1448);

  const blob = await canvasToBlob(canvas, "image/webp", .9) ?? await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("No se pudo generar el grupo.");
  return new File([blob], fixtureShareFileName(`${tournament?.name ?? "torneo"}-grupo-${groupCode}`, "grupo"), { type: blob.type || "image/webp" });
}

export async function createLeagueRoundShareFile({
  teams,
  matches,
  round,
  tournament
}: {
  teams: ArenaTeam[];
  matches: ArenaMatch[];
  round: RoundSummary | null;
  tournament: ArenaTournament | null;
}) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1520;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar la tabla.");

  const renderTeams = teams.slice(0, 22);
  const [stadium, brand, ...badges] = await Promise.all([
    loadCanvasImage("/assets/arena-stadium-bg-v2.webp"),
    loadCanvasImage("/assets/fubia-2026-ball-brand.webp"),
    ...renderTeams.map((team) => loadCanvasImage(teamBadgeCardImage(team)))
  ]);

  const roundLabel = round?.label ?? "Fecha";
  const completed = Boolean(round && round.matches.length && round.finalCount >= round.matches.length);
  const subtitle = completed
    ? `SE COMPLETO LA ${roundLabel.toUpperCase()}`
    : round
      ? `${roundLabel.toUpperCase()} EN JUEGO`
      : "TABLA GENERAL";

  drawShareBackground(ctx, 1080, 1520, stadium, "#5bf5ff");
  ctx.strokeStyle = "#d9a83a";
  ctx.lineWidth = 10;
  roundRectPath(ctx, 46, 46, 988, 1428, 56);
  ctx.stroke();

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 32px Arial";
  ctx.textAlign = "left";
  ctx.fillText("FULBITO ARENA", 80, 104);
  ctx.fillStyle = "rgba(255,255,255,.82)";
  ctx.font = "800 25px Arial";
  ctx.fillText((tournament?.name || "TORNEO APERTURA").toUpperCase().slice(0, 34), 80, 144);
  if (brand) drawContainImage(ctx, brand, 884, 72, 112, 112);

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 76px Arial";
  ctx.fillText("POSICIONES", 540, 244);
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 31px Arial";
  ctx.fillText(subtitle, 540, 296);

  const tableX = 70;
  const tableY = 354;
  const tableWidth = 940;
  const rowCount = Math.max(8, renderTeams.length || 8);
  const rowHeight = Math.max(34, Math.min(58, Math.floor(750 / rowCount)));
  const tableHeight = 78 + rowHeight * Math.max(renderTeams.length, 8);
  ctx.fillStyle = "rgba(2, 8, 14, .84)";
  roundRectPath(ctx, tableX, tableY, tableWidth, tableHeight, 34);
  ctx.fill();
  ctx.fillStyle = "rgba(255,223,111,.14)";
  roundRectPath(ctx, tableX + 18, tableY + 16, tableWidth - 36, 52, 18);
  ctx.fill();

  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 23px Arial";
  ctx.textAlign = "left";
  ctx.fillText("#", tableX + 34, tableY + 51);
  ctx.fillText("EQUIPO", tableX + 142, tableY + 51);
  ctx.textAlign = "center";
  [
    ["PTS", 632],
    ["G", 716],
    ["E", 782],
    ["P", 848],
    ["DIF", 920]
  ].forEach(([label, x]) => ctx.fillText(String(label), tableX + Number(x), tableY + 51));

  renderTeams.forEach((team, index) => {
    const y = tableY + 92 + index * rowHeight;
    ctx.strokeStyle = "rgba(255,255,255,.11)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tableX + 24, y - 16);
    ctx.lineTo(tableX + tableWidth - 24, y - 16);
    ctx.stroke();
    ctx.fillStyle = index < 4 ? "#ffdf6f" : "rgba(255,255,255,.82)";
    ctx.font = "900 25px Arial";
    ctx.textAlign = "center";
    ctx.fillText(String(index + 1), tableX + 38, y + 18);
    drawSocialBadge(ctx, team, badges[index] ?? null, tableX + 76, y - 22, Math.min(48, rowHeight + 4));
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${rowHeight <= 38 ? 22 : 26}px Arial`;
    ctx.textAlign = "left";
    ctx.fillText((team.name || team.short_name).toUpperCase().slice(0, rowHeight <= 38 ? 20 : 24), tableX + 142, y + 17);
    ctx.textAlign = "center";
    ctx.font = `900 ${rowHeight <= 38 ? 21 : 25}px Arial`;
    [
      team.points ?? 0,
      team.won ?? 0,
      team.drawn ?? 0,
      team.lost ?? 0,
      team.goalDiff ?? 0
    ].forEach((value, valueIndex) => {
      const x = [632, 716, 782, 848, 920][valueIndex];
      ctx.fillStyle = valueIndex === 0 ? "#ffdf6f" : "#ffffff";
      ctx.fillText(String(value), tableX + x, y + 17);
    });
  });

  const fixtureY = Math.min(1180, tableY + tableHeight + 48);
  const roundMatches = round?.matches.length ? round.matches : matches.filter((match) => match.status !== "final").slice(0, 4);
  ctx.fillStyle = "#5bf5ff";
  ctx.font = "900 30px Arial";
  ctx.textAlign = "left";
  ctx.fillText(roundMatches.some((match) => match.status === "final") ? `${roundLabel.toUpperCase()} / RESULTADOS` : `${roundLabel.toUpperCase()} / PARTIDOS`, 88, fixtureY);
  roundMatches.slice(0, 4).forEach((match, index) => {
    const y = fixtureY + 42 + index * 72;
    ctx.fillStyle = "rgba(2, 8, 14, .76)";
    roundRectPath(ctx, 88, y, 904, 54, 16);
    ctx.fill();
    const home = match.homeTeam?.short_name ?? "LOC";
    const away = match.awayTeam?.short_name ?? "VIS";
    const score = match.status === "final" && match.home_score !== null && match.away_score !== null
      ? `${match.home_score}-${match.away_score}`
      : "vs";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 24px Arial";
    ctx.textAlign = "left";
    ctx.fillText(`${home} ${score} ${away}`, 116, y + 35);
    ctx.fillStyle = "rgba(255,255,255,.72)";
    ctx.font = "800 20px Arial";
    ctx.textAlign = "right";
    ctx.fillText(match.venue?.name?.slice(0, 25) || formatDate(match.scheduled_at), 964, y + 35);
  });

  ctx.fillStyle = "rgba(255,255,255,.78)";
  ctx.font = "800 28px Arial";
  ctx.textAlign = "center";
  ctx.fillText("Compartilo por WhatsApp y move la fecha en Fulbito Arena", 540, 1404);
  ctx.fillStyle = "#ffdf6f";
  ctx.font = "900 24px Arial";
  ctx.fillText("TABLA + FIXTURE + EQUIPOS + SPONSORS", 540, 1448);

  const blob = await canvasToBlob(canvas, "image/webp", .9) ?? await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("No se pudo generar la tabla.");
  return new File([blob], fixtureShareFileName(`${tournament?.name ?? "torneo"}-${roundLabel}`, "tabla"), { type: blob.type || "image/webp" });
}

