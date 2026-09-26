"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Eye, EyeOff, LoaderCircle, MessageSquareQuote, Send, Star } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  cuerpoDeResena,
  fechaDeResena,
  haceCuanto,
  inicialDeAutor,
  largoMaximoDeResena,
  puntajeEnLetras,
  resumenDeCalificacion,
  textoDePuntaje
} from "@/lib/reviews";
import type { ResenaDePanel } from "@/lib/reviews";

/**
 * LAS OPINIONES, VISTAS DESDE EL PANEL
 *
 * QUE SE HACE ACA
 *
 * Dos cosas, y ninguna mas: **ocultar** una que no deberia estar publicada, y **responder** como la
 * casa. Es lo mismo que hace Play Store con las resenas: se publican al instante y se filtran
 * despues, con una respuesta del desarrollador al lado.
 *
 * POR QUE LA LISTA TRAE TAMBIEN LAS OCULTAS
 *
 * Es la trampa facil de esta pantalla: si el panel pidiera solo las visibles -como la pagina
 * publica-, la que se acaba de ocultar desapareceria de la pantalla y **no habria forma de
 * desocultarla**. La lista del panel las pide todas y marca cuales estan ocultas.
 *
 * POR QUE NO HAY CONFIRMACION ANTES DE OCULTAR
 *
 * Ocultar es reversible con el mismo boton, y la resena no se borra: se deja de mostrar. Pedir
 * confirmacion para algo que se deshace en un toque solo agrega un paso que se termina aceptando sin
 * leer. Lo que si hay es la marca visible de que sigue existiendo, esperando.
 *
 * POR QUE SE ESCRIBE DIRECTO CONTRA LA BASE
 *
 * Como el soporte: la politica de fila del administrador ya autoriza el update, asi que no hace
 * falta una ruta de API que repita la comprobacion. La pantalla escribe, la base decide.
 */

function resumenDePanel(resenas: ResenaDePanel[]) {
  const ocultas = resenas.filter((resena) => resena.hidden_at).length;
  const sinResponder = resenas.filter((resena) => !resena.reply).length;
  return { ocultas, sinResponder, resumen: resumenDeCalificacion(resenas) };
}

export function AdminReviews({ adminId, reviews: initial }: { adminId: string; reviews: ResenaDePanel[] }) {
  const [reviews, setReviews] = useState(initial);
  const [busyId, setBusyId] = useState("");
  const [respuesta, setRespuesta] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");

  const { ocultas, sinResponder, resumen } = useMemo(() => resumenDePanel(reviews), [reviews]);

  function reemplazar(next: ResenaDePanel) {
    setReviews((current) => current.map((item) => item.id === next.id ? next : item));
  }

  async function cambiarVisibilidad(resena: ResenaDePanel) {
    setNotice("");
    setBusyId(resena.id);
    const ocultar = !resena.hidden_at;
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("app_reviews")
        .update({
          hidden_at: ocultar ? new Date().toISOString() : null,
          hidden_by: ocultar ? adminId : null
        })
        .eq("id", resena.id)
        .select()
        .single();
      if (error) throw error;
      reemplazar(data as ResenaDePanel);
      setNotice(ocultar
        ? "La opinion dejo de mostrarse. Sigue guardada: se puede volver a mostrar."
        : "La opinion vuelve a estar publicada.");
    } catch (falla) {
      setNotice(falla instanceof Error ? falla.message : "No se pudo cambiar la visibilidad.");
    } finally {
      setBusyId("");
    }
  }

  async function responder(resena: ResenaDePanel) {
    const texto = cuerpoDeResena(respuesta[resena.id] ?? "");
    if (!texto) return;
    setNotice("");
    setBusyId(resena.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("app_reviews")
        .update({ reply: texto, replied_at: new Date().toISOString(), replied_by: adminId })
        .eq("id", resena.id)
        .select()
        .single();
      if (error) throw error;
      reemplazar(data as ResenaDePanel);
      setRespuesta((current) => ({ ...current, [resena.id]: "" }));
      setNotice("Respuesta publicada. Se ve abajo de la opinion en la pagina publica.");
    } catch (falla) {
      setNotice(falla instanceof Error ? falla.message : "No se pudo guardar la respuesta.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="admin-team-audit" id="opiniones">
      <header>
        <span>Opiniones de la app</span>
        <h2>Lo que dicen los que juegan</h2>
        <p>
          Se publican al instante, sin pasar por revision, y desde aca se ocultan o se responden.
          Ocultar no borra: la opinion sigue guardada y se puede volver a mostrar.
        </p>
      </header>

      <div className="admin-team-summary">
        <article>
          <Star size={18} />
          <strong>{puntajeEnLetras(resumen.promedio)}</strong>
          <span>Promedio</span>
        </article>
        <article>
          <MessageSquareQuote size={18} />
          <strong>{resumen.cantidad}</strong>
          <span>Publicadas</span>
        </article>
        <article className={ocultas ? "is-warning" : ""}>
          <EyeOff size={18} />
          <strong>{ocultas}</strong>
          <span>Ocultas</span>
        </article>
        <article className={sinResponder ? "is-warning" : ""}>
          <Send size={18} />
          <strong>{sinResponder}</strong>
          <span>Sin responder</span>
        </article>
      </div>

      {notice ? (
        <p className="admin-grant__pista" aria-live="polite">{notice}</p>
      ) : null}

      <div className="admin-review-list">
        {reviews.length ? reviews.map((resena) => {
          const oculta = Boolean(resena.hidden_at);
          return (
            <article className={oculta ? "is-hidden" : ""} key={resena.id}>
              <header>
                <span className="admin-review-avatar" aria-hidden="true">{inicialDeAutor(resena.author_name)}</span>
                <div>
                  <strong>{resena.author_name || "Jugador de Fulbito"}</strong>
                  <small>{haceCuanto(resena.created_at)} / {fechaDeResena(resena.created_at)}</small>
                </div>
                <span className="admin-review-stars" aria-label={textoDePuntaje(resena.rating)}>
                  {[1, 2, 3, 4, 5].map((estrella) => (
                    <Star key={estrella} size={14} fill={estrella <= resena.rating ? "currentColor" : "none"} aria-hidden="true" />
                  ))}
                </span>
                {oculta ? <b className="payment-status payment-status--manual">Oculta</b> : null}
              </header>

              {resena.body ? <p className="admin-review-text">{resena.body}</p> : <p className="admin-grant__pista">Solo el puntaje: no escribio nada.</p>}

              {resena.reply ? (
                <div className="admin-review-shown">
                  <MessageSquareQuote size={16} />
                  <div>
                    <strong>Respuesta de Fulbito</strong>
                    <p>{resena.reply}</p>
                  </div>
                </div>
              ) : null}

              <div className="admin-review-actions">
                <button
                  className="admin-review-toggle"
                  disabled={busyId === resena.id}
                  onClick={() => cambiarVisibilidad(resena)}
                  type="button"
                >
                  {busyId === resena.id ? <LoaderCircle className="button-spinner" size={16} /> : oculta ? <Eye size={16} /> : <EyeOff size={16} />}
                  {oculta ? "Volver a mostrar" : "Ocultar"}
                </button>

                <label className="admin-review-reply">
                  <input
                    onChange={(event) => setRespuesta((current) => ({ ...current, [resena.id]: event.target.value }))}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      void responder(resena);
                    }}
                    placeholder={resena.reply ? "Cambiar la respuesta" : "Responder como Fulbito"}
                    value={respuesta[resena.id] ?? ""}
                  />
                  <button
                    aria-label="Publicar la respuesta"
                    disabled={busyId === resena.id || !cuerpoDeResena(respuesta[resena.id] ?? "")}
                    onClick={() => void responder(resena)}
                    type="button"
                  >
                    {busyId === resena.id ? <LoaderCircle className="button-spinner" size={16} /> : <Send size={16} />}
                  </button>
                </label>
              </div>
            </article>
          );
        }) : (
          <article className="admin-empty">
            <CheckCircle2 size={24} />
            <strong>Todavia no hay opiniones.</strong>
            <span>Cuando alguien califique, aparece aca para moderar y responder. Hasta {largoMaximoDeResena} caracteres por respuesta.</span>
          </article>
        )}
      </div>
    </section>
  );
}
