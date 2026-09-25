"use client";

import { useEffect, useMemo, useState } from "react";
import { Accessibility, BadgeCheck, Ban, CheckCircle2, Clock3, GraduationCap, MapPin, Megaphone, MessageCircle, RotateCcw, XCircle } from "lucide-react";
import { AdminListControls, matchesAdminQuery, useAdminPager } from "@/components/admin-list-controls";
import { formatAdminDate } from "@/lib/admin-venues";
import type { AdminProfile } from "@/lib/admin-venues";
import type { AccountEntitlement } from "@/lib/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { adaptiveLabel, disciplineLabel, professorKindLabel } from "@/lib/professors";

export type AdminProfessor = {
  id: string;
  owner_id: string | null;
  name: string;
  slug: string;
  neighborhood: string;
  kind?: string | null;
  /**
   * Si la ficha tambien ofrece futbol adaptado (ciegos B1/B2, talla baja).
   *
   * TIENE QUE ESTAR EN ESTA PANTALLA, y no es un dato decorativo: el admin es quien PUBLICa la
   * ficha, y la marca del adaptado es lo que va a hacer que esa ficha aparezca cuando alguien
   * busque futbol para una persona ciega. Revisar sin verla es publicar a ciegas la parte de la
   * ficha que mas cuidado necesita.
   */
  adaptado?: boolean | null;
  disciplines: string[] | null;
  bio: string | null;
  phone: string | null;
  instagram_url: string | null;
  photo_url?: string | null;
  status: string;
  verification_note: string | null;
  created_at?: string;
  updated_at?: string;
};

type ProfessorFilter = "all" | "pending" | "verified" | "suspended";

/* Las seis disciplinas ya NO se nombran aca: salen de `disciplineLabel` (lib/professors.ts).
   Estaban escritas de nuevo en este archivo, y ya se habian desincronizado: la disciplina de
   chicos decia "Escuelita" aca y "Infantil" en el directorio, asi que el admin revisaba una ficha
   con una palabra que el publico no ve en ningun lado. */

function statusLabel(status: string) {
  if (status === "verified") return "Verificado";
  if (status === "suspended") return "Suspendido";
  // La baja la pide el propio profesor. Sin esta linea caia en "En revision" y el admin podia
  // creer que habia algo pendiente de aprobar cuando en realidad el profesor se fue.
  if (status === "paused") return "Dado de baja por el profe";
  return "En revision";
}

function isActiveEntitlement(entitlement: AccountEntitlement) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() >= Date.now();
}

function whatsappLink(phone: string | null, name: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola ${name}, te escribo de Fulbito por tu perfil de profesor.`)}`;
}

export function AdminProfessorsPanel({
  entitlements,
  professors: initialProfessors,
  profiles
}: {
  entitlements: AccountEntitlement[];
  professors: AdminProfessor[];
  profiles: AdminProfile[];
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [professors, setProfessors] = useState(initialProfessors);
  const [filter, setFilter] = useState<ProfessorFilter>("pending");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  const profileById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const proOwners = useMemo(
    () => new Set(entitlements.filter(isActiveEntitlement).map((entitlement) => entitlement.owner_id)),
    [entitlements]
  );

  const counts = useMemo(() => ({
    all: professors.length,
    pending: professors.filter((professor) => professor.status === "pending_pro").length,
    verified: professors.filter((professor) => professor.status === "verified").length,
    suspended: professors.filter((professor) => professor.status === "suspended").length
  }), [professors]);

  const filtered = useMemo(() => professors.filter((professor) => {
    const matchesFilter = filter === "all"
      || (filter === "pending" && professor.status === "pending_pro")
      || (filter === "verified" && professor.status === "verified")
      || (filter === "suspended" && professor.status === "suspended");
    if (!matchesFilter) return false;
    return matchesAdminQuery(query, [
      professor.name,
      professor.neighborhood,
      professor.phone,
      // Se puede buscar por lo que se ve en la tarjeta: el tipo, las disciplinas y la marca del
      // adaptado. Sin esto, encontrar "las fichas que dan futbol adaptado" obligaba a recorrer la
      // lista entera a ojo —que es, exactamente, lo que la marca vino a resolver.
      professorKindLabel(professor.kind),
      professor.adaptado ? adaptiveLabel : "",
      (professor.disciplines ?? []).map((discipline) => disciplineLabel(discipline)).join(" "),
      profileById.get(professor.owner_id ?? "")?.display_name
    ]);
  }), [professors, filter, query, profileById]);

  const { page, pageItems, setPage, totalPages } = useAdminPager(filtered, 10);

  /** Cual ficha tiene el formulario de rechazo abierto, y que se escribio. */
  const [rejecting, setRejecting] = useState("");
  const [reason, setReason] = useState("");

  /**
   * Resolver una ficha.
   *
   * EL MOTIVO LO ESCRIBE EL ADMIN, y es lo que le llega a la persona. Antes cada estado
   * ponia un texto fijo ("Perfil suspendido por Fulbito"): un rechazo con ese texto no
   * le sirve a nadie, porque la persona no sabe que corregir. El aviso ya sabe mandar el
   * motivo; lo que faltaba era poder escribirlo.
   */
  async function setStatus(
    professor: AdminProfessor,
    nextStatus: "verified" | "suspended" | "pending_pro" | "rejected",
    motivo?: string
  ) {
    setBusyId(professor.id);
    setNotice("");
    try {
      const razon = (motivo || "").trim();
      const note = nextStatus === "verified"
        ? "Perfil verificado por Fulbito."
        : nextStatus === "suspended"
          ? razon || "Perfil suspendido por Fulbito."
          : nextStatus === "rejected"
            ? razon || "No paso la verificacion."
            : "Devuelto a revision.";
      const { error } = await supabase
        .from("professors")
        // `verification_note` es lo que se ve en este panel; `status_reason` es lo que
        // lee el aviso que le llega a la persona. Se escriben juntos a proposito: el
        // admin tiene que ver exactamente el texto que se mando.
        .update({ status: nextStatus, verification_note: note, status_reason: razon || null })
        .eq("id", professor.id);
      if (error) throw error;
      setProfessors((current) => current.map((item) => item.id === professor.id
        ? { ...item, status: nextStatus, verification_note: note }
        : item));
      setRejecting("");
      setReason("");
      setNotice(`Profesor ${nextStatus === "verified" ? "verificado" : nextStatus === "suspended" ? "suspendido" : nextStatus === "rejected" ? "rechazado" : "devuelto a revision"}: ${professor.name}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar el profesor.");
    } finally {
      setBusyId("");
    }
  }

  const filters: Array<{ id: ProfessorFilter; label: string; count: number }> = [
    { id: "pending", label: "En revision", count: counts.pending },
    { id: "verified", label: "Verificados", count: counts.verified },
    { id: "suspended", label: "Suspendidos", count: counts.suspended },
    { id: "all", label: "Todos", count: counts.all }
  ];

  /**
   * El aviso para traer profes nuevos.
   *
   * El enlace se arma con el origen real de la pantalla y no con una direccion fija: el admin puede
   * estar entrando por el dominio nuevo o por el de Vercel, y el aviso tiene que apuntar a la
   * direccion que efectivamente responde. El texto que se manda dice exactamente lo mismo que la
   * tarjeta; si dijeran cosas distintas, el que recibe desconfia antes de abrir.
   */
  const promoMensaje =
    "¿Sos profe? Sumate a Fulbito y publicá tu perfil gratis. Que te encuentren los equipos del barrio:";
  const [promoHref, setPromoHref] = useState("/app?promo=profes&start=professors");
  const [promoNotice, setPromoNotice] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    setPromoHref(`${window.location.origin}/app?promo=profes&start=professors`);
  }, []);

  const promoWhatsApp = `https://wa.me/?text=${encodeURIComponent(`${promoMensaje} ${promoHref}`)}`;

  async function copiarPromo() {
    try {
      await navigator.clipboard.writeText(promoHref);
      setPromoNotice("Enlace copiado.");
    } catch {
      setPromoNotice("No lo pudimos copiar solo: seleccionalo y copialo a mano.");
    }
  }

  return (
    <main className="admin-shell">
      <header className="admin-topbar">
        <a href="/admin">Fulbito Arena</a>
        <span>Profesores</span>
        <a href="/admin/tiendas">Tiendas</a>
      </header>

      <section className="admin-hero">
        <span>Profesores</span>
        <h1>Alta y verificacion de profesores</h1>
        <p>Valida el WhatsApp antes de publicar. Un profesor verificado con Professor Pro crea torneos sin pagar, igual que una cancha PRO.</p>
      </section>

      <section className="admin-professor-metrics" aria-label="Resumen de profesores">
        <article><strong>{counts.pending}</strong><small>Por revisar</small></article>
        <article><strong>{counts.verified}</strong><small>Publicados</small></article>
        <article><strong>{counts.suspended}</strong><small>Suspendidos</small></article>
        <article><strong>{proOwners.size}</strong><small>Con Professor Pro</small></article>
      </section>

      {/* La herramienta para traer profes nuevos. Va arriba y a la vista porque el admin es el unico
          que puede repartir el aviso: el profe no se entera del directorio por si solo. */}
      <section aria-label="Promocionar entre profes" className="admin-promo">
        <div className="admin-promo__texto">
          <span><Megaphone size={15} />Traer profes</span>
          <strong>Compartí el aviso del directorio</strong>
          <p>El enlace abre el directorio y al mandarlo por WhatsApp muestra la tarjeta con el escudo. Publicar el perfil es gratis.</p>
        </div>
        <img alt="Vista previa del aviso para profes" className="admin-promo__vista" height={630} src="/og/profes.jpg" width={1200} />
        <div className="admin-promo__acciones">
          <input
            aria-label="Enlace para promocionar entre profes"
            className="admin-promo__enlace"
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            value={promoHref}
          />
          <button onClick={() => void copiarPromo()} type="button">Copiar enlace</button>
          <a href={promoWhatsApp} rel="noopener noreferrer" target="_blank">
            <MessageCircle size={15} />Mandar por WhatsApp
          </a>
        </div>
        {promoNotice ? <p className="admin-notice">{promoNotice}</p> : null}
      </section>

      <nav className="admin-professor-filters" aria-label="Filtrar profesores">
        {filters.map((item) => (
          <button
            aria-pressed={filter === item.id}
            className={filter === item.id ? "is-active" : ""}
            key={item.id}
            onClick={() => setFilter(item.id)}
            type="button"
          >
            <span>{item.label}</span>
            <strong>{item.count}</strong>
          </button>
        ))}
      </nav>

      {notice ? <p className="admin-notice">{notice}</p> : null}

      <AdminListControls
        count={filtered.length}
        label="profesores"
        onQueryChange={setQuery}
        page={page}
        placeholder="Buscar por nombre, barrio o WhatsApp"
        query={query}
        setPage={setPage}
        totalPages={totalPages}
      />

      {pageItems.length ? (
        <section className="admin-professor-list" aria-label="Profesores">
          {pageItems.map((professor) => {
            const owner = profileById.get(professor.owner_id ?? "");
            const hasPro = Boolean(professor.owner_id && proOwners.has(professor.owner_id));
            const waLink = whatsappLink(professor.phone, professor.name);
            const disciplines = (professor.disciplines ?? []).filter(Boolean);
            const busy = busyId === professor.id;
            return (
              <article className="admin-professor-card" key={professor.id}>
                <header>
                  {/* La foto que sube el profesor se ve aca: es parte de lo que Fulbito valida
                      antes de publicar el perfil, y revisarla mirando un icono no se puede. */}
                  <span className={`admin-professor-card__avatar${professor.photo_url ? " has-photo" : ""}`}>
                    {professor.photo_url
                      ? <img alt="" height={42} src={professor.photo_url} width={42} />
                      : <GraduationCap size={18} />}
                  </span>
                  <div className="admin-professor-card__title">
                    <strong>{professor.name}</strong>
                    <small><MapPin size={12} />{professor.neighborhood}</small>
                    {/* LAS DOS MARCAS QUE HAY QUE VER AL REVISAR, juntas y arriba de las
                        disciplinas: QUE ES (profe, club, escuela o federacion) y SI OFRECE FUTBOL
                        ADAPTADO. La segunda es la que decide si la ficha va a aparecer cuando
                        alguien busque futbol para una persona ciega: publicar sin verla es publicar
                        a ciegas la parte de la ficha que mas cuidado necesita. */}
                    <div className="admin-professor-card__marcas">
                      <span className="admin-professor-card__tipo">{professorKindLabel(professor.kind)}</span>
                      {professor.adaptado ? (
                        <span className="admin-professor-card__adaptado">
                          <Accessibility size={11} />
                          {adaptiveLabel}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span className={`admin-professor-status is-${professor.status}`}>
                    {professor.status === "pending_pro" ? <Clock3 size={12} /> : professor.status === "verified" ? <BadgeCheck size={12} /> : <Ban size={12} />}
                    {statusLabel(professor.status)}
                  </span>
                </header>

                {disciplines.length ? (
                  <div className="admin-professor-card__disciplines">
                    {disciplines.map((discipline) => (
                      <span key={discipline}>{disciplineLabel(discipline)}</span>
                    ))}
                  </div>
                ) : null}

                {professor.bio ? <p className="admin-professor-card__bio">{professor.bio}</p> : null}

                <dl className="admin-professor-card__meta">
                  <div><dt>WhatsApp</dt><dd>{professor.phone || "Sin telefono"}</dd></div>
                  <div><dt>Titular</dt><dd>{owner?.display_name || "Usuario Fulbito"}</dd></div>
                  <div><dt>Alta</dt><dd>{formatAdminDate(professor.created_at)}</dd></div>
                  <div><dt>Professor Pro</dt><dd>{hasPro ? "Activo" : "Sin plan"}</dd></div>
                </dl>

                {professor.verification_note ? <p className="admin-professor-card__note">{professor.verification_note}</p> : null}

                <footer>
                  {waLink ? <a href={waLink} rel="noopener noreferrer" target="_blank"><MessageCircle size={14} />WhatsApp</a> : null}
                  {professor.instagram_url ? <a href={professor.instagram_url} rel="noopener noreferrer" target="_blank">Instagram</a> : null}
                  {professor.status !== "verified" ? (
                    <button disabled={busy} onClick={() => setStatus(professor, "verified")} type="button">
                      <CheckCircle2 size={14} />{busy ? "Guardando..." : "Verificar"}
                    </button>
                  ) : null}
                  {professor.status === "verified" ? (
                    <button className="is-danger" disabled={busy} onClick={() => setStatus(professor, "suspended")} type="button">
                      <Ban size={14} />{busy ? "Guardando..." : "Suspender"}
                    </button>
                  ) : null}
                  {professor.status === "pending_pro" || professor.status === "suspended" ? (
                    <button
                      className="is-danger"
                      disabled={busy}
                      onClick={() => {
                        // El rechazo pide el motivo antes de aplicarse: es el unico
                        // estado que le llega a la persona con una explicacion, y sin
                        // motivo seria un "no" sin nada que hacer al respecto.
                        setRejecting(professor.id);
                        setReason("");
                      }}
                      type="button"
                    >
                      <XCircle size={14} />Rechazar
                    </button>
                  ) : null}
                  {professor.status === "suspended" || professor.status === "rejected" ? (
                    <button disabled={busy} onClick={() => setStatus(professor, "pending_pro")} type="button">
                      <RotateCcw size={14} />{busy ? "Guardando..." : "Volver a revision"}
                    </button>
                  ) : null}
                </footer>

                {rejecting === professor.id ? (
                  <form
                    className="admin-professor-card__reject"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void setStatus(professor, "rejected", reason);
                    }}
                  >
                    <label>
                      <span>Motivo del rechazo (lo lee la persona)</span>
                      <textarea
                        maxLength={300}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Ej: el telefono no corresponde a la localidad de la ficha."
                        required
                        rows={3}
                        value={reason}
                      />
                    </label>
                    <div>
                      <button
                        className="is-danger"
                        disabled={busy || reason.trim().length < 5}
                        type="submit"
                      >
                        <XCircle size={14} />{busy ? "Guardando..." : "Rechazar y avisar"}
                      </button>
                      <button disabled={busy} onClick={() => setRejecting("")} type="button">
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : null}
              </article>
            );
          })}
        </section>
      ) : (
        <section className="admin-empty">
          <GraduationCap size={22} />
          <strong>{filter === "pending" ? "No hay profesores por revisar" : "Sin profesores en este filtro"}</strong>
          <span>{filter === "pending"
            ? "Cuando alguien se anote como profesor desde la app, aparece aca para verificar."
            : "Proba con otro filtro o limpia la busqueda."}</span>
        </section>
      )}

      <p className="admin-professor-footnote">
        El estado del profesor solo se cambia desde aca: los profesores no pueden autoverificarse. Al verificar se publica en el directorio de la app.
      </p>
    </main>
  );
}
