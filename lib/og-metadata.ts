import type { Metadata } from "next";

import { ogPuestoDe } from "@/lib/og-puesto";

/**
 * Los metadatos que arma el preview cuando alguien manda una invitacion por WhatsApp.
 *
 * POR QUE VIVE ACA Y NO EN CADA PANTALLA
 * --------------------------------------
 * El enlace de invitacion (`/?join=...&team=...&puesto=arquero`) NO se sirve desde la raiz: la raiz
 * redirige a `/app?...`, y el que arma el preview es el HTML de la pantalla que finalmente responde.
 * Por eso lo usan las dos pantallas, y por eso el armado esta una sola vez aca.
 *
 * El titulo y la descripcion son los del mensaje que el club ya manda (ver
 * `lib/use-team-player-invite.ts`), para que la imagen, el titulo y el texto digan lo mismo. No se
 * agrega ninguna promesa que el club no haya hecho: ni precio, ni fecha, ni cantidad de puestos.
 */
export function ogMetadataDePuesto(position?: string | null): Metadata {
  const puesto = ogPuestoDe(position);
  if (!puesto) return {};

  const imagen = `/og/puesto-${puesto.slug}.jpg`;
  const titulo = `Falta un ${puesto.nombre.toLowerCase()} | Fulbito Arena`;
  const descripcion = "El puesto es tuyo. Entrá, cargá tu ficha y quedá en el plantel.";

  return {
    title: titulo,
    description: descripcion,
    openGraph: {
      title: `Falta un ${puesto.nombre.toLowerCase()}`,
      description: descripcion,
      images: [{ url: imagen, width: 1200, height: 630, alt: `${puesto.nombre} en Fulbito Arena` }]
    },
    twitter: {
      card: "summary_large_image",
      title: titulo,
      description: descripcion,
      images: [imagen]
    }
  };
}
