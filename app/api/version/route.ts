import { NextResponse } from "next/server";

/**
 * LA VERSION QUE ESTA SIRVIENDO EL SERVIDOR.
 *
 * Existe para que la app pueda darse cuenta sola de que salio una version nueva. Antes eso no se sabia de
 * ninguna forma: la app instalada seguia con la version que tenia guardada -el service worker le sirve el
 * HTML guardado y ese HTML pide sus propios archivos- y desde adentro no habia manera de notarlo. El que
 * transmite no se enteraba de que la correccion ya estaba publicada; el que mira, menos.
 *
 * Con esto, la pantalla pregunta cada tanto que version hay y, si cambio, muestra el aviso de actualizar
 * (ver `components/app-update-alert.tsx`).
 *
 * Va con `no-store` a proposito: pregunatar por la version no es algo que se pueda contestar con algo
 * guardado, porque entonces la respuesta seria siempre la misma y el aviso no saldria nunca.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const crudo = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "";
  // Los mismos siete caracteres que muestra la pantalla de transmision: asi se comparan de un vistazo.
  const version = crudo ? crudo.slice(0, 7) : "dev";
  return NextResponse.json(
    { version },
    { headers: { "cache-control": "no-store, max-age=0" } }
  );
}
