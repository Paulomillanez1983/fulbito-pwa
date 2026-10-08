import { readFile } from "node:fs/promises";
import { join } from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { getInvitePreview, type InvitePreview } from "@/lib/invite-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const width = 1200;
const height = 630;

function wrapText(value: string, maxLength: number, maxLines: number) {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxLength && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/\s+\S*$/, "")}...`;
  }
  return lines;
}

/**
 * Respaldo cuando no hay ninguna foto que poner de fondo.
 *
 * Es el icono de la app y no la tarjeta del enlace: aca la imagen va DIFUMINADA detras del
 * texto de la invitacion, y la tarjeta tiene su propio titulo, que quedaria repetido y
 * manchado. Antes leia la vista previa social vieja, una maqueta con otro logo y pantallas
 * que no existen en la app, y era lo que salia en la vista previa de cada invitacion sin
 * foto.
 */
async function readDefaultImage() {
  return readFile(join(process.cwd(), "public", "assets", "icon-512.png"));
}

async function readFubiaLogo() {
  const source = await readFile(join(process.cwd(), "public", "assets", "fubia-2026-ball-brand.webp"));
  return sharp(source)
    .trim({ threshold: 8 })
    .resize({ height: 124, withoutEnlargement: true })
    .png()
    .toBuffer();
}

async function readRemoteImage(url: string) {
  try {
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) throw new Error(`Image fetch failed: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  } catch {
    return readDefaultImage();
  }
}

async function foregroundImage(source: Buffer, preview: InvitePreview) {
  const isTeamInvite = preview.kind === "team_player";
  const imageWidth = isTeamInvite ? 332 : 438;
  const imageHeight = isTeamInvite ? 332 : 286;
  const fit = isTeamInvite ? "contain" : "cover";
  const resized = await sharp(source)
    .resize(imageWidth, imageHeight, {
      fit,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .png()
    .toBuffer();

  const radius = isTeamInvite ? 166 : 34;
  const mask = Buffer.from(
    `<svg width="${imageWidth}" height="${imageHeight}" viewBox="0 0 ${imageWidth} ${imageHeight}" xmlns="http://www.w3.org/2000/svg"><rect width="${imageWidth}" height="${imageHeight}" rx="${radius}" ry="${radius}" fill="#fff"/></svg>`
  );

  return sharp(resized)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

function dataUri(type: "image/png" | "image/webp", buffer: Buffer) {
  return `data:${type};base64,${buffer.toString("base64")}`;
}

async function renderOgPng(preview: InvitePreview, background: Buffer, badge: Buffer, fubiaLogo: Buffer) {
  const isTeamInvite = preview.kind === "team_player";
  const eyebrow = preview.sourceKind === "venue" ? "INVITACION DE CANCHA PRO" : preview.kind === "tournament_team" ? "INVITACION AL TORNEO" : preview.kind === "team_player" ? "INVITACION AL PLANTEL" : "INVITACION FULBITO";
  const sponsorLabel = preview.sourceKind === "venue" && preview.sourceName ? `AUSPICIA ${preview.sourceName}` : preview.brandLabel;
  const headline = isTeamInvite ? preview.targetName : preview.targetName;
  const titleLines = wrapText(headline, 18, 2);
  const descriptionLines = wrapText(preview.description, 36, 4);
  const h = React.createElement;
  const backgroundUri = dataUri("image/png", background);
  const badgeUri = dataUri("image/png", badge);
  const fubiaUri = dataUri("image/png", fubiaLogo);

  const response = new ImageResponse(
    h("div", {
      style: {
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#06100e",
        color: "#fff8e8"
      }
    },
      h("img", {
        src: backgroundUri,
        style: {
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover"
        }
      }),
      h("div", {
        style: {
          position: "absolute",
          inset: 0,
          display: "flex",
          background: "linear-gradient(135deg, rgba(2,6,10,.72), rgba(2,6,10,.54) 48%, rgba(2,6,10,.92))"
        }
      }),
      h("div", {
        style: {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 160,
          display: "flex",
          background: "linear-gradient(150deg, rgba(10,95,51,.9), rgba(19,125,68,.78))",
          transform: "skewY(-4deg)",
          transformOrigin: "left bottom"
        }
      }),
      /*
       * EL ESCUDO, ENTERO. ACA ESTABA EL DEFECTO DE "EL LOGO NO QUEDA BIEN".
       *
       * Reportado por el dueño el 08/10/2026 con la captura de la invitacion de WhatsApp: en la placa del
       * torneo el escudo salia RECORTADO -se leia "VILLA...TURNU" y "TOR...ROL" en vez del nombre de la
       * liga alrededor del anillo-.
       *
       * La causa: `objectFit: "cover"` en una caja ACHATADA -438x286 dentro de 464x312-. `cover` llena la
       * caja y TIRA LO QUE SOBRA, y un escudo de futbol es REDONDO con el texto en el anillo: lo que sobra
       * es justamente el anillo. Arriba y abajo del anillo no hay nada que recortar, hay el nombre.
       *
       * El camino de la invitacion al plantel -el mismo archivo, la misma placa- ya lo hacia bien con
       * `contain` y una caja CUADRADA. La placa del torneo era la unica que recortaba, asi que ahora usa la
       * misma receta: caja cuadrada con marco circular y `contain`. El escudo entra completo o no entra,
       * pero nunca a medias: para un escudo, "un poco recortado" es un escudo con el nombre mal escrito.
       */
      h("div", {
        style: {
          position: "absolute",
          left: isTeamInvite ? 54 : 62,
          top: isTeamInvite ? 84 : 88,
          width: isTeamInvite ? 380 : 372,
          height: isTeamInvite ? 380 : 372,
          borderRadius: isTeamInvite ? 190 : 186,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(2,8,12,.64)",
          border: "3px solid rgba(238,193,92,.88)",
          boxShadow: "0 22px 70px rgba(0,0,0,.38)"
        }
      },
        h("img", {
          src: badgeUri,
          style: {
            width: isTeamInvite ? 332 : 324,
            height: isTeamInvite ? 332 : 324,
            objectFit: "contain",
            borderRadius: isTeamInvite ? 166 : 162
          }
        })
      ),
      h("div", {
        style: {
          position: "absolute",
          left: 556,
          top: 88,
          width: 568,
          height: 388,
          padding: "34px 40px 28px",
          display: "flex",
          flexDirection: "column",
          background: "rgba(5,10,16,.62)",
          border: "1px solid rgba(255,255,255,.14)",
          borderRadius: 36
        }
      },
        h("div", {
          style: {
            width: preview.sourceKind === "venue" ? 326 : 238,
            height: 34,
            borderRadius: 17,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(90deg, #f5d36f, #d49a33)",
            color: "#06100e",
            fontSize: 17,
            fontWeight: 700,
            letterSpacing: 2
          }
        }, sponsorLabel.toUpperCase().slice(0, 28)),
        h("div", {
          style: {
            marginTop: 22,
            color: "#eec15c",
            fontSize: 19,
            fontWeight: 700,
            letterSpacing: 2
          }
        }, eyebrow),
        h("div", {
          style: {
            marginTop: 22,
            display: "flex",
            flexDirection: "column",
            gap: 4
          }
        }, ...titleLines.map((line) => h("div", {
          key: line,
          style: {
            color: "#fff8e8",
            fontSize: titleLines.length > 1 ? 56 : 68,
            fontWeight: 700,
            lineHeight: 1
          }
        }, line))),
        h("div", {
          style: {
            marginTop: 28,
            display: "flex",
            flexDirection: "column",
            gap: 7
          }
        }, ...descriptionLines.map((line) => h("div", {
          key: line,
          style: {
            color: "rgba(255,255,255,.82)",
            fontSize: 23,
            fontWeight: 400,
            lineHeight: 1.14
          }
        }, line)))
      ),
      h("div", {
        style: {
          position: "absolute",
          left: 596,
          bottom: 34,
          width: 310,
          height: 48,
          borderRadius: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(255,255,255,.14)",
          border: "1px solid rgba(255,255,255,.2)",
          color: "#fff8e8",
          fontSize: 20,
          fontWeight: 700
        }
      }, "Abrir invitacion"),
      h("div", {
        style: {
          position: "absolute",
          left: 54,
          bottom: 30,
          width: 144,
          height: 128,
          borderRadius: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(255,248,232,.84)",
          border: "1px solid rgba(238,193,92,.54)",
          boxShadow: "0 16px 44px rgba(0,0,0,.22)"
        }
      },
        h("img", {
          src: fubiaUri,
          style: {
            width: 118,
            height: 112,
            objectFit: "contain"
          }
        })
      ),
      h("div", {
        style: {
          position: "absolute",
          right: 80,
          bottom: 48,
          color: "rgba(255,255,255,.68)",
          fontSize: 18,
          fontWeight: 700
        }
      }, "fulbito.app")
    ),
    {
      width,
      height
    }
  );
  return Buffer.from(await response.arrayBuffer());
}

export async function GET(_request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const preview = await getInvitePreview(code);
  const source = await readRemoteImage(preview.imageUrl);
  const background = await sharp(source)
    .resize(width, height, { fit: "cover" })
    .blur(18)
    .modulate({ saturation: 1.1, brightness: 0.82 })
    .png()
    .toBuffer();
  const badge = await foregroundImage(source, preview);
  const fubiaLogo = await readFubiaLogo();
  const png = await renderOgPng(preview, background, badge, fubiaLogo);

  const image = await sharp(png)
    .webp({ quality: 78, effort: 4 })
    .toBuffer();

  return new Response(new Uint8Array(image), {
    headers: {
      "content-type": "image/webp",
      "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
    }
  });
}
