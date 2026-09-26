"use client";

import { useEffect, useState } from "react";

// El cliente de Supabase llega en un import dinamico: es el mismo camino que usa la campanita,
// y mantiene el paquete de Supabase fuera del primer render de una pantalla publica.
async function getBrowserSupabaseClient() {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
  return createSupabaseBrowserClient();
}

/**
 * EL BOTON DE BORRAR LA CUENTA
 *
 * Es el unico boton de la app que no se deshace, asi que esta escrito para que cueste apretarlo
 * sin querer: hay que escribir la palabra ELIMINAR a mano. Un boton rojo y un "estas seguro?"
 * no alcanzan para algo que borra la cuenta y todo lo que cuelga de ella.
 *
 * Lo que se muestra depende de si hay sesion o no. Sin sesion no hay nada que borrar de este
 * lado: la pantalla queda como pagina de instrucciones, que es lo que Google Play necesita que
 * sea publica y legible sin entrar.
 */

const CONFIRMACION = "ELIMINAR";

export function DeleteAccountPanel() {
  const [email, setEmail] = useState<string | null>(null);
  const [revisado, setRevisado] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);

  useEffect(() => {
    let activo = true;
    (async () => {
      const supabase = await getBrowserSupabaseClient();
      const { data } = await supabase.auth.getUser();
      if (!activo) return;
      setEmail(data.user?.email ?? null);
      setRevisado(true);
    })().catch(() => {
      if (activo) setRevisado(true);
    });
    return () => {
      activo = false;
    };
  }, []);

  async function borrar() {
    setEnviando(true);
    setError("");
    try {
      const respuesta = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmacion: CONFIRMACION })
      });
      const cuerpo = (await respuesta.json().catch(() => ({}))) as { error?: string };

      if (!respuesta.ok) {
        setError(cuerpo.error || "No pudimos borrar la cuenta. Proba de nuevo o escribi a soporte.");
        setEnviando(false);
        return;
      }

      setListo(true);

      /*
        Se cierra la sesion DESPUES de borrar, y con `scope: local`: la cuenta ya no existe, asi
        que no hay a quien avisarle del lado del servidor. Si esto falla igual hay que sacar a la
        persona de la app, porque su cuenta ya no esta.
      */
      try {
        const supabase = await getBrowserSupabaseClient();
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // La cuenta ya se borro: no poder cerrar la sesion no cambia el resultado.
      }
      window.setTimeout(() => {
        window.location.href = "/";
      }, 2500);
    } catch {
      setError("No pudimos borrar la cuenta. Revisa la conexion y proba de nuevo.");
      setEnviando(false);
    }
  }

  if (!revisado) {
    return (
      <div className="eliminar-cuenta-bloque">
        <h2>Borrar mi cuenta ahora</h2>
        <p className="eliminar-cuenta-estado">Revisando tu sesion…</p>
      </div>
    );
  }

  if (listo) {
    return (
      <div className="eliminar-cuenta-bloque">
        <h2>Tu cuenta fue borrada</h2>
        <p className="eliminar-cuenta-listo">
          Ya no queda nada asociado a tu cuenta. Cerramos tu sesion y te llevamos al inicio.
        </p>
      </div>
    );
  }

  if (!email) {
    return (
      <div className="eliminar-cuenta-bloque">
        <h2>Borrar mi cuenta</h2>
        <p className="eliminar-cuenta-estado">
          Para borrar tu cuenta desde aca tenes que estar adentro de la app. Entra con tu cuenta de Google y volve a
          esta pantalla, o pedilo por soporte siguiendo los pasos de arriba.
        </p>
      </div>
    );
  }

  const puedeConfirmar = texto.trim().toUpperCase() === CONFIRMACION && !enviando;

  return (
    <div className="eliminar-cuenta-bloque">
      <h2>Borrar mi cuenta ahora</h2>
      <p className="eliminar-cuenta-estado">
        Sesion iniciada como <strong>{email}</strong>. Esto borra tu cuenta y todo lo que cuelga de ella: perfil,
        equipo, ficha de jugador, avisos, mensajes de soporte y las fotos que hayas subido.
      </p>
      <div className="eliminar-cuenta-confirmar">
        <label htmlFor="fulbito-confirmar-borrado">
          Para confirmar, escribi la palabra {CONFIRMACION} y toca el boton. No se puede deshacer.
        </label>
        <input
          autoComplete="off"
          id="fulbito-confirmar-borrado"
          onChange={(evento) => setTexto(evento.target.value)}
          placeholder={CONFIRMACION}
          type="text"
          value={texto}
        />
        <button className="eliminar-cuenta-boton" disabled={!puedeConfirmar} onClick={borrar} type="button">
          {enviando ? "Borrando…" : "Borrar mi cuenta para siempre"}
        </button>
      </div>
      {error ? <p className="eliminar-cuenta-error">{error}</p> : null}
    </div>
  );
}
