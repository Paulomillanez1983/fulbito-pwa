"use client";

import { useEffect, useState } from "react";
import { Store } from "lucide-react";
import { myStoreChangedEvent } from "@/lib/stores";

/**
 * El acceso a Tiendas en la barra de arriba: UN solo boton, y es para todos.
 *
 * QUE HABIA ANTES, Y POR QUE YA NO
 * --------------------------------
 * Hubo dos botones de tienda pegados en la misma fila: "Tiendas" (la seccion) y "Mi tienda" (el
 * panel del vendedor). El comentario de "Mi tienda" ya avisaba el problema —"tienda" y "mi
 * tienda" se parecen demasiado, y dos redondeles pegados no dicen cual es cual—, y ademas los dos
 * juntos no entran: medido con la hoja real a 384 px, con los dos botones la marca se queda con
 * 84 px y la linea de estado no entra en la barra.
 *
 * Ahora hay un solo boton y el destino depende de quien lo toca:
 *
 *   - quien VENDE: abre Tiendas con "Mi tienda" ya desplegado, que es exactamente lo que hacia el
 *     boton aparte. No pierde el acceso en un toque desde cualquier pantalla.
 *   - quien NO vende: abre la vitrina.
 *
 * Se pregunta una sola vez si tiene tienda propia (una lectura de una columna) y la barra se
 * entera de los cambios por `myStoreChangedEvent`, asi que publicar o dar de baja la tienda cambia
 * el destino del boton en el acto, sin recargar.
 *
 * POR QUE ES UN HIJO DEL GRUPO DE ACCESOS Y NO UN HUECO NUEVO DE LA BARRA
 * ----------------------------------------------------------------------
 * La barra es un grid de TRES columnas —marca, accesos y la campanita del admin— y la campanita
 * tiene `grid-column: 3` escrito a mano. Meter un cuarto hijo hace que el navegador abra una
 * SEGUNDA FILA implicita: medido con la hoja real a 384 px, la barra pasa de 72 a 122 px de alto y
 * la marca y los accesos quedan superpuestos 130 px. Por eso va adentro del grupo.
 *
 * No lleva texto: mide lo mismo que los otros accesos de la fila. Su etiqueta accesible dice
 * "Tiendas", que es el nombre de la seccion a la que lleva.
 */
export function TopbarStoreAccess({
  onOpenMine,
  onOpenStores,
  storesActive = false,
  userId
}: {
  onOpenMine: () => void;
  onOpenStores: () => void;
  /** Si se esta mirando Tiendas: marca el acceso, porque la barra de abajo no la resalta. */
  storesActive?: boolean;
  userId: string;
}) {
  const [hasStore, setHasStore] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function check() {
      try {
        // Import dinamico: la barra superior se dibuja en toda la app y no tiene por que
        // arrastrar el cliente de Supabase en la carga inicial de quien no vende.
        const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
        const { data } = await createSupabaseBrowserClient()
          .from("stores")
          .select("id")
          .eq("owner_id", userId)
          .limit(1);
        if (mounted) setHasStore(Boolean(data?.length));
      } catch {
        // Si la lectura falla, el boton sigue abriendo la vitrina. Antes se escondia el boton
        // entero porque "Mi tienda" no llevaba a ningun lado; ahora la vitrina es un destino
        // valido para cualquiera, asi que no hay nada que esconder.
        if (mounted) setHasStore(false);
      }
    }

    void check();
    const refresh = () => {
      void check();
    };
    window.addEventListener(myStoreChangedEvent, refresh);
    return () => {
      mounted = false;
      window.removeEventListener(myStoreChangedEvent, refresh);
    };
  }, [userId]);

  return (
    <button
      aria-current={storesActive ? "page" : undefined}
      aria-label="Tiendas"
      className="game-topbar__acceso"
      onClick={hasStore ? onOpenMine : onOpenStores}
      title="Tiendas"
      type="button"
    >
      <Store size={19} />
    </button>
  );
}
