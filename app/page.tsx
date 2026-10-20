import { HomeBootShell } from "@/components/home-boot-shell";
import { InAppGate } from "@/components/in-app-gate";
import { getSupabaseEnv } from "@/lib/supabase/config";

/**
 * LA PORTADA, ESTATICA (20/10/2026).
 *
 * QUE CAMBIO Y POR QUE
 *
 * Antes esta pagina hacia tres cosas que la volvian dinamica, y una pagina dinamica no se cachea:
 * leia `headers()` para detectar el navegador interno de WhatsApp, leia `searchParams` para
 * desviar los enlaces con intencion (`?start=venues`, `?join=...`) y, con sesion, redirigia.
 *
 * Las tres se fueron a donde corresponden:
 *
 *   - El desvio por navegador interno lo hace `components/in-app-gate.tsx`, en el navegador, que
 *     es el unico que conoce su propio User-Agent.
 *   - Los enlaces con intencion los resuelve `proxy.ts` con un REWRITE, antes de llegar aca. Se
 *     eligio rewrite y no redirect a proposito: un 307 en la entrada es lo que envenenaba el cache
 *     del service worker y dejo la app instalada sin abrir (18/10/2026).
 *   - Con sesion, `proxy.ts` ya reescribia `/` a `/app`. Eso no cambio.
 *
 * Lo que queda es una pantalla que no depende de nadie: se genera una vez y se sirve desde el CDN.
 * El que llega desde un buscador o desde un link de WhatsApp no espera a que arranque una funcion.
 */
export default function HomePage() {
  return (
    <InAppGate>
      <HomeBootShell configured={getSupabaseEnv().configured} />
    </InAppGate>
  );
}
