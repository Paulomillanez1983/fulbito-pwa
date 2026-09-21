"use client";

import { useEffect, useState } from "react";
import { Store } from "lucide-react";
import { myStoreChangedEvent } from "@/lib/stores";

/**
 * "Mi tienda" en la barra superior.
 *
 * El vendedor tiene que poder entrar a administrar su tienda desde cualquier pantalla. Antes
 * el unico acceso estaba al final de la vitrina, despues de todas las tiendas: para cambiar
 * una foto habia que bajar media pantalla y adivinar que eso existia.
 *
 * No se muestra siempre. Si el usuario no vende, "Mi tienda" no lleva a ningun lado y
 * ocuparia el lugar mas visible de la app, al lado del avatar. Por eso se pregunta una sola
 * vez si tiene tienda propia (una lectura de una columna) y, mientras no se sabe, no se
 * dibuja nada: un boton que aparece y desaparece se ve peor que uno que llega un instante
 * despues.
 *
 * La barra se entera de los cambios por `myStoreChangedEvent`: cuando el vendedor da de alta
 * su tienda o la da de baja, la pantalla avisa y el boton aparece o se va, sin recargar.
 */
export function MyStoreButton({ onOpen, userId }: { onOpen: () => void; userId: string }) {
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
        // Si la lectura falla no se inventa un boton: la barra queda como estaba.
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

  if (!hasStore) return null;

  return (
    <button aria-label="Abrir mi tienda" className="top-my-store-button" onClick={onOpen} type="button">
      <Store size={16} />
      <span>Mi tienda</span>
    </button>
  );
}
