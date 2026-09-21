import { readFile } from "node:fs/promises";
import { join } from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { getFriendlyPreview, type FriendlyPreview } from "@/lib/friendly-preview";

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
 * texto del partido, y la tarjeta tiene su propio titulo, que quedaria repetido y manchado.
 * Antes leia la vista previa social vieja, una maqueta con otro logo y pantallas que no
 * existen en la app, y era lo que salia en la vista previa de cada partido compartido sin
 * foto.
 */
async function readDefaultImage() {
  return readFile(join(process.cwd(), "public", "assets", "icon-512.png"));
}

async function readFubiaLogo() {
  const source = await readFile(join(process.cwd(), "public", "assets", "fubia-2026-ball-brand.webp"));
  return sharp(source)
    .trim({ threshold: 8 })
    .resize({ height: 126, withoutEnlargement: true })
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

async function foregroundClubImage(source: Buffer) {
  const imageWidth = 356;
  const imageHeight = 356;
  const resized = await sharp(source)
    .resize(imageWidth, imageHeight, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .png()
    .toBuffer();

  const mask = Buffer.from(
    `<svg width="${imageWidth}" height="${imageHeight}" viewBox="0 0 ${imageWidth} ${imageHeight}" xmlns="http://www.w3.org/2000/svg"><rect width="${imageWidth}" height="${imageHeight}" rx="54" ry="54" fill="#fff"/></svg>`
  );

  return sharp(resized)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

function dataUri(type: "image/png", buffer: Buffer) {
  return `data:${type};base64,${buffer.toString("base64")}`;
}

async function renderFriendlyOgPng(
  preview: FriendlyPreview,
  background: Buffer,
  homeClubImage: Buffer,
  awayClubImage: Buffer | null,
  fubiaLogo: Buffer
) {
  const titleLines = wrapText(preview.targetName, 26, 2);
  const descriptionLines = wrapText(preview.description, 42, 3);
  const fieldLabel = preview.fieldLabel || (preview.fieldMode === "Fulbito" ? "AMISTOSO" : preview.fieldMode.replace("v", "VS"));
  const hasAway = Boolean(preview.awayTeamName && awayClubImage);
  const h = React.createElement;
  const backgroundUri = dataUri("image/png", background);
  const homeUri = dataUri("image/png", homeClubImage);
  const awayUri = awayClubImage ? dataUri("image/png", awayClubImage) : "";
  const fubiaUri = dataUri("image/png", fubiaLogo);

  const response = new ImageResponse(
    h("div", {
      style: {
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#06100e",
        color: "#fff8e8",
        overflow: "hidden"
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
          background: "linear-gradient(135deg, rgba(2,6,10,.70), rgba(2,6,10,.42) 42%, rgba(2,6,10,.91))"
        }
      }),
      h("div", {
        style: {
          position: "absolute",
          left: -80,
          right: -80,
          bottom: -76,
          height: 250,
          display: "flex",
          background:
            "linear-gradient(90deg, rgba(255,255,255,.16) 0 1px, transparent 1px 12.5%), repeating-linear-gradient(90deg, #149258 0 9%, #0b6a3f 9% 18%)",
          borderTop: "3px solid rgba(255,255,255,.18)"
        }
      }),
      h("div", {
        style: {
          position: "absolute",
          left: 52,
          top: 66,
          width: 462,
          height: 420,
          borderRadius: 64,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 18,
          background:
            "radial-gradient(circle at 50% 0, rgba(255,231,119,.26), transparent 45%), rgba(2,8,12,.70)",
          border: "3px solid rgba(238,193,92,.9)",
          boxShadow: "0 28px 86px rgba(0,0,0,.44), inset 0 1px 0 rgba(255,255,255,.24)"
        }
      },
        h("div", {
          style: {
            width: hasAway ? 176 : 326,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12
          }
        },
          h("img", {
            src: homeUri,
            style: {
              width: hasAway ? 176 : 326,
              height: hasAway ? 176 : 326,
              objectFit: "contain",
              borderRadius: hasAway ? 34 : 54
            }
          }),
          h("div", {
            style: {
              color: "#fff8e8",
              fontSize: hasAway ? 22 : 26,
              fontWeight: 900,
              textAlign: "center",
              maxWidth: hasAway ? 176 : 326
            }
          }, preview.homeTeamName)
        ),
        hasAway ? h("div", {
          style: {
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            color: "#ffdf6f",
            fontSize: preview.scoreLabel ? 34 : 32,
            fontWeight: 900
          }
        }, preview.scoreLabel || "VS") : null,
        hasAway ? h("div", {
          style: {
            width: 176,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12
          }
        },
          h("img", {
            src: awayUri,
            style: {
              width: 176,
              height: 176,
              objectFit: "contain",
              borderRadius: 34
            }
          }),
          h("div", {
            style: {
              color: "#fff8e8",
              fontSize: 22,
              fontWeight: 900,
              textAlign: "center",
              maxWidth: 176
            }
          }, preview.awayTeamName)
        ) : null
      ),
      h("div", {
        style: {
          position: "absolute",
          left: 552,
          top: 72,
          width: 584,
          height: 410,
          padding: "34px 38px 30px",
          display: "flex",
          flexDirection: "column",
          background: "rgba(5,10,16,.68)",
          border: "1px solid rgba(255,255,255,.16)",
          borderRadius: 38,
          boxShadow: "0 24px 70px rgba(0,0,0,.32)"
        }
      },
        h("div", {
          style: {
            display: "flex",
            gap: 12
          }
        },
          h("div", {
            style: {
              width: 208,
              height: 34,
              borderRadius: 17,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "linear-gradient(90deg, #f5d36f, #d49a33)",
              color: "#06100e",
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: 1.6
            }
          }, "FULBITO"),
          h("div", {
            style: {
              width: 154,
              height: 34,
              borderRadius: 17,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(85,246,255,.16)",
              border: "1px solid rgba(85,246,255,.26)",
              color: "#dffcff",
              fontSize: 16,
              fontWeight: 700
            }
          }, fieldLabel.toUpperCase())
        ),
        h("div", {
          style: {
            marginTop: 22,
            color: "#eec15c",
            fontSize: 19,
            fontWeight: 700,
            letterSpacing: 2
          }
        }, preview.status === "final" ? "RESULTADO AMISTOSO" : hasAway ? "AMISTOSO CONFIRMADO" : "DESAFIO AMISTOSO"),
        h("div", {
          style: {
            marginTop: 20,
            display: "flex",
            flexDirection: "column",
            gap: 4
          }
        }, ...titleLines.map((line) => h("div", {
          key: line,
          style: {
            color: "#fff8e8",
            fontSize: titleLines.length > 1 ? 48 : 60,
            fontWeight: 700,
            lineHeight: 1
          }
        }, line))),
        preview.scoreLabel ? h("div", {
          style: {
            marginTop: 18,
            color: "#ffdf6f",
            fontSize: 64,
            fontWeight: 900,
            lineHeight: 1
          }
        }, preview.scoreLabel) : null,
        h("div", {
          style: {
            marginTop: preview.scoreLabel ? 16 : 24,
            display: "flex",
            flexDirection: "column",
            gap: 7
          }
        }, ...descriptionLines.map((line) => h("div", {
          key: line,
          style: {
            color: "rgba(255,255,255,.82)",
            fontSize: 21,
            fontWeight: 400,
            lineHeight: 1.14
          }
        }, line)))
      ),
      h("div", {
        style: {
          position: "absolute",
          left: 574,
          bottom: 34,
          width: 310,
          height: 48,
          borderRadius: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(255,255,255,.14)",
          border: "1px solid rgba(255,255,255,.22)",
          color: "#fff8e8",
          fontSize: 20,
          fontWeight: 700
        }
      }, preview.ctaLabel),
      h("div", {
        style: {
          position: "absolute",
          right: 54,
          bottom: 28,
          width: 130,
          height: 114,
          borderRadius: 22,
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
            width: 106,
            height: 100,
            objectFit: "contain"
          }
        })
      ),
      h("div", {
        style: {
          position: "absolute",
          left: 62,
          bottom: 48,
          color: "rgba(255,255,255,.7)",
          fontSize: 16,
          fontWeight: 700
        }
      }, "Marketing Fulbito")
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
  const preview = await getFriendlyPreview(code);
  const [backgroundSource, homeSource, awaySource] = await Promise.all([
    readRemoteImage(preview.backgroundImageUrl || preview.imageUrl),
    readRemoteImage(preview.homeImageUrl || preview.imageUrl),
    preview.awayImageUrl ? readRemoteImage(preview.awayImageUrl) : Promise.resolve(null)
  ]);
  const background = await sharp(backgroundSource)
    .resize(width, height, { fit: "cover" })
    .blur(18)
    .modulate({ saturation: 1.12, brightness: 0.82 })
    .png()
    .toBuffer();
  const homeClubImage = await foregroundClubImage(homeSource);
  const awayClubImage = awaySource ? await foregroundClubImage(awaySource) : null;
  const fubiaLogo = await readFubiaLogo();
  const png = await renderFriendlyOgPng(preview, background, homeClubImage, awayClubImage, fubiaLogo);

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
