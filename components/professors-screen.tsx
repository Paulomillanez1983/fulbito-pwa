"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ChevronDown, GraduationCap, MapPin, MessageCircle, Search } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { composeInternationalPhone, getPhoneCountry, southAmericanPhoneCountries } from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso } from "@/lib/venue-options";
import { FlagCountrySelect, slugify } from "@/components/payment-plan-form-utils";

type PublicProfessor = {
  id: string;
  name: string;
  neighborhood: string;
  disciplines: string[] | null;
  bio: string | null;
  phone: string | null;
  instagram_url: string | null;
};

type OwnProfessor = PublicProfessor & { status: string };

const disciplineLabels: Record<string, string> = {
  futbol: "Futbol",
  futsal: "Futsal",
  arqueros: "Arqueros",
  "preparacion-fisica": "Preparacion fisica",
  femenino: "Futbol femenino",
  infantil: "Escuelita"
};

const disciplineOptions = Object.keys(disciplineLabels);

function disciplineLabel(value: string) {
  return disciplineLabels[value] ?? value;
}

function whatsappLink(phone: string | null, professorName: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola ${professorName}, te escribo desde Fulbito por las clases.`)}`;
}

function ProfessorCard({ professor }: { professor: PublicProfessor }) {
  const disciplines = (professor.disciplines ?? []).filter(Boolean);
  const link = whatsappLink(professor.phone, professor.name);
  return (
    <article className="professor-card">
      <header>
        <span className="professor-card__avatar"><GraduationCap size={20} /></span>
        <div>
          <strong>{professor.name}</strong>
          <small><MapPin size={13} />{professor.neighborhood}</small>
        </div>
      </header>
      {disciplines.length ? (
        <div className="professor-card__disciplines">
          {disciplines.map((discipline) => <span key={discipline}>{disciplineLabel(discipline)}</span>)}
        </div>
      ) : null}
      {professor.bio ? <p>{professor.bio}</p> : null}
      <footer>
        {link ? (
          <a href={link} rel="noopener noreferrer" target="_blank">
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
    <section className={`professor-register-panel ${open ? "is-open" : "is-collapsed"}`}>
      <button aria-expanded={open} onClick={onToggle} type="button">
        <span>
          <GraduationCap size={18} />
          Anotarme como profesor
        </span>
        <ChevronDown className={open ? "is-open" : ""} size={18} />
      </button>
      {open ? children : (
        <div className="professor-register-panel__preview">
          <p>Publica tu perfil de profesor gratis. Fulbito valida los datos y te habilita para crear torneos sin pagar.</p>
          <ol>
            <li><b>1</b><span>Nombre, barrio y WhatsApp</span></li>
            <li><b>2</b><span>Disciplinas que ensenas</span></li>
            <li><b>3</b><span>Validacion de Fulbito</span></li>
          </ol>
        </div>
      )}
    </section>
  );
}

function ProfessorRegisterForm({ onRegistered, userId }: { onRegistered: () => void; userId: string }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [disciplines, setDisciplines] = useState<string[]>(["futbol"]);
  const [phoneCountryIso, setPhoneCountryIso] = useState<SouthAmericanPhoneCountryIso>(southAmericanPhoneCountries[0].iso);
  const [name, setName] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [phoneNational, setPhoneNational] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [bio, setBio] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  const selectedPhoneCountry = getPhoneCountry(phoneCountryIso);
  const formReady = Boolean(name.trim() && neighborhood.trim() && phoneNational.trim() && disciplines.length);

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
      const { error: professorError } = await supabase
        .from("professors")
        .insert({
          owner_id: userId,
          name: name.trim(),
          slug: `${slugify(name.trim())}-${Date.now().toString(36)}`,
          neighborhood: neighborhood.trim(),
          disciplines,
          bio: bio.trim() || null,
          phone: composeInternationalPhone(phoneCountryIso, phoneNational),
          phone_country_iso: phoneCountryIso,
          phone_country_code: selectedPhoneCountry.dialCode,
          phone_national: phoneNational.trim(),
          instagram_url: instagramUrl.trim() || null,
          status: "pending_pro"
        });
      if (professorError) throw professorError;

      // El alta suma el rol de profesor a la cuenta. Si ya lo tenia, no es un error.
      const { error: roleError } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role: "professor" });
      if (roleError && roleError.code !== "23505") throw roleError;

      setDone(true);
      setMessage("Listo. Tu perfil quedo en revision: Fulbito lo valida y lo publica en el directorio.");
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
        <span>Fulbito valida el WhatsApp y publica tu perfil en el directorio. Te avisamos cuando este activo.</span>
      </div>
    );
  }

  return (
    <form className="creator-form" onSubmit={submit}>
      <input onChange={(event) => setName(event.target.value)} placeholder="Nombre y apellido del profesor" required value={name} />
      <input onChange={(event) => setNeighborhood(event.target.value)} placeholder="Barrio donde das las clases" required value={neighborhood} />
      <div className="venue-phone-input">
        <FlagCountrySelect name="phoneCountryIso" onChange={setPhoneCountryIso} value={phoneCountryIso} />
        <input
          inputMode="tel"
          onChange={(event) => setPhoneNational(event.target.value)}
          placeholder={`WhatsApp ${selectedPhoneCountry.placeholder}`}
          required
          value={phoneNational}
        />
        <small>Fulbito guarda {selectedPhoneCountry.dialCode} automaticamente.</small>
      </div>
      <section className="venue-surface-panel venue-surface-panel--compact" aria-label="Disciplinas del profesor">
        <span>Disciplinas que ensenas</span>
        <div className="venue-surface-options">
          {disciplineOptions.map((option) => (
            <button
              aria-pressed={disciplines.includes(option)}
              className={disciplines.includes(option) ? "is-active" : ""}
              key={option}
              onClick={() => toggleDiscipline(option)}
              type="button"
            >
              <strong>{disciplineLabel(option)}</strong>
            </button>
          ))}
        </div>
      </section>
      <input onChange={(event) => setInstagramUrl(event.target.value)} placeholder="Instagram del profesor (opcional)" value={instagramUrl} />
      <input onChange={(event) => setBio(event.target.value)} placeholder="Que ensenas, para quien y donde (opcional)" value={bio} />
      <button className="professor-register-submit" disabled={!formReady || pending} type="submit">
        {pending ? "Enviando..." : "Publicar mi perfil de profesor"}
      </button>
      {message ? <p className="professor-register-message">{message}</p> : null}
    </form>
  );
}

export function ProfessorsScreen({ userId = null }: { userId?: string | null }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [professors, setProfessors] = useState<PublicProfessor[]>([]);
  const [ownProfessors, setOwnProfessors] = useState<OwnProfessor[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState("");
  const [showForm, setShowForm] = useState(false);

  async function loadProfessors() {
    const { data: rows, error } = await supabase
      .from("professors")
      .select("id,name,neighborhood,disciplines,bio,phone,instagram_url")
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

  useEffect(() => {
    if (!userId) {
      setOwnProfessors([]);
      return;
    }
    let active = true;
    supabase
      .from("professors")
      .select("id,name,neighborhood,disciplines,bio,phone,instagram_url,status")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false })
      .then(({ data: rows, error }) => {
        if (!active || error || !rows) return;
        setOwnProfessors(rows as OwnProfessor[]);
      });
    return () => {
      active = false;
    };
  }, [userId, supabase]);

  const pendingOwn = ownProfessors.filter((professor) => professor.status !== "verified");

  const filtered = professors.filter((professor) => {
    const matchesDiscipline = !disciplineFilter || (professor.disciplines ?? []).includes(disciplineFilter);
    if (!matchesDiscipline) return false;
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return professor.name.toLowerCase().includes(needle) || professor.neighborhood.toLowerCase().includes(needle);
  });

  return (
    <div className="professors-screen-flow">
      <section className="professors-hero" aria-label="Profesores">
        <span><GraduationCap size={20} />Profesores</span>
        <strong>Clases y torneos con tu propio circuito</strong>
        <p>Los profesores se anotan gratis. Con Professor Pro activo crean torneos sin pagar, igual que una cancha PRO.</p>
      </section>

      {pendingOwn.length ? (
        <section className="professors-own-status" aria-label="Tus perfiles en revision">
          {pendingOwn.map((professor) => (
            <div key={professor.id}>
              <strong>{professor.name}</strong>
              <small>En revision: Fulbito valida el perfil antes de publicarlo.</small>
            </div>
          ))}
        </section>
      ) : null}

      <ProfessorsRegisterPanel onToggle={() => setShowForm((current) => !current)} open={showForm}>
        {userId ? (
          <ProfessorRegisterForm onRegistered={loadProfessors} userId={userId} />
        ) : (
          <p className="professor-register-message">Entra con tu cuenta de Google para anotarte como profesor.</p>
        )}
      </ProfessorsRegisterPanel>

      <section className="professors-directory" aria-label="Directorio de profesores">
        <div className="professors-directory__filters">
          <label className="professors-search">
            <Search size={15} />
            <input onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o barrio" value={query} />
          </label>
          <select onChange={(event) => setDisciplineFilter(event.target.value)} value={disciplineFilter}>
            <option value="">Todas las disciplinas</option>
            {disciplineOptions.map((option) => (
              <option key={option} value={option}>{disciplineLabel(option)}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <p className="professors-directory__state">Buscando profesores...</p>
        ) : filtered.length ? (
          <div className="professor-grid">
            {filtered.map((professor) => <ProfessorCard key={professor.id} professor={professor} />)}
          </div>
        ) : (
          <section className="empty-arena-state">
            <span><GraduationCap /></span>
            <div>
              <strong>{professors.length ? "Ningun profesor coincide con el filtro" : "Todavia no hay profesores publicados"}</strong>
              <p>{professors.length
                ? "Proba con otro barrio o cambia la disciplina."
                : "Anotate como profesor y apareces en el directorio cuando Fulbito valide tu perfil."}</p>
            </div>
          </section>
        )}
      </section>
    </div>
  );
}
