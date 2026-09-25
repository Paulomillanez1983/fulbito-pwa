"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle } from "lucide-react";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/**
 * LOS INTERRUPTORES DE LOS AVISOS
 *
 * POR QUE EXISTE
 * Hasta hoy no habia donde elegir NADA. La base ya guardaba las preferencias y el repartidor
 * ya las respetaba, pero la persona no tenia como tocarlas: o recibis todo, o silencias la
 * app entera desde el telefono. Eso ultimo es lo que hay que evitar, porque apagar todo es
 * irreversible en la practica: nadie vuelve a prenderlo.
 *
 * COMO ESTA PENSADO
 * Una fila por tema, tres interruptores por fila (en la app, en el telefono, por correo). Se
 * ve de un vistazo que se puede apagar una parte sin perder el resto.
 *
 * Y LOS VALORES POR DEFECTO NO SE TOCAN
 * Si la persona nunca eligio nada, lo transaccional viene prendido y las novedades apagadas
 * (asi lo trata el repartidor). Por eso aca no se escriben valores "por defecto" al abrir: se
 * escribe solo lo que la persona toca.
 */

type Categoria = "account" | "support" | "contact" | "social" | "promo";
type Canal = "in_app" | "push" | "email";

type Fila = Record<Canal, boolean>;

const CANALES: Array<{ id: Canal; etiqueta: string; ayuda: string }> = [
  { id: "in_app", etiqueta: "En la app", ayuda: "En la campanita" },
  { id: "push", etiqueta: "En el telefono", ayuda: "Suena aunque este cerrada" },
  { id: "email", etiqueta: "Por correo", ayuda: "Al mail de tu cuenta" }
];

const TEMAS: Array<{ id: Categoria; etiqueta: string; ayuda: string }> = [
  { id: "account", etiqueta: "Mi cuenta", ayuda: "Habilitacion, pagos, resultados de tus partidos" },
  { id: "support", etiqueta: "Soporte", ayuda: "Tus reclamos y sus respuestas" },
  { id: "social", etiqueta: "Invitaciones", ayuda: "Cuando alguien te suma a un equipo o confirma un amistoso" },
  { id: "contact", etiqueta: "Contacto", ayuda: "Mensajes del formulario de la web" },
  { id: "promo", etiqueta: "Novedades", ayuda: "Torneos, canchas nuevas y promociones" }
];

/**
 * Lo que rige cuando la persona nunca eligio nada. Es ESPEJO de lo que hace el repartidor
 * (`app_private.notification_allowed`): lo transaccional prendido, las novedades apagadas.
 * Si estos dos se separan, la pantalla miente.
 */
const POR_DEFECTO: Record<Categoria, Fila> = {
  account: { in_app: true, push: true, email: true },
  support: { in_app: true, push: true, email: true },
  social: { in_app: true, push: true, email: true },
  contact: { in_app: true, push: true, email: true },
  promo: { in_app: false, push: false, email: false }
};

export function NotificationPreferences() {
  const [valores, setValores] = useState<Record<Categoria, Fila>>(POR_DEFECTO);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase
          .from("notification_preferences")
          .select("category,in_app,push,email");
        if (!vivo) return;
        // Solo se pisa lo que la persona YA eligio; el resto sigue con el valor por defecto.
        const siguiente = { ...POR_DEFECTO };
        for (const fila of (data || []) as Array<{ category: Categoria } & Fila>) {
          if (siguiente[fila.category]) {
            siguiente[fila.category] = { in_app: fila.in_app, push: fila.push, email: fila.email };
          }
        }
        setValores(siguiente);
      } catch {
        /* sin conexion: se muestran los valores por defecto */
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
  }, []);

  async function cambiar(categoria: Categoria, canal: Canal) {
    const antes = valores[categoria][canal];
    const siguiente = { ...valores, [categoria]: { ...valores[categoria], [canal]: !antes } };
    setValores(siguiente);
    setGuardando(`${categoria}-${canal}`);
    setAviso("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("sin sesion");
      const { error } = await supabase
        .from("notification_preferences")
        .upsert({
          user_id: user.id,
          category: categoria,
          ...siguiente[categoria],
          updated_at: new Date().toISOString()
        }, { onConflict: "user_id,category" });
      if (error) throw error;
      setAviso("Guardado.");
    } catch {
      // Si no se pudo guardar, se vuelve atras: mostrar apagado algo que sigue prendido es
      // peor que no haber tocado nada.
      setValores((actual) => ({ ...actual, [categoria]: { ...actual[categoria], [canal]: antes } }));
      setAviso("No se pudo guardar. Proba de nuevo.");
    } finally {
      setGuardando("");
    }
  }

  const sinLeer = useMemo(() => (cargando ? "Cargando..." : aviso), [cargando, aviso]);

  return (
    <section className="avisos-ajustes">
      <p className="avisos-ajustes__entrada">
        Elegí por dónde te llega cada cosa. Apagar un tema no apaga los demas.
      </p>

      {TEMAS.map((tema) => (
        <article className="avisos-ajustes__fila" key={tema.id}>
          <div>
            <strong>{tema.etiqueta}</strong>
            <p>{tema.ayuda}</p>
          </div>
          <div className="avisos-ajustes__interruptores">
            {CANALES.map((canal) => {
              const prendido = valores[tema.id][canal.id];
              const ocupado = guardando === `${tema.id}-${canal.id}`;
              return (
                <button
                  aria-pressed={prendido}
                  className={`avisos-ajustes__interruptor ${prendido ? "is-on" : ""}`}
                  disabled={ocupado}
                  key={canal.id}
                  onClick={() => void cambiar(tema.id, canal.id)}
                  title={canal.ayuda}
                  type="button"
                >
                  {ocupado ? <LoaderCircle className="button-spinner" size={12} /> : null}
                  {canal.etiqueta}
                </button>
              );
            })}
          </div>
        </article>
      ))}

      {sinLeer ? <p className="avisos-ajustes__aviso">{sinLeer}</p> : null}
    </section>
  );
}
