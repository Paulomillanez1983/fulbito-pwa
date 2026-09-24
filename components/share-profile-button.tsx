"use client";

import { useState } from "react";
import { Check, Link2, Share2 } from "lucide-react";

/**
 * Compartir mi ficha.
 *
 * Es el boton mas importante de la pantalla, aunque no lo parezca: el mapa se llena cuando cada
 * profe comparte su ficha, no cuando nosotros cargamos datos. Cada ficha compartida es una ficha
 * nueva potencial, y el que la recibe entiende en dos segundos de que se trata porque el mensaje
 * ya viene escrito.
 *
 * Por eso intenta primero `navigator.share` (en el celular abre la hoja del sistema, con WhatsApp
 * entre las primeras opciones, que es donde estan todos) y solo cae al portapapeles si el sistema
 * no lo soporta o el navegador de escritorio no tiene esa API. El texto que se comparte no es la
 * URL pelada: es el nombre, para que el que lo recibe sepa a quien esta mirando antes de abrir.
 */
export function ShareProfileButton({ nombre, rol, texto = "Compartir" }: { nombre: string; rol: string; texto?: string }) {
  const [copiado, setCopiado] = useState(false);

  async function compartir() {
    const url = typeof window === "undefined" ? "" : window.location.href;
    if (!url) return;
    const texto = `${nombre} · ${rol} en Fulbito Arena`;

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: texto, text: texto, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2200);
    } catch {
      /*
       * Si el usuario cancela la hoja del sistema, `navigator.share` lanza. Eso NO es un error que
       * haya que contarle: cancelar es una respuesta legitima. Solo se intenta el portapapeles
       * cuando la hoja no existe, que es el caso en el que el usuario igual esperaba algo.
       */
      try {
        await navigator.clipboard.writeText(url);
        setCopiado(true);
        window.setTimeout(() => setCopiado(false), 2200);
      } catch {
        // Sin portapapeles y sin hoja de compartir, el enlace esta en la barra del navegador.
      }
    }
  }

  return (
    <button className="professor-public__compartir" onClick={compartir} type="button">
      {copiado ? <Check size={17} /> : typeof navigator !== "undefined" && typeof navigator.share === "function" ? <Share2 size={17} /> : <Link2 size={17} />}
      {copiado ? "Enlace copiado" : texto}
    </button>
  );
}
