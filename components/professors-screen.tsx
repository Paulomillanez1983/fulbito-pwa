"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import dynamic from "next/dynamic";
import { ArrowLeft, ArrowRight, Camera, Check, Eye, GraduationCap, LocateFixed, MapPin, MessageCircle, Search, Sparkles } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { composeInternationalPhone, getPhoneCountry, southAmericanPhoneCountries } from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso } from "@/lib/venue-options";
import { FlagCountrySelect, slugify } from "@/components/payment-plan-form-utils";
import { LocationPicker } from "@/components/location-picker";
import type { PickerCoordinates } from "@/components/location-picker";
import { ProfessorProfilePanel } from "@/components/professor-profile-panel";
import { uploadProfessorPhoto } from "@/components/professor-actions";
import {
  disciplineLabel,
  disciplineOptions,
  distanceLabel,
  professorInitials,
  professorPhotoUrl,
  professorsByDistance,
  professorStatusLabels,
  professorWhatsAppLink
} from "@/lib/professors";
import type { OwnProfessor, ProfessorsOrigin, PublicProfessor } from "@/lib/professors";

/**
 * El mapa se carga aparte y solo cuando esta pantalla se abre: `maplibre-gl` es pesado y no
 * tiene por que viajar en la carga inicial de la app (mismo criterio que el mapa de sedes).
 */
const ProfessorsMap = dynamic(() => import("@/components/professors-map").then((mod) => mod.ProfessorsMap), {
  loading: () => <p className="professors-directory__state">Cargando el mapa...</p>,
  ssr: false
});

/**
 * La foto como fondo difuminado del recuadro.
 *
 * Es la misma pieza que usa la tienda y resuelve el mismo problema: la foto entra ENTERA (sin
 * recortar) y el espacio que sobra lo llena una copia agrandada de la misma foto, asi el
 * recuadro no queda con franjas vacias que parecen un error de carga.
 */
function photoLayer(src: string) {
  return { "--photo": `url("${src}")` } as CSSProperties;
}

function ProfessorCard({ distance, professor }: { distance?: string | null; professor: PublicProfessor }) {
  const disciplines = (professor.disciplines ?? []).filter(Boolean);
  const link = professorWhatsAppLink(professor.phone, professor.name);
  const photo = professorPhotoUrl(professor);
  return (
    <article className={`professor-card${photo ? " has-photo" : ""}`}>
      <span className={`professor-card__avatar${photo ? "" : " is-initials"}`} style={photo ? photoLayer(photo) : undefined}>
        {photo ? <img alt="" loading="lazy" src={photo} /> : professorInitials(professor.name)}
      </span>
      <header>
        <div>
          <strong>{professor.name}</strong>
          <small>
            <MapPin size={13} />{professor.neighborhood}
            {/* La distancia solo aparece si el que mira dio su ubicacion: sin eso no hay numero
                que mostrar, y un "a 0 km" o un dato inventado es peor que no decir nada. */}
            {distance ? ` · ${distance}` : ""}
          </small>
        </div>
      </header>
      {disciplines.length ? (
        <div className="professor-card__disciplines">
          {disciplines.map((discipline) => <span key={discipline}>{disciplineLabel(discipline)}</span>)}
        </div>
      ) : null}
      {professor.bio ? <p className="professor-card__bio">{professor.bio}</p> : null}
      <footer>
        {link ? (
          <a className="professor-card__contact" href={link} rel="noopener noreferrer" target="_blank">
            <MessageCircle size={15} />Escribir por WhatsApp
          </a>
        ) : <span className="professor-card__no-contact">Contacto por confirmar</span>}
        {professor.instagram_url ? (
          <a href={professor.instagram_url} rel="noopener noreferrer" target="_blank">Instagram</a>
        ) : null}
      </footer>
    </article>
  );
}

function ProfessorsRegisterPanel({ children, open, onToggle }: { children: ReactNode; open: boolean; onToggle: () => void }) {
  return (
    <section className={`professor-start-card ${open ? "is-open" : ""}`}>
      {open ? (
        <>
          {children}
          <button className="professor-start-card__close" onClick={onToggle} type="button">Cerrar</button>
        </>
      ) : (
        <>
          <span className="professor-start-card__icon"><GraduationCap size={24} /></span>
          <strong>Anotate como profesor</strong>
          <p>Publicá tu perfil gratis, aparecé en el directorio y, con Professor PRO, creá torneos sin pagar.</p>
          <ol className="professor-start-card__steps">
            <li><b>1</b><div><strong>Quien sos</strong><small>Nombre, barrio y WhatsApp</small></div></li>
            <li><b>2</b><div><strong>Que ensenas</strong><small>Disciplinas y presentacion</small></div></li>
            <li><b>3</b><div><strong>Listo</strong><small>Fulbito revisa y publica</small></div></li>
          </ol>
          <button className="professor-start-card__cta" onClick={onToggle} type="button">
            Empezar<ArrowRight size={16} />
          </button>
        </>
      )}
    </section>
  );
}

const professorFlowSteps = [
  { title: "Quien sos" },
  { title: "Que ensenas" },
  { title: "Publicar" }
];

function ProfessorRegisterForm({ neighborhoods = [], onRegistered, userId }: { neighborhoods?: string[]; onRegistered: () => void; userId: string }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [disciplines, setDisciplines] = useState<string[]>(["futbol"]);
  // Que ofrece: profe particular, club o escuelita. Es el dato que despues permite separar
  // "solamente profes" sin tener que adivinar por el nombre.
  const [kind, setKind] = useState("profe");
  const [phoneCountryIso, setPhoneCountryIso] = useState<SouthAmericanPhoneCountryIso>(southAmericanPhoneCountries[0].iso);
  const [name, setName] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [phoneNational, setPhoneNational] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [bio, setBio] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  // Flujo guiado en 3 pasos en vez de un formulario largo de una sola tirada.
  const [step, setStep] = useState(0);
  // Ubicacion para el mapa. Es opcional a proposito: con el directorio recien
  // arrancando, no conviene frenar la primera anotacion. El que no la carga
  // aparece igual en la lista; solo que no se dibuja en el mapa, y se lo avisa.
  const [coordinates, setCoordinates] = useState<PickerCoordinates | null>(null);
  // La foto es opcional: sin ella el perfil se publica igual y queda con las iniciales. Se pide
  // en el alta porque es lo primero que mira quien busca profe, y se puede cambiar despues
  // desde "Mi perfil".
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoWarning, setPhotoWarning] = useState("");

  const selectedPhoneCountry = getPhoneCountry(phoneCountryIso);
  const formReady = Boolean(name.trim() && neighborhood.trim() && phoneNational.trim() && disciplines.length);
  const identityReady = Boolean(name.trim() && neighborhood.trim() && phoneNational.trim());
  const stepDone = [identityReady, disciplines.length > 0, formReady];
  const currentStepReady = stepDone[step];

  function toggleDiscipline(value: string) {
    setDisciplines((current) => current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!formReady) {
      setMessage("Completa nombre, barrio, WhatsApp y al menos una disciplina.");
      return;
    }
    setPending(true);
    try {
      /**
       * La foto no puede tumbar el alta.
       *
       * Si la subida falla, el perfil se publica igual sin foto y se dice por que: perder todo
       * el trabajo por una imagen es el peor resultado posible (fue el reclamo con la tienda,
       * "publique y no aparece").
       */
      let photoUrl: string | null = null;
      let warning = "";
      if (photo) {
        try {
          photoUrl = await uploadProfessorPhoto(userId, photo);
        } catch (photoFailure) {
          warning = photoFailure instanceof Error ? photoFailure.message : "No se pudo subir la foto.";
        }
      }
      setPhotoWarning(warning);
      const { error: professorError } = await supabase
        .from("professors")
        .insert({
          owner_id: userId,
          photo_url: photoUrl,
          name: name.trim(),
          slug: `${slugify(name.trim())}-${Date.now().toString(36)}`,
          neighborhood: neighborhood.trim(),
          kind,
          disciplines,
          bio: bio.trim() || null,
          phone: composeInternationalPhone(phoneCountryIso, phoneNational),
          phone_country_iso: phoneCountryIso,
          phone_country_code: selectedPhoneCountry.dialCode,
          phone_national: phoneNational.trim(),
          instagram_url: instagramUrl.trim() || null,
          latitude: coordinates?.latitude ?? null,
          longitude: coordinates?.longitude ?? null,
          status: "pending_pro"
        });
      if (professorError) throw professorError;

      // El alta suma el rol de profesor a la cuenta. Si ya lo tenia, no es un error.
      const { error: roleError } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role: "professor" });
      if (roleError && roleError.code !== "23505") throw roleError;

      setDone(true);
      setMessage("Listo. Tu perfil quedo en revision: Fulbito lo revisa y lo publica en el directorio.");
      onRegistered();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo publicar el perfil de profesor.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="professor-register-done">
        <strong>Perfil enviado</strong>
        <span>Fulbito chequea el WhatsApp y publica tu perfil en el directorio. Te avisamos cuando este activo.</span>
        {photoWarning ? (
          <span className="professor-register-message">
            La foto no subió: {photoWarning} Podés agregarla después desde "Mi perfil".
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <form className="creator-form professor-flow" onSubmit={submit}>
      <div className="professor-flow__bar" aria-hidden="true">
        <i style={{ width: `${((step + 1) / professorFlowSteps.length) * 100}%` }} />
      </div>

      <nav className="professor-flow__steps" aria-label="Pasos del alta">
        {professorFlowSteps.map((item, index) => (
          <button
            aria-current={index === step ? "step" : undefined}
            className={index === step ? "is-current" : stepDone[index] ? "is-done" : ""}
            key={item.title}
            onClick={() => (index < step || stepDone[step]) && setStep(index)}
            type="button"
          >
            <b>{stepDone[index] && index !== step ? <Check size={12} /> : index + 1}</b>
            <span>{item.title}</span>
          </button>
        ))}
      </nav>

      {step === 0 ? (
        <section className="professor-flow__panel" aria-label="Quien sos">
          <h3>Quien sos</h3>
          <label className="professor-photo-input">
            <Camera size={16} />
            <span>{photo ? photo.name : "Tu foto o la de tu club (opcional)"}</span>
            <input
              accept="image/*"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
              type="file"
            />
          </label>
          <input autoComplete="name" onChange={(event) => setName(event.target.value)} placeholder="Nombre y apellido del profesor" value={name} />
          <input
            autoComplete="address-level3"
            list="professor-neighborhood-options"
            onChange={(event) => setNeighborhood(event.target.value)}
            placeholder="Barrio donde das las clases"
            value={neighborhood}
          />
          <datalist id="professor-neighborhood-options">
            {neighborhoods.map((option) => <option key={option} value={option} />)}
          </datalist>
          <div className="professor-flow__location">
            <h4>Donde das las clases<small>Para aparecer en el mapa</small></h4>
            <LocationPicker
              onChange={setCoordinates}
              onAddress={(result) => {
                // Solo completa el barrio si la persona no lo escribio: lo suyo manda.
                if (!neighborhood.trim() && result.neighborhood) setNeighborhood(result.neighborhood);
              }}
              value={coordinates}
              footer="Si no la cargas, apareces en el directorio pero no en el mapa."
            />
          </div>
          <div className="venue-phone-input">
            <FlagCountrySelect name="phoneCountryIso" onChange={setPhoneCountryIso} value={phoneCountryIso} />
            <input
              autoComplete="tel-national"
              inputMode="tel"
              onChange={(event) => setPhoneNational(event.target.value)}
              placeholder={`WhatsApp ${selectedPhoneCountry.placeholder}`}
              value={phoneNational}
            />
            <small>Fulbito guarda {selectedPhoneCountry.dialCode} automaticamente.</small>
          </div>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="professor-flow__panel" aria-label="Que ensenas">
          <h3>Que ensenas<small>{disciplines.length} elegida(s)</small></h3>
          <div className="professor-flow__disciplines">
            {disciplineOptions.map((option) => (
              <button
                aria-pressed={disciplines.includes(option)}
                className={disciplines.includes(option) ? "is-active" : ""}
                key={option}
                onClick={() => toggleDiscipline(option)}
                type="button"
              >
                <strong>{disciplineLabel(option)}</strong>
                {disciplines.includes(option) ? <Check size={13} /> : null}
              </button>
            ))}
          </div>
          <div aria-label="Que ofreces" role="group" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {[["profe", "Profe"], ["club", "Club"], ["escuela", "Escuela"], ["federacion", "Federacion"]].map(([valor, etiqueta]) => (
              <button
                aria-pressed={kind === valor}
                key={valor}
                onClick={() => setKind(valor)}
                style={{
                  padding: "9px 14px",
                  border: kind === valor ? "1px solid transparent" : "1px solid var(--line)",
                  borderRadius: "999px",
                  background: kind === valor ? "linear-gradient(135deg, var(--violet), var(--cyan))" : "var(--panel-strong)",
                  color: kind === valor ? "#05070d" : "var(--muted)",
                  fontSize: ".82rem",
                  fontWeight: 700,
                  cursor: "pointer"
                }}
                type="button"
              >
                {etiqueta}
              </button>
            ))}
          </div>
          <textarea
            onChange={(event) => setBio(event.target.value)}
            placeholder="Contá en una linea para quien son tus clases (opcional)"
            rows={3}
            value={bio}
          />
        </section>
      ) : null}

      {step === 2 ? (
        <section className="professor-flow__panel" aria-label="Como te encuentran">
          <h3>Como te encuentran</h3>
          <input onChange={(event) => setInstagramUrl(event.target.value)} placeholder="Instagram del profesor (opcional)" value={instagramUrl} />
          <article className="professor-preview-card">
            <span><Sparkles size={13} />Asi te van a ver</span>
            <strong>{name.trim() || "Tu nombre"}</strong>
            <small><MapPin size={12} />{neighborhood.trim() || "Tu barrio"}</small>
            <div>{disciplines.map((discipline) => <em key={discipline}>{disciplineLabel(discipline)}</em>)}</div>
            {bio.trim() ? <p>{bio.trim()}</p> : null}
            <footer>{phoneNational.trim() ? "WhatsApp listo para que te escriban" : "Falta tu WhatsApp"}</footer>
            {coordinates ? null : (
              <small className="professor-flow__hint">
                Todavia no marcaste donde das las clases: vas a aparecer en el directorio, pero no en el mapa.
              </small>
            )}
          </article>
        </section>
      ) : null}

      <div className="professor-flow__nav">
        {step > 0 ? (
          <button className="is-ghost" onClick={() => setStep((current) => current - 1)} type="button">
            <ArrowLeft size={15} />Volver
          </button>
        ) : null}
        {step < professorFlowSteps.length - 1 ? (
          <button disabled={!currentStepReady} onClick={() => setStep((current) => current + 1)} type="button">
            Siguiente<ArrowRight size={15} />
          </button>
        ) : (
          <button className="professor-register-submit" disabled={!formReady || pending} type="submit">
            {pending ? "Enviando..." : "Publicar mi perfil"}
          </button>
        )}
      </div>

      {!currentStepReady && step < professorFlowSteps.length - 1 ? (
        <small className="professor-flow__hint">
          {step === 0 ? "Completa nombre, barrio y WhatsApp para seguir." : "Elegí al menos una disciplina."}
        </small>
      ) : null}
      {message ? <p className="professor-register-message">{message}</p> : null}
    </form>
  );
}

/**
 * Radio de "tu zona" para el mapa, en kilometros.
 *
 * 25 km es lo que en el area metropolitana sigue significando "puedo ir": mas chico dejaria afuera
 * al profe del barrio de al lado, y mas grande convertiria el mapa en el mapa de siempre. No es una
 * regla del negocio, es el punto de partida para que el boton haga algo visible.
 */
const RADIO_ZONA_KM = 25;

/**
 * Si el enlace que abrieron es el aviso para profes ("promo=profes").
 *
 * Se lee AL CARGAR EL MODULO y no dentro del componente. La app limpia la direccion al arrancar
 * —comprobado en el telefono: el enlace para profes termina en /app pelado, sin el parametro—,
 * asi que cuando el componente se monta ya no hay nada que leer. El modulo se evalua antes,
 * cuando la direccion todavia es la que se pidio.
 */
const AVISO_PARA_PROFES =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("promo") === "profes";

export function ProfessorsScreen({ userId = null }: { userId?: string | null }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [professors, setProfessors] = useState<PublicProfessor[]>([]);
  const [ownProfessors, setOwnProfessors] = useState<OwnProfessor[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState("");
  // Que tipo de ficha se esta mirando. Vacio = todos. Es lo que habilita "solamente profes"
  // cuando en el directorio conviven profes, clubes y escuelitas.
  const [kindFilter, setKindFilter] = useState("");
  // Hasta donde buscar, en kilometros, y como ordenar el resultado.
  const [radioKm, setRadioKm] = useState(25);
  const [orden, setOrden] = useState<"cercania" | "alfabetico">("cercania");
  const [showForm, setShowForm] = useState(false);
  // El panel de "Mi perfil" del que ya esta anotado. Es la unica puerta para cambiar la foto,
  // corregir un dato o darse de baja.
  const [showMine, setShowMine] = useState(false);
  // Mientras se guarda el tipo, para que no se pueda tocar dos veces y quede a mitad de camino.
  const [pendingKind, setPendingKind] = useState(false);
  // La ubicacion de quien busca. Es opcional: sin permiso el directorio funciona igual, solo que
  // ordenado por los mas nuevos en lugar de por cercania.
  const [origin, setOrigin] = useState<ProfessorsOrigin | null>(null);
  const [geoState, setGeoState] = useState<"idle" | "asking" | "denied">("idle");
  // De que lado del mostrador esta el que entra. Arranca en "buscar" porque es lo que hace la
  // mayoria, pero se cambia con un toque y sin perder nada de lo que ya cargo.
  // Se lee en el primer render y no en un useEffect: la app limpia la direccion al arrancar, y
  // para cuando correria el efecto el parametro ya no esta. Es la misma razon por la que el
  // parametro tiene que leerse antes de cualquier cosa que toque la URL.
  const [vista, setVista] = useState<"buscar" | "ensenar">(AVISO_PARA_PROFES ? "ensenar" : "buscar");
  // El enlace para profes: la misma pantalla, pero sin la pregunta de entrada. El aviso lo
  // reparte el club o el admin, asi que el que llega ya dijo para que viene y solo tiene que
  // ver su propuesta y anotarse. Es a proposito que sea la misma pantalla y no otra pagina:
  // asi el profe ve el mapa y quien ya esta anotado, sin perder el hilo.

  /**
   * El alta del profe, escrita una sola vez.
   *
   * Se dibuja en dos lugares distintos segun el lado elegido (arriba si vino a enseñar, al final si
   * vino a buscar), y tenerla duplicada era la forma de que las dos copias se separaran con el
   * primer cambio.
   */
  const panelAltaProfesor = () => (
    <ProfessorsRegisterPanel onToggle={() => setShowForm((current) => !current)} open={showForm}>
      {userId ? (
        <ProfessorRegisterForm neighborhoods={neighborhoodSuggestions} onRegistered={loadProfessors} userId={userId} />
      ) : (
        <p className="professor-register-message">Entra con tu cuenta de Google para anotarte como profesor.</p>
      )}
    </ProfessorsRegisterPanel>
  );

  /**
   * El permiso de ubicacion se pide cuando la persona lo pide, nunca al abrir la pantalla.
   *
   * Un cartel de permiso que aparece solo interrumpe y se niega: una vez negado, el navegador no lo
   * vuelve a preguntar. Pedirlo desde el boton "Cerca mio" es lo que hace que el permiso se conceda
   * y siga disponible la proxima vez. Si lo niega, la pantalla lo dice y no insiste.
   */
  function buscarCercaMio() {
    if (origin) {
      setOrigin(null);
      setGeoState("idle");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoState("denied");
      return;
    }
    setGeoState("asking");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setGeoState("idle");
      },
      () => setGeoState("denied"),
      { enableHighAccuracy: false, maximumAge: 300000, timeout: 8000 }
    );
  }

  async function loadProfessors() {
    const { data: rows, error } = await supabase
      .from("professors")
      .select("id,name,neighborhood,kind,disciplines,bio,phone,instagram_url,photo_url,latitude,longitude")
      .eq("status", "verified")
      .order("created_at", { ascending: false });
    if (error || !rows) return;
    setProfessors(rows as PublicProfessor[]);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      await loadProfessors();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  /**
   * Los perfiles propios, en una funcion y no dentro del efecto: despues de guardar la foto o
   * darse de baja hay que volver a leerlos, y el panel no puede quedar mostrando el estado
   * viejo hasta que se recargue la pantalla.
   */
  const loadOwn = useCallback(async () => {
    if (!userId) {
      setOwnProfessors([]);
      return;
    }
    const { data: rows, error } = await supabase
      .from("professors")
      .select("id,name,neighborhood,kind,disciplines,bio,phone,instagram_url,photo_url,latitude,longitude,status")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false });
    if (error || !rows) return;
    setOwnProfessors(rows as OwnProfessor[]);
  }, [supabase, userId]);

  useEffect(() => {
    void loadOwn();
  }, [loadOwn]);

  /** El perfil propio que administra el panel "Mi perfil". */
  const ownProfile = ownProfessors[0] ?? null;
  const pendingOwn = ownProfessors.filter((professor) => professor.status !== "verified");

  /**
   * La puerta a lo propio.
   *
   * Mismo patron que la tienda del vendedor: cuando ya hay perfil, en lugar de la invitacion a
   * anotarse aparece el estado real y el boton "Mi perfil" — que es donde se cambia la foto, se
   * corrigen los datos y se pide la baja.
   */
  /**
   * Cambiar el tipo de la propia ficha: profe, club, escuela o federacion.
   *
   * Ademas del perfil importa para el directorio, porque el tipo es lo que arma las puertas de
   * clubes, escuelas y federaciones. Se guarda al tocar y despues se recarga la ficha, asi el
   * boton queda marcado con lo que quedo guardado de verdad y no con lo que se apreto.
   */
  async function cambiarTipo(kind: string) {
    if (!ownProfile || pendingKind) return;
    setPendingKind(true);
    await supabase.from("professors").update({ kind }).eq("id", ownProfile.id);
    setPendingKind(false);
    await loadOwn();
  }

  function renderOwnPanel(professor: OwnProfessor) {
    if (showMine) {
      return (
        <section className="professors-own-panel is-open">
          <ProfessorProfilePanel onChanged={() => void loadOwn()} professor={professor} userId={userId ?? ""} />
          {/* Que es esta ficha. Va aca, en la ficha propia, porque el alta lo pregunta una sola
              vez y despues no habia forma de corregirlo. */}
          <div aria-label="Que es esta ficha" className="professor-kinds" role="group">
            {[["profe", "Profe"], ["club", "Club"], ["escuela", "Escuela"], ["federacion", "Federacion"]].map(([valor, etiqueta]) => (
              <button
                aria-pressed={(professor.kind ?? "profe") === valor}
                className={`professor-chip${(professor.kind ?? "profe") === valor ? " is-on" : ""}`}
                disabled={pendingKind}
                key={valor}
                onClick={() => void cambiarTipo(valor)}
                type="button"
              >
                {etiqueta}
              </button>
            ))}
          </div>
          <button className="professor-start-card__close" onClick={() => setShowMine(false)} type="button">Cerrar</button>
        </section>
      );
    }
    return (
      <section className="professors-own-panel">
        <span className="professors-own-panel__icon"><GraduationCap size={22} /></span>
        <div>
          <strong>{professor.name}</strong>
          <small>{professorStatusLabels[professor.status] ?? professor.status} · tu perfil de profesor</small>
        </div>
        <button className="professors-own-panel__cta" onClick={() => setShowMine(true)} type="button">
          Mi perfil<ArrowRight size={15} />
        </button>
      </section>
    );
  }
  // Sugerencias de barrio con datos reales: los que ya usan otros profesores.
  const neighborhoodSuggestions = Array.from(
    new Set(professors.map((professor) => professor.neighborhood).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b)).slice(0, 12);

  /**
   * Los tipos que existen hoy en el directorio.
   *
   * La regla es la de la investigacion de facetas: un filtro que lleva a cero resultados no se
   * muestra. Se arma con lo que hay publicado, asi que el dia que se anote el primer club aparece
   * "Clubes" solo, sin tocar nada mas. Y si solo hay profes, no hay nada que separar: no se dibuja.
   */
  const kindChips = useMemo(() => {
    const presentes = new Set<string>();
    for (const professor of professors) presentes.add((professor.kind ?? "profe").toLowerCase());
    return ["profe", "club", "escuela", "federacion"].filter((kind) => presentes.has(kind));
  }, [professors]);

  /**
   * Los filtros de disciplina salen de los datos, no de una lista fija.
   *
   * Con el catalogo completo siempre a la vista, la mitad de los filtros lleva a "no hay
   * resultados", y un filtro que no lleva a ningun lado es un filtro en el que se deja de confiar.
   * Ordenados por cuanta oferta hay de cada uno, el que mas profes tiene queda primero y se toca sin
   * pensar. Con una sola disciplina disponible no se dibujan: el chip unico no filtra nada.
   */
  const disciplineChips = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const professor of professors) {
      for (const discipline of professor.disciplines ?? []) {
        cuenta.set(discipline, (cuenta.get(discipline) ?? 0) + 1);
      }
    }
    return [...cuenta.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([discipline]) => discipline);
  }, [professors]);

  /**
   * Lo que la pantalla propone mientras se escribe.
   *
   * Es la parte predictiva, y esta hecha al reves de como suele estar: no adivina por estadistica, propone
   * solo nombres y barrios que EXISTEN en el directorio. Asi el que escribe no termina nunca en "sin
   * resultados", y cada sugerencia que aparece lleva a algun lado. Recien desde la segunda letra: con
   * una sola coincide cualquier cosa y la lista es ruido.
   */
  const sugerencias = useMemo(() => {
    const texto = query.trim().toLowerCase();
    if (texto.length < 2) return [];
    const propuestas = new Set<string>();
    for (const professor of professors) {
      if (professor.name.toLowerCase().includes(texto)) propuestas.add(professor.name);
      if (professor.neighborhood.toLowerCase().includes(texto)) propuestas.add(professor.neighborhood);
    }
    return [...propuestas].filter((valor) => valor.toLowerCase() !== texto).slice(0, 4);
  }, [professors, query]);

  const resultados = useMemo(() => {
    const encontrados = professors.filter((professor) => {
      const matchesDiscipline = !disciplineFilter || (professor.disciplines ?? []).includes(disciplineFilter);
      if (!matchesDiscipline) return false;
      // Una ficha sin tipo se lee como profe: es lo que era el directorio antes de que existiera
      // el campo, y asi ninguna queda afuera de los filtros.
      if (kindFilter && (professor.kind ?? "profe").toLowerCase() !== kindFilter) return false;
      if (!query.trim()) return true;
      const needle = query.trim().toLowerCase();
      return professor.name.toLowerCase().includes(needle) || professor.neighborhood.toLowerCase().includes(needle);
    });
    const conDistancia = origin
      ? professorsByDistance(encontrados, origin)
      : encontrados.map((professor) => ({ professor, km: null as number | null }));
    // El radio solo puede recortar si hay ubicacion: sin ella no hay distancia que comparar.
    const dentroDelRadio = origin ? conDistancia.filter((fila) => fila.km === null || fila.km <= radioKm) : conDistancia;
    if (orden === "alfabetico") {
      return [...dentroDelRadio].sort((a, b) => a.professor.name.localeCompare(b.professor.name));
    }
    return dentroDelRadio;
  }, [professors, disciplineFilter, query, origin, radioKm, orden]);

  return (
    <div className="professors-screen-flow">
      {/* El hero hablaba del profesor que se anota, cuando quien entra aca casi siempre viene a
          BUSCAR uno. Ahora dice primero que encuentra, con quien, y que no hay vueltas para
          contactarlo: la propuesta y la prueba, antes del tramite. El alta sigue estando, mas
          abajo, que es donde se decide el que vino a ensenar. */}
      {/* LA PANTALLA ES DE DOS PUBLICOS y hablaba solo a uno.
          El profe y el que busca no quieren lo mismo: uno quiere alumnos y visibilidad, el otro
          quiere encontrar rapido y no comerse un fiasco. Un texto unico para los dos no le habla a
          ninguno — y en particular el profe no se enteraba de que anotarse es justamente lo que lo
          pone en el mapa. Por eso la pantalla arranca preguntando quien sos, y cada lado ve su
          propuesta: el que busca, que le escriben directo; el que enseña, que aparece en el mapa.
          El mapa y el directorio quedan a la vista de los dos: el que da clases tambien quiere ver
          quien ya esta anotado. */}
      <section className="professors-hero" aria-label="Clubes, escuelas y profes">
        <div aria-label="Elegi que venis a hacer" className="professors-lado" role="tablist" style={{ display: "none" }}>
          <button
            aria-selected={vista === "buscar"}
            className={`professors-lado__opcion${vista === "buscar" ? " is-on" : ""}`}
            onClick={() => setVista("buscar")}
            role="tab"
            type="button"
          >
            <Search size={14} />Busco clases
          </button>
          <button
            aria-selected={vista === "ensenar"}
            className={`professors-lado__opcion${vista === "ensenar" ? " is-on" : ""}`}
            onClick={() => setVista("ensenar")}
            role="tab"
            type="button"
          >
            <GraduationCap size={14} />Doy clases
          </button>
        </div>

        {vista === "buscar" ? (
          <>
            <strong>Tu club, tu escuela o tu profe</strong>
            <p>Clubes con inferiores, escuelitas de futbol, federaciones y profes particulares de tu zona: futbol, futsal, arqueros y preparacion fisica. Le escribis directo por WhatsApp, sin intermediarios.</p>

            {/* La promo con su unico boton. No es un formulario: es una invitacion con una salida
                clara. El boton lleva al alta, y si esa persona ya tiene ficha, arriba aparece "Mi
                perfil" con lo suyo: el mismo lugar, dos estados. */}
            <div className="professors-promo" style={ownProfile ? { display: "none" } : undefined}>
              <strong>Suma tu club, tu escuela o tus clases</strong>
              <small>Apareces en el mapa de tu zona y te escriben directo. Publicar es gratis.</small>
              <button
                onClick={() => {
                  setVista("ensenar");
                  // Abre el formulario de una: ya dijo que quiere sumarse.
                  setShowForm(true);
                }}
                style={{ marginTop: "6px", padding: "11px 18px", border: 0, borderRadius: "999px", background: "linear-gradient(135deg, #f1c75b, #ffd98a)", color: "#05070d", fontSize: ".86rem", fontWeight: 800, cursor: "pointer" }}
                type="button"
              >
                Sumate gratis
              </button>
            </div>

            {/* Los caminos de busqueda: uno por tipo, para el que ya sabe que quiere. El que no
                sabe usa el mapa o los chips. Cada uno filtra su tipo y, si todavia no hay ninguno
                publicado, cae en el estado vacio, que invita a sumarse: nunca queda una puerta sin
                salida. */}
            <div aria-label="Buscar por tipo" className="professors-busquedas" role="group">
              {[["club", "Buscar club"], ["escuela", "Buscar escuela"], ["profe", "Buscar profe"], ["federacion", "Buscar federacion"]].map(([valor, etiqueta]) => (
                <button
                  aria-pressed={kindFilter === valor}
                  className={`professor-chip${kindFilter === valor ? " is-on" : ""}`}
                  key={valor}
                  onClick={() => setKindFilter(kindFilter === valor ? "" : valor)}
                  type="button"
                >
                  {etiqueta}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <strong>Aparece en el mapa del barrio</strong>
            <p>Si sos profe particular, das clases en un club o tenes una escuelita, publicar es gratis y es lo que te pone en el mapa que miran las familias de tu zona.</p>
            <ul className="professors-beneficios">
              <li><MapPin size={14} />Tu barrio en el mapa, con tu foto y las disciplinas que das.</li>
              <li><MessageCircle size={14} />Tu propio WhatsApp: te escriben directo, sin comisiones ni intermediarios.</li>
              <li><Sparkles size={14} />Con Professor Pro activo, ademas creas torneos sin pagar.</li>
            </ul>
          </>
        )}
      </section>

      {pendingOwn.length ? (
        <section className="professors-own-status" aria-label="Tus perfiles en revision">
          {pendingOwn.map((professor) => (
            <div key={professor.id}>
              <strong>{professor.name}</strong>
              <small>En revision: Fulbito revisa el perfil antes de publicarlo.</small>
            </div>
          ))}
        </section>
      ) : null}

      {/* Quien ya tiene perfil no ve la invitacion a anotarse: ve la puerta a lo suyo. Antes se
          le ofrecia el alta igual y podia terminar con dos perfiles de la misma persona.
          El que todavia no enseña no ve la invitacion aca arriba: la ve despues de los resultados,
          porque primero esta lo que vino a buscar. */}
      {ownProfile ? renderOwnPanel(ownProfile) : null}

      {/* El mapa que el alta promete desde el primer dia ("para aparecer en el mapa"). Solo se
          dibuja si hay alguien con ubicacion: un mapa vacio no le sirve a nadie. */}
      {/* El mapa tambien recibe la ubicacion de quien busca: al tocar "Cerca mio" se centra en su
          zona y deja a la vista solo los que estan ahi. Antes el mapa elegia el centro solo y pedir
          cercania no cambiaba nada de lo que se veia. */}
      {/* Con el alta abierta manda el mapa del panel: mostrar los dos a la vez no informa el
          doble, confunde. */}
      {showForm ? null : (
        <ProfessorsMap professors={professors} userLocation={origin} zonaKm={RADIO_ZONA_KM} />
      )}

      {/* Las tres dudas que se hacen antes de escribirle a un desconocido: quien responde por el
          perfil, como lo contacto y cuanto me sale.
          OJO CON LA PRIMERA: Fulbito NO valida titulos, no es una escuela y no certifica a nadie.
          Lo unico que hace de verdad es revisar el perfil y chequear que el WhatsApp funcione. Decir
          "validado" seria prometer un aval que no existe, y con eso Fulbito se haria cargo de que un
          profe sin capacitacion de clases. La responsabilidad de chequear titulos y referencias es de
          quien contrata, y la pantalla tiene que decirselo, no taparlo. */}
      {/* Si vino a enseñar, el alta va aca mismo y no al final de la pantalla: es lo unico que vino
          a hacer, y mandarlo a buscarlo abajo es la forma de que no lo haga. */}
      {vista === "ensenar" && !ownProfile ? (
        <section aria-label="Anotate como profesor" className="professors-alta">
          {panelAltaProfesor()}
        </section>
      ) : null}

      {/* Tres cajas apiladas hacian que la pantalla se leyera como un formulario: mucho texto en
          muchos rectangulos antes de ver nada. La misma informacion en una linea se lee de un
          vistazo y le deja el espacio al mapa, que es lo que de verdad explica esta pantalla. */}
      {/* La misma linea, dicha para cada lado: al que busca le importa no comerse un fiasco; al que
          enseña le importa que le revisen el perfil y que no le cobren comision. Decirle "no
          certificamos titulos" al profe suena a que le vamos a pedir papeles que no tiene. */}
      <p className="professors-linea">
        <Eye size={15} />
        <span>
          {vista === "buscar"
            ? "Revisamos el perfil y el WhatsApp antes de publicar. No certificamos titulos. Le escribis directo, sin comisiones."
            : "Revisamos tu perfil y tu WhatsApp antes de publicarlo. Publicar es gratis y no te cobramos comision por clase."}
        </span>
      </p>

      {/* La aclaracion que evita el malentendido mas caro: que alguien entienda que "estar en
          Fulbito" es un aval. No lo es. Dejarlo escrito protege al que contrata y protege a Fulbito
          de hacerse cargo de una capacitacion que nunca reviso. */}
      {/* La aclaracion es para el que CONTRATA: al profe no se le dice "verificalo vos", porque es el
          verificado. Mostrarla en los dos lados era ruido puro en el lado equivocado. */}
      {vista === "buscar" ? (
        <p className="professors-aviso">
          <strong>Antes de contratar, verificalo vos:</strong> Fulbito no certifica titulos ni experiencia.
          Pedile referencias al profe y coordiná una clase de prueba.
        </p>
      ) : null}

      <section className="professors-directory" aria-label="Directorio de profesores">
        {/* Se busca primero y se filtra despues, en ese orden: escribir es lo que hace la gente que
            ya sabe que quiere, y los chips resuelven al que esta mirando sin saber todavia. */}
        <div className="professors-directory__filters">
          <label className="professors-search">
            <Search size={15} />
            <input onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o barrio" value={query} />
          </label>
          <button
            aria-pressed={Boolean(origin)}
            className={`professors-nearby${origin ? " is-on" : ""}${geoState === "asking" ? " is-asking" : ""}`}
            disabled={geoState === "asking"}
            onClick={buscarCercaMio}
            type="button"
          >
            <LocateFixed size={15} />
            {geoState === "asking" ? "Buscando..." : origin ? "Ordenado por cercania" : "Cerca mio"}
          </button>
        </div>

        {sugerencias.length ? (
          <div aria-label="Sugerencias" className="professors-sugerencias" role="group">
            {sugerencias.map((valor) => (
              <button key={valor} onClick={() => setQuery(valor)} type="button">{valor}</button>
            ))}
          </div>
        ) : null}

        {/* Arriba de todo, el tipo: es la pregunta mas gruesa (que es) y la que mas descarta. */}
        {/* El radio y el orden: aparecen cuando hay mas de una ficha para ordenar. */}
        {professors.length > 1 ? (
          <div className="professor-chips" role="group" aria-label="Distancia">
            {[10, 12, 15, 20, 25].map((km) => (
              <button
                aria-pressed={radioKm === km}
                className={`professor-chip${radioKm === km ? " is-on" : ""}`}
                disabled={!origin}
                key={km}
                onClick={() => setRadioKm(km)}
                type="button"
              >
                {km} km
              </button>
            ))}
            <button
              className="professor-chip"
              onClick={() => setOrden(orden === "cercania" ? "alfabetico" : "cercania")}
              type="button"
            >
              {orden === "cercania" ? "Por cercania" : "Alfabetico"}
            </button>
          </div>
        ) : null}

        {kindChips.length > 1 ? (
          <div aria-label="Filtrar por tipo" className="professor-chips" role="group">
            {kindChips.map((kind) => (
              <button
                aria-pressed={kindFilter === kind}
                className={`professor-chip${kindFilter === kind ? " is-on" : ""}`}
                key={kind}
                onClick={() => setKindFilter(kindFilter === kind ? "" : kind)}
                type="button"
              >
                {kind === "profe" ? "Solo profes" : kind === "escuela" ? "Escuelas" : kind === "club" ? "Clubes" : "Federaciones"}
              </button>
            ))}
          </div>
        ) : null}

        {disciplineChips.length > 1 ? (
          <div aria-label="Filtrar por disciplina" className="professor-chips" role="group">
            <button
              aria-pressed={!disciplineFilter}
              className={`professor-chip${!disciplineFilter ? " is-on" : ""}`}
              onClick={() => setDisciplineFilter("")}
              type="button"
            >
              Todos
            </button>
            {disciplineChips.map((option) => (
              <button
                aria-pressed={disciplineFilter === option}
                className={`professor-chip${disciplineFilter === option ? " is-on" : ""}`}
                key={option}
                onClick={() => setDisciplineFilter(disciplineFilter === option ? "" : option)}
                type="button"
              >
                {disciplineLabel(option)}
              </button>
            ))}
          </div>
        ) : null}

        {/* Si nego el permiso se dice y se sigue: el directorio funciona igual, sin distancias. */}
        {geoState === "denied" ? (
          <p className="professors-directory__notice">
            No pudimos usar tu ubicacion. Podes seguir buscando por barrio o por nombre.
          </p>
        ) : null}

        {!loading && resultados.length ? (
          <p className="professors-directory__count">
            {resultados.length === 1 ? "1 profe" : `${resultados.length} profes`}
            {origin ? " · ordenados por cercania" : " · los mas nuevos primero"}
          </p>
        ) : null}

        {loading ? (
          <p className="professors-directory__state">Buscando profesores...</p>
        ) : resultados.length ? (
          <div className="professor-grid">
            {/* Sin la propia ficha: el directorio es para el que busca, y uno no se escribe a
                si mismo. */}
            {resultados
              .filter(({ professor }) => !ownProfile || professor.id !== ownProfile.id)
              .map(({ professor, km }) => (
              <ProfessorCard
                distance={typeof km === "number" ? distanceLabel(km) : null}
                key={professor.id}
                professor={professor}
              />
            ))}
          </div>
        ) : (
          /* Ningun filtro sin salida: si la busqueda no encuentra nada, el estado ofrece la salida
             (soltar lo que se puso) en lugar de dejar a la persona en un callejon. */
          <section className="empty-arena-state">
            <span><GraduationCap /></span>
            <div>
              <strong>
                {professors.length
                  ? "Ningun resultado con esa busqueda"
                  : kindFilter === "club"
                    ? "Todavia no hay clubes en el directorio"
                    : kindFilter === "escuela"
                      ? "Todavia no hay escuelas en el directorio"
                      : kindFilter === "federacion"
                        ? "Todavia no hay federaciones en el directorio"
                        : kindFilter === "profe"
                          ? "Todavia no hay profes particulares publicados"
                          : "Todavia no hay clubes, escuelas ni profes publicados"}
              </strong>
              <p>{professors.length
                ? "Proba con otro barrio, otra disciplina, o mira todos los que hay."
                : "Suma el tuyo: publicar el perfil es gratis, apareces en el mapa y te escriben directo."}</p>
              {professors.length ? (
                <button
                  className="professor-chip is-on"
                  onClick={() => {
                    setQuery("");
                    setDisciplineFilter("");
                  }}
                  type="button"
                >
                  Ver todos los profes
                </button>
              ) : null}
            </div>
          </section>
        )}
      </section>

      {/* La invitacion a anotarse, ahora despues de los resultados. El que vino a buscar profe ya
          encontro lo que buscaba, y el que vino a ensenar la encuentra justo cuando termino de ver
          quien esta dando clases. */}
      {/* La invitacion de abajo no repite la de arriba: es la puerta del que YA esta anotado y
          ademas tiene club, escuela o federacion. Para el que todavia no se anoto, la invitacion
          esta una sola vez, arriba. */}
      {ownProfile ? (
        <section className="professors-teach" aria-label="Anotate como profesor" style={{ display: "none" }}>
          <header>
            <span><Sparkles size={16} />Para profes</span>
            <strong>Das clases, tenes club o escuela?</strong>
            <p>Publicar el perfil es gratis y es lo que te pone en el mapa del barrio, con tu foto y tus disciplinas.</p>
          </header>
          {panelAltaProfesor()}
        </section>
      ) : null}
    </div>
  );
}
