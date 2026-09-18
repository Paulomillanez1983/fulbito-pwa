"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  CheckCircle2,
  GraduationCap,
  LoaderCircle,
  MapPin,
  MessageCircle,
  RefreshCw,
  Trash2
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { getSupabaseEnv } from "@/lib/supabase/config";
import type { ArenaProfessor, ArenaVenue, SessionUser } from "@/lib/types";

const specialties = [
  "Iniciacion deportiva",
  "Futbol infantil",
  "Tecnica individual",
  "Entrenamiento de arqueros",
  "Preparacion fisica",
  "Futsal",
  "Delanteros",
  "Defensores"
];

type LoadStatus = "idle" | "loading" | "ready" | "unconfigured" | "unavailable";

function whatsappUrl(professor: ArenaProfessor) {
  const digits = (professor.phone ?? "").replace(/\D/g, "");
  if (!digits) return "";
  const text = `Hola ${professor.display_name}, vi tu perfil de ${professor.specialty} en Fulbito Arena y queria consultar por las clases.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function ProfesPanel({
  currentUser,
  onLogin,
  venues
}: {
  currentUser: SessionUser | null;
  onLogin: () => void;
  venues: ArenaVenue[];
}) {
  const [status, setStatus] = useState<LoadStatus>("idle");
  const [professors, setProfessors] = useState<ArenaProfessor[]>([]);
  const [loadError, setLoadError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const configured = getSupabaseEnv().configured;

  const load = useCallback(async () => {
    if (!configured) {
      setStatus("unconfigured");
      return;
    }
    setStatus("loading");
    setLoadError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("professors")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      setProfessors((data ?? []) as ArenaProfessor[]);
      setStatus("ready");
    } catch (error) {
      // La tabla puede no existir todavía si la migración no se aplicó.
      setLoadError(
        error instanceof Error
          ? error.message
          : "No se pudo cargar el directorio de profes."
      );
      setStatus("unavailable");
    }
  }, [configured]);

  useEffect(() => {
    void load();
  }, [load]);

  const venuesById = useMemo(() => new Map(venues.map((venue) => [venue.id, venue])), [venues]);
  const myProfile = useMemo(
    () => (currentUser ? professors.find((item) => item.owner_id === currentUser.id) ?? null : null),
    [currentUser, professors]
  );

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentUser) {
      onLogin();
      return;
    }
    const form = new FormData(event.currentTarget);
    const displayName = String(form.get("display_name") || "").trim();
    const headline = String(form.get("headline") || "").trim();
    const specialty = String(form.get("specialty") || "").trim();

    if (!displayName || !headline || !specialty) {
      setFormMessage("Completá tu nombre, tu propuesta y la especialidad.");
      return;
    }

    setSaving(true);
    setFormMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("professors")
        .upsert(
          {
            owner_id: currentUser.id,
            display_name: displayName,
            headline,
            specialty,
            venue_id: String(form.get("venue_id") || "") || null,
            neighborhood: String(form.get("neighborhood") || "").trim() || null,
            availability: String(form.get("availability") || "").trim() || null,
            price_note: String(form.get("price_note") || "").trim() || null,
            phone: String(form.get("phone") || "").trim() || null,
            photo_url: myProfile?.photo_url ?? null,
            status: "published"
          },
          { onConflict: "owner_id" }
        )
        .select()
        .single();
      if (error) throw error;

      const saved = data as ArenaProfessor;
      setProfessors((current) => [saved, ...current.filter((item) => item.owner_id !== saved.owner_id)]);
      setFormMessage("Listo: tu perfil ya está publicado y visible para todos.");
      setShowForm(false);
      setStatus("ready");
    } catch (error) {
      setFormMessage(
        error instanceof Error ? error.message : "No se pudo publicar tu perfil."
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeProfile(professor: ArenaProfessor) {
    const confirmed = window.confirm(
      `¿Querés dar de baja el perfil de ${professor.display_name}? Deja de aparecer en el directorio.`
    );
    if (!confirmed) return;
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("professors").delete().eq("id", professor.id);
      if (error) throw error;
      setProfessors((current) => current.filter((item) => item.id !== professor.id));
      setFormMessage("Perfil dado de baja.");
    } catch (error) {
      setFormMessage(error instanceof Error ? error.message : "No se pudo dar de baja el perfil.");
    }
  }

  const counts = useMemo(() => {
    const neighborhoods = new Set(
      professors.map((item) => item.neighborhood).filter(Boolean) as string[]
    );
    return { total: professors.length, neighborhoods: neighborhoods.size };
  }, [professors]);

  return (
    <>
      <div className="screen-header">
        <span>Clases y entrenamientos</span>
        <h1>Profes</h1>
        <p>
          Profes y entrenadores que dan clases en las canchas de Fulbito. Mira quién enseña,
          dónde y en qué horarios, y escribiles directo por WhatsApp. Si das clases, publicá tu perfil.
        </p>
      </div>

      <section className="profes-console">
        <div className="profes-console__copy">
          <span>Directorio barrial</span>
          <strong>Encontrá profe sin salir de Fulbito.</strong>
          <p>
            {status === "loading"
              ? "Buscando profes..."
              : `${counts.total} perfil${counts.total === 1 ? "" : "es"} publicado${counts.total === 1 ? "" : "s"} en ${counts.neighborhoods} barrio${counts.neighborhoods === 1 ? "" : "s"}.`}
          </p>
        </div>
        <button
          disabled={status === "loading"}
          onClick={() => void load()}
          type="button"
        >
          <RefreshCw size={16} />
          Actualizar
        </button>
        <div className="profes-console__stats">
          <article>
            <b>{counts.total}</b>
            <small>Profes</small>
          </article>
          <article>
            <b>{counts.neighborhoods}</b>
            <small>Barrios</small>
          </article>
          <article>
            <b>WhatsApp</b>
            <small>Consulta directa</small>
          </article>
        </div>
      </section>

      <section className="profes-directory">
        <header>
          <div>
            <span>Profes publicados</span>
            <small>Publicar el perfil es gratis.</small>
          </div>
          <strong>{status === "loading" ? "Buscando" : `${counts.total} activos`}</strong>
        </header>

        {status === "loading" ? (
          <p className="profes-state" aria-busy="true">
            <LoaderCircle className="profes-state__spin" size={18} />
            Cargando el directorio de profes…
          </p>
        ) : null}

        {status === "unconfigured" ? (
          <p className="profes-state">
            La app está en modo demo: Supabase no está configurado en este entorno, así que el
            directorio no puede leerse ni publicarse.
          </p>
        ) : null}

        {status === "unavailable" ? (
          <div className="profes-state profes-state--warn">
            <strong>Todavía no está disponible el directorio.</strong>
            <span>
              Falta aplicar la migración de base de datos que crea la tabla de profes.
              {loadError ? ` Detalle: ${loadError}` : ""}
            </span>
            <button onClick={() => void load()} type="button">
              <RefreshCw size={15} />
              Reintentar
            </button>
          </div>
        ) : null}

        {status === "ready" && !professors.length ? (
          <div className="profes-state">
            <GraduationCap size={22} />
            <strong>No hay profes publicados todavía</strong>
            <span>
              Se muestran solo perfiles reales cargados por usuarios. Publicá el tuyo para
              aparecer en el directorio.
            </span>
          </div>
        ) : null}

        {status === "ready" && professors.length ? (
          <div className="profes-grid">
            {professors.map((professor) => {
              const venueName =
                professor.venueName ??
                (professor.venue_id ? venuesById.get(professor.venue_id)?.name ?? null : null);
              const chat = whatsappUrl(professor);
              const isMine = Boolean(currentUser && professor.owner_id === currentUser.id);
              return (
                <article className="profe-card" key={professor.id}>
                  <header>
                    <span className="profe-card__avatar" aria-hidden="true">
                      {professor.display_name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <strong>{professor.display_name}</strong>
                      <small>{professor.specialty}</small>
                    </div>
                    {isMine ? <span className="profe-card__mine">Tu perfil</span> : null}
                  </header>

                  <p className="profe-card__headline">{professor.headline}</p>

                  <ul className="profe-card__meta">
                    {venueName ? (
                      <li>
                        <MapPin size={13} />
                        {venueName}
                      </li>
                    ) : null}
                    {professor.neighborhood ? (
                      <li>
                        <MapPin size={13} />
                        {professor.neighborhood}
                      </li>
                    ) : null}
                    {professor.availability ? <li>{professor.availability}</li> : null}
                    {professor.price_note ? <li>{professor.price_note}</li> : null}
                  </ul>

                  <div className="profe-card__actions">
                    {chat ? (
                      <a href={chat} rel="noreferrer" target="_blank">
                        <MessageCircle size={16} />
                        Consultar por WhatsApp
                      </a>
                    ) : (
                      <span className="profe-card__nochat">Sin WhatsApp cargado</span>
                    )}
                    {isMine ? (
                      <button onClick={() => void removeProfile(professor)} type="button">
                        <Trash2 size={15} />
                        Dar de baja
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}
      </section>

      <section className="profes-publish" id="profes-publish">
        {!currentUser ? (
          <div className="profes-publish__login">
            <GraduationCap size={20} />
            <div>
              <strong>¿Das clases?</strong>
              <span>
                Entrá con Google y publicá tu perfil para que te encuentren los equipos del barrio.
              </span>
            </div>
            <button onClick={onLogin} type="button">
              Publicar mi perfil
            </button>
          </div>
        ) : (
          <>
            <button
              aria-expanded={showForm}
              onClick={() => setShowForm((current) => !current)}
              type="button"
            >
              <span>
                <GraduationCap size={18} />
                {myProfile ? "Editar mi perfil de profe" : "Publicar mi perfil de profe"}
              </span>
              <small>{showForm ? "Cerrar" : "Abrir"}</small>
            </button>

            {showForm ? (
              <form className="profes-form" onSubmit={publish}>
                <label>
                  <span>Nombre y apellido</span>
                  <input
                    defaultValue={myProfile?.display_name ?? currentUser.name ?? ""}
                    name="display_name"
                    placeholder="Como querés que te llamen"
                    required
                    type="text"
                  />
                </label>

                <label>
                  <span>Qué ofrecés</span>
                  <input
                    defaultValue={myProfile?.headline ?? ""}
                    name="headline"
                    placeholder="Ej: Clases de tecnica para chicos de 8 a 12"
                    required
                    type="text"
                  />
                </label>

                <label>
                  <span>Especialidad</span>
                  <select defaultValue={myProfile?.specialty ?? specialties[0]} name="specialty" required>
                    {specialties.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Cancha donde dictás</span>
                  <select defaultValue={myProfile?.venue_id ?? ""} name="venue_id">
                    <option value="">Sin cancha fija</option>
                    {venues.map((venue) => (
                      <option key={venue.id} value={venue.id}>
                        {venue.name} — {venue.neighborhood}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Barrio</span>
                  <input
                    defaultValue={myProfile?.neighborhood ?? ""}
                    name="neighborhood"
                    placeholder="Ej: Villa del Parque"
                    type="text"
                  />
                </label>

                <label>
                  <span>Días y horarios</span>
                  <input
                    defaultValue={myProfile?.availability ?? ""}
                    name="availability"
                    placeholder="Ej: Martes y jueves de 18 a 21"
                    type="text"
                  />
                </label>

                <label>
                  <span>Precio o modalidad</span>
                  <input
                    defaultValue={myProfile?.price_note ?? ""}
                    name="price_note"
                    placeholder="Ej: $8000 la clase, o mensual"
                    type="text"
                  />
                </label>

                <label>
                  <span>WhatsApp de contacto</span>
                  <input
                    defaultValue={myProfile?.phone ?? ""}
                    inputMode="tel"
                    name="phone"
                    placeholder="+54 9 11 5555 5555"
                    type="tel"
                  />
                </label>

                <div className="profes-form__actions">
                  <button aria-busy={saving} disabled={saving} type="submit">
                    {saving ? <LoaderCircle className="profes-state__spin" size={16} /> : <CheckCircle2 size={16} />}
                    {saving ? "Publicando…" : myProfile ? "Guardar cambios" : "Publicar perfil"}
                  </button>
                  {formMessage ? <p className="profes-form__message">{formMessage}</p> : null}
                </div>
              </form>
            ) : formMessage ? (
              <p className="profes-form__message">{formMessage}</p>
            ) : null}

            {myProfile && !showForm ? (
              <p className="profes-publish__hint">
                Tu perfil está publicado como <strong>{myProfile.display_name}</strong>. Usá
                &quot;Editar mi perfil de profe&quot; para cambiar días, precio o cancha.
              </p>
            ) : null}
          </>
        )}
      </section>
    </>
  );
}
