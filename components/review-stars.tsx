"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, LoaderCircle, Send, Share2, Star } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  cuerpoDeResena,
  enlaceDeWhatsApp,
  esPuntajeValido,
  largoMaximoDeResena,
  puntajesValidos,
  textoDePuntaje,
  textoParaCompartir
} from "@/lib/reviews";
import type { ResumenDeCalificacion } from "@/lib/reviews";

/**
 * CALIFICAR, DE UN TOQUE Y SIN FORMULARIO
 *
 * POR QUE NO HAY FORMULARIO
 *
 * Un formulario es una pared entre la intencion y el hecho: cada campo que aparece antes del primer
 * toque es gente que se pierde. Aca el gesto completo es **tocar una estrella**: se publica en ese
 * momento, sin boton de enviar, sin confirmacion y sin pedir nada mas. Lo unico que la persona tiene
 * que decidir es cuantas estrellas.
 *
 * La frase viene **despues**, y solo si la persona quiere: es un renglon de chat, sin etiqueta, sin
 * contador de caracteres y sin boton grande. Se manda con Enter o con la flecha. Primero el
 * micro-compromiso -la estrella, que cuesta un toque-, despues la explicacion, que cuesta escribir.
 * Al reves se pide trabajo antes de haber conseguido nada.
 *
 * POR QUE SE PINTA ANTES DE QUE LA BASE CONTESTE
 *
 * Tocar y que la estrella quede pintada en el mismo instante es la mitad de la sensacion. La
 * escritura va en paralelo y, si falla, la estrella vuelve a donde estaba y se dice por que. Lo que
 * no se hace nunca es dejar el toque sin respuesta mientras viaja a un servidor.
 *
 * POR QUE UNA SOLA POR PERSONA
 *
 * La base solo acepta una (indice unico en `author_id`), a proposito: con el promedio publicado,
 * dejar escribir varias pone el puntaje a un toque de quien quiera inflarlo o hundirlo. Entonces la
 * pantalla se da cuenta de que ya hay una, la muestra pintada y deja **cambiarla** -tocando otra
 * estrella- en vez de ofrecer algo que la base va a rechazar.
 */

export function ReviewStars({ resumen }: { resumen: ResumenDeCalificacion }) {
  const router = useRouter();
  const [cargando, setCargando] = useState(true);
  const [sesion, setSesion] = useState(false);
  const [puntaje, setPuntaje] = useState(0);
  const [texto, setTexto] = useState("");
  const [yaOpino, setYaOpino] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [guardandoFrase, setGuardandoFrase] = useState(false);
  const [error, setError] = useState("");
  const [gracias, setGracias] = useState(false);

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        const usuario = data.session?.user;
        if (!vigente) return;
        if (!usuario) return;
        setSesion(true);
        // La propia, aunque este oculta: si el equipo la oculto, la persona tiene que poder verla
        // para entender por que no aparece en la lista.
        const { data: propia } = await supabase
          .from("app_reviews")
          .select("rating,body")
          .eq("author_id", usuario.id)
          .maybeSingle();
        if (!vigente || !propia) return;
        setYaOpino(true);
        setPuntaje(Number(propia.rating) || 0);
        setTexto(String(propia.body ?? ""));
      } catch {
        // Sin sesion o sin red se muestra la invitacion a entrar, que es lo peor que puede pasar.
      } finally {
        if (vigente) setCargando(false);
      }
    })();
    return () => {
      vigente = false;
    };
  }, []);

  async function escribir(columnas: { rating?: number; body?: string | null }) {
    const supabase = createSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    const usuario = data.session?.user;
    if (!usuario) throw new Error("Se corto la sesion. Volve a entrar.");
    const { error: escritura } = await supabase
      .from("app_reviews")
      .upsert({ author_id: usuario.id, ...columnas }, { onConflict: "author_id" });
    if (escritura) throw new Error(escritura.message);
  }

  async function calificar(valor: number) {
    if (enviando || !esPuntajeValido(valor)) return;
    const anterior = puntaje;
    setPuntaje(valor);
    setEnviando(true);
    setError("");
    try {
      await escribir({ rating: valor });
      setYaOpino(true);
      setGracias(true);
      // La lista de abajo se vuelve a pedir al servidor: la opinion recien publicada tiene que
      // aparecer sin que nadie recargue.
      router.refresh();
    } catch (falla) {
      setPuntaje(anterior);
      setError(falla instanceof Error ? falla.message : "No se pudo guardar tu puntaje.");
    } finally {
      setEnviando(false);
    }
  }

  async function mandarFrase() {
    const cuerpo = cuerpoDeResena(texto);
    if (!esPuntajeValido(puntaje) || !cuerpo || guardandoFrase) return;
    setGuardandoFrase(true);
    setError("");
    try {
      await escribir({ body: cuerpo });
      setYaOpino(true);
      router.refresh();
    } catch (falla) {
      setError(falla instanceof Error ? falla.message : "No se pudo guardar tu frase.");
    } finally {
      setGuardandoFrase(false);
    }
  }

  if (cargando) {
    return (
      <section className="opiniones__calificar" aria-busy="true">
        <p className="opiniones__pista">Cargando...</p>
      </section>
    );
  }

  if (!sesion) {
    return (
      <section className="opiniones__calificar">
        <strong>¿Ya usas Fulbito? Calificalo</strong>
        <p className="opiniones__pista">
          Entra con tu cuenta y toca las estrellas. Es un toque: no hay nada que llenar, y podes
          cambiarlo despues las veces que quieras.
        </p>
        <a className="opiniones__entrar" href="/app">
          Entrar y calificar
        </a>
      </section>
    );
  }

  return (
    <section className="opiniones__calificar">
      {gracias ? (
        <div className="opiniones__gracias" aria-live="polite">
          <CheckCircle2 size={20} />
          <div>
            <strong>Gracias, ya quedo publicada.</strong>
            <p className="opiniones__pista">
              Pusiste {textoDePuntaje(puntaje)}. Podes cambiarla tocando otra estrella.
            </p>
          </div>
        </div>
      ) : (
        <>
          <strong>{yaOpino ? "Tu puntaje" : "¿Como te fue con Fulbito?"}</strong>
          <p className="opiniones__pista">
            {yaOpino
              ? "Toca otra estrella para cambiarlo. Se actualiza al instante."
              : "Toca una estrella y listo: se publica en el momento, sin llenar nada."}
          </p>
        </>
      )}

      <div className="opiniones__tocar" role="group" aria-label="Tu puntaje de 1 a 5 estrellas">
        {puntajesValidos.map((valor) => (
          <button
            aria-label={textoDePuntaje(valor)}
            aria-pressed={puntaje === valor}
            className={valor <= puntaje ? "is-active" : ""}
            disabled={enviando}
            key={valor}
            onClick={() => calificar(valor)}
            type="button"
          >
            {enviando && puntaje === valor ? (
              <LoaderCircle className="button-spinner" size={30} />
            ) : (
              <Star size={34} fill={valor <= puntaje ? "currentColor" : "none"} aria-hidden="true" />
            )}
          </button>
        ))}
      </div>

      {/* La frase solo aparece cuando ya hay un puntaje: sin puntaje, el renglon seria un formulario
          pidiendo trabajo antes de haber conseguido el compromiso. */}
      {puntaje ? (
        <label className="opiniones__frase">
          <input
            onChange={(event) => setTexto(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void mandarFrase();
            }}
            placeholder={yaOpino && texto ? "Cambia tu frase" : "Conta por que (si queres)"}
            value={texto}
          />
          <button
            aria-label="Guardar la frase"
            disabled={guardandoFrase || !cuerpoDeResena(texto)}
            onClick={() => void mandarFrase()}
            type="button"
          >
            {guardandoFrase ? <LoaderCircle className="button-spinner" size={17} /> : <Send size={17} />}
          </button>
        </label>
      ) : null}

      {puntaje && !texto && yaOpino ? (
        <p className="opiniones__pista">Tu opinion publicada todavia no tiene frase.</p>
      ) : null}

      {/* Compartir en el momento de mayor satisfaccion: justo despues de calificar, cuando la
          persona tiene algo propio que decir. Y lo que sale dice SU puntaje -"le puse 5 de 5"-, no
          una frase de la app: el respaldo de alguien que firma es lo mas persuasivo que puede
          llegar a un chat. */}
      {gracias ? (
        <a
          className="opiniones__compartir"
          href={enlaceDeWhatsApp(textoParaCompartir(resumen, puntaje))}
          rel="noopener noreferrer"
          target="_blank"
        >
          <Share2 size={16} />
          Contaselo a alguien
        </a>
      ) : null}

      <small className="opiniones__pista">
        Hasta {largoMaximoDeResena} caracteres. Una opinion por persona; se publica al instante.
      </small>

      {error ? (
        <p className="opiniones__error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
