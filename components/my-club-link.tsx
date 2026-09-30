"use client";

/**
 * LA PUERTA AL PANEL DEL CLUB (o al de la federacion), EN EL MENU DE LA CUENTA.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ES UN COMPONENTE APARTE Y NO UNA PROPIEDAD MAS DEL MENU
 * ---------------------------------------------------------------------------
 *
 * El menu se dibuja desde `arena-experience.tsx`, que es el archivo con tope de peso de este
 * proyecto: hoy esta a menos de 600 bytes de los 270.000 que aguanta el navegador del telefono. Pasar
 * una propiedad nueva desde ahi obliga a tocar ese archivo para un dato que el menu puede averiguar
 * solo, asi que la puerta se resuelve adentro de este componente y el menu solo tiene que dibujarla.
 *
 * Y pregunta al navegador por el mismo motivo que el selector de categoria: es un dato de quien tiene
 * un club. Para el resto de las cuentas —que son la mayoria— la consulta no devuelve nada, el
 * componente no dibuja un solo pixel y el menu queda exactamente como estaba.
 *
 * Si la cuenta tiene las dos cosas —un club y una federacion pueden convivir, son fichas distintas—
 * gana la federacion: es la que agrupa y la que no tiene otro lugar donde verse.
 */

import { useEffect, useState } from "react";
import { Building2, Network } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/** Los mismos tipos de ficha que agrupan equipos, mas la federacion. */
const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club"];

export function MyClubLink() {
  const [destino, setDestino] = useState<{ href: string; label: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase.auth.getUser();
        const userId = data?.user?.id;
        if (!userId) return;
        const { data: fichas } = await supabase.from("professors").select("id,kind").eq("owner_id", userId);
        if (!vivo) return;
        const tipos = new Set(((fichas ?? []) as { kind: string | null }[]).map((ficha) => String(ficha.kind)));
        /*
         * Una liga va al mismo panel que una federacion: las dos AGRUPAN a otras instituciones (la
         * federacion agrupa ligas, la liga agrupa clubes) y el panel ya sabe de que tipo es. Si la
         * cuenta tiene las dos, gana la federacion, que es la que agrupa mas.
         */
        if (tipos.has("federacion")) setDestino({ href: "/federacion", label: "Mi federacion" });
        else if (tipos.has("liga")) setDestino({ href: "/federacion", label: "Mi liga" });
        else if (TIPOS_CON_EQUIPOS.some((tipo) => tipos.has(tipo))) setDestino({ href: "/club", label: "Mi club" });
      } catch {
        /* Sin dato no se dibuja la puerta: el menu tiene que funcionar igual. */
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  if (!destino) return null;

  const esFederacion = destino.href === "/federacion";

  return (
    <button
      onClick={() => {
        window.location.href = destino.href;
      }}
      type="button"
    >
      {esFederacion ? <Network size={16} /> : <Building2 size={16} />}
      {destino.label}
    </button>
  );
}
