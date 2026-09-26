"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, LoaderCircle, Star } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cuerpoDeResena, esPuntajeValido, largoMaximoDeResena, puntajesValidos, textoDePuntaje } from "@/lib/reviews";

/**
 * DEJAR LA PROPIA OPINION
 *
 * POR QUE VIVE EN LA PAGINA PUBLICA Y NO EN LA APP
 *
 * Porque la pagina publica es donde la persona esta leyendo las opiniones de otros, que es
 * exactamente el momento en que se le ocurre dejar la suya. Mandarla a la app a buscarlo es
 * perderla en el camino.
 *
 * POR QUE SE EDITA EN VEZ DE ESCRIBIR OTRA
 *
 * La base permite **una sola** opinion por persona (indice unico en `author_id`), a proposito: con
 * el promedio publicado, dejar escribir varias pone el puntaje a un toque de quien quiera inflarlo
 * o hundirlo. Entonces la pantalla se da cuenta de que ya hay una y ofrece cambiarla, en vez de
 * ofrecer un boton que la base va a rechazar.
 *
 * LAS ESTRELLAS SON BOTONES DE VERDAD
 *
 * No un dibujo: cada una es un boton con su nombre accesible ("4 de 5 estrellas") y el estado
 * marcado. Con el teclado se elige igual que con el dedo, y quien usa un lector de pantalla no
 * tiene que adivinar que hay cinco opciones.
 *
 * EL PUNTAJE SIN TEXTO ES VALIDO
 *
 * Como en Play Store. Exigir palabras reduce la cantidad de puntajes, y lo que se quiere medir es
 * el puntaje; el texto es un extra para quien quiera contar algo.
 */

type Sesion = { id: string } | null;

export function ReviewForm() {
  const [sesion, setSesion] = useState<Sesion>(null);
  const [cargando, setCargando] = useState(true);
  const [puntaje, setPuntaje] = useState(0);
  const [texto, setTexto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);
  const [yaOpino, setYaOpino] = useState(false);
  // Se guarda aparte de `yaOpino` porque ese cambia al publicar: sin esto, la primera opinion
  // diria "actualizamos tu opinion", que es una frase que describe algo que no paso.
  const [fueEdicion, setFueEdicion] = useState(false);

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        const usuario = data.session?.user;
        if (!vigente) return;
        if (!usuario) {
          setSesion(null);
          return;
        }
        setSesion({ id: usuario.id });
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
        // Sin sesion o sin red: se muestra el pedido de entrar, que es lo peor que puede pasar.
      } finally {
        if (vigente) setCargando(false);
      }
    })();
    return () => {
      vigente = false;
    };
  }, []);

  async function guardar() {
    if (!sesion || !esPuntajeValido(puntaje)) return;
    setError("");
    setGuardando(true);
    setFueEdicion(yaOpino);
    try {
      const supabase = createSupabaseBrowserClient();
      const cuerpo = cuerpoDeResena(texto);
      const { error: escritura } = await supabase
        .from("app_reviews")
        .upsert(
          { author_id: sesion.id, rating: puntaje, body: cuerpo || null },
          { onConflict: "author_id" }
        );
      if (escritura) throw new Error(escritura.message);
      setYaOpino(true);
      setListo(true);
    } catch (falla) {
      setError(falla instanceof Error ? falla.message : "No se pudo guardar tu opinion.");
    } finally {
      setGuardando(false);
    }
  }

  if (cargando) {
    return (
      <section className="opiniones__form" aria-busy="true">
        <p className="opiniones__pista">Cargando...</p>
      </section>
    );
  }

  if (!sesion) {
    return (
      <section className="opiniones__form">
        <strong>¿Ya usas Fulbito?</strong>
        <p className="opiniones__pista">
          Entrá con tu cuenta y dejanos tu puntaje. Una opinion por persona: si ya dejaste la tuya,
          la podes cambiar cuando quieras.
        </p>
        <a className="opiniones__entrar" href="/app">
          Entrar para opinar
        </a>
      </section>
    );
  }

  if (listo) {
    return (
      <section className="opiniones__form" aria-live="polite">
        <CheckCircle2 size={20} />
        <strong>{fueEdicion ? "Actualizamos tu opinion." : "Gracias por opinar."}</strong>
        <p className="opiniones__pista">
          Ya se ve en la lista de abajo. Se publica al instante y no la podes dejar dos veces:
          volvé cuando quieras cambiarla.
        </p>
      </section>
    );
  }

  return (
    <section className="opiniones__form">
      <strong>{yaOpino ? "Cambiar tu opinion" : "Dejá tu opinion"}</strong>
      <div className="opiniones__estrellas opiniones__estrellas--elegir" role="group" aria-label="Tu puntaje de 1 a 5 estrellas">
        {puntajesValidos.map((valor) => (
          <button
            aria-label={textoDePuntaje(valor)}
            aria-pressed={puntaje === valor}
            className={valor <= puntaje ? "is-active" : ""}
            key={valor}
            onClick={() => setPuntaje(valor)}
            type="button"
          >
            <Star size={26} fill={valor <= puntaje ? "currentColor" : "none"} aria-hidden="true" />
          </button>
        ))}
      </div>
      <label className="opiniones__campo">
        <span>Contá cómo te fue (opcional)</span>
        <textarea
          maxLength={largoMaximoDeResena}
          onChange={(event) => setTexto(event.target.value)}
          placeholder="Qué usás, qué te sirvio y qué le falta."
          rows={4}
          value={texto}
        />
      </label>
      <div className="opiniones__acciones">
        <button
          className="opiniones__publicar"
          disabled={!esPuntajeValido(puntaje) || guardando}
          onClick={guardar}
          type="button"
        >
          {guardando ? <LoaderCircle className="button-spinner" size={16} /> : <Star size={16} />}
          {yaOpino ? "Guardar cambios" : "Publicar opinion"}
        </button>
        <small>{cuerpoDeResena(texto).length} / {largoMaximoDeResena}</small>
      </div>
      {error ? (
        <p className="opiniones__error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
