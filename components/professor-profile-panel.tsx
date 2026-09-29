"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { BadgeCheck, Camera, Check, RotateCcw, Trash2 } from "lucide-react";
import { DeleteConfirm } from "@/components/store-edit-forms";
import {
  deleteProfessor,
  readProfessorDraft,
  removeProfessorPhoto,
  setProfessorStatus,
  updateProfessorProfile
} from "@/components/professor-actions";
import {
  disciplineLabel,
  disciplineOptions,
  normalizarTipo,
  professorInitials,
  professorPhotoUrl,
  professorStatusLabels
} from "@/lib/professors";
import type { OwnProfessor } from "@/lib/professors";

/**
 * "Mi perfil": donde el profesor arregla lo suyo sin depender de Fulbito.
 *
 * Antes, despues de anotarse, no habia nada: ni cambiar la foto, ni corregir un dato, ni darse
 * de baja. Cualquier cosa habia que pedirla por soporte. Es el mismo criterio que el panel de la
 * tienda del vendedor: uno administra lo propio.
 *
 * Tres cosas y en este orden: la foto (lo primero que mira quien busca profe), los datos, y al
 * final la salida — darse de baja o borrar el perfil —, que va ultima porque es la unica que no
 * se puede deshacer.
 */
export function ProfessorProfilePanel({
  onChanged,
  professor,
  userId
}: {
  onChanged: () => void;
  professor: OwnProfessor;
  userId: string;
}) {
  /*
   * ESTE FORMULARIO TAMBIEN SABE DE QUE TIPO DE FICHA ES.
   *
   * Estaba escrito entero para un profe particular: a un club, una escuela o una federacion le
   * preguntaba "Barrio donde das las clases", "Que ensenas" y "Para quien son tus clases". Una
   * federacion no ensena ni da clases: organiza. Las palabras cambian, los campos son los mismos.
   */
  const esInstitucion = normalizarTipo(professor.kind) !== "profe";
  const [disciplines, setDisciplines] = useState<string[]>(professor.disciplines ?? []);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);

  const photoUrl = professorPhotoUrl(professor);
  const paused = professor.status === "paused";

  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function toggleDiscipline(value: string) {
    setDisciplines((current) => current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]);
  }

  function report(text: string, isError = false) {
    setNotice(text);
    setNoticeIsError(isError);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("disciplines", disciplines.join(","));
    setPending("save");
    report("");
    try {
      const draft = readProfessorDraft(form, professor.phone);
      if (!draft.name || !draft.neighborhood || !draft.disciplines.length) {
        report("Completá nombre, barrio y al menos una disciplina.", true);
        return;
      }
      const { photoError } = await updateProfessorProfile({
        draft,
        existingPhotoUrl: professorPhotoUrl(professor),
        professorId: professor.id,
        userId
      });
      setPhoto(null);
      if (photoInput()) photoInput()!.value = "";
      report(photoError ? `Guardamos los datos, pero la foto no: ${photoError}` : "Perfil actualizado.", Boolean(photoError));
      onChanged();
    } catch (error) {
      report(error instanceof Error ? error.message : "No se pudo guardar el perfil.", true);
    } finally {
      setPending("");
    }
  }

  function photoInput() {
    return photoRef.current;
  }

  async function toggleStatus() {
    setPending("status");
    report("");
    try {
      await setProfessorStatus(professor.id, paused ? "verified" : "paused");
      report(paused ? "Listo, tu perfil vuelve a estar publicado." : "Listo, tu perfil ya no aparece en el directorio ni en el mapa.");
      onChanged();
    } catch (error) {
      report(error instanceof Error ? error.message : "No se pudo cambiar el estado del perfil.", true);
    } finally {
      setPending("");
    }
  }

  async function takePhotoOut() {
    setPending("photo");
    report("");
    try {
      await removeProfessorPhoto({ id: professor.id, photo_url: professorPhotoUrl(professor) });
      report("Sacamos la foto. Tu perfil queda con tus iniciales.");
      onChanged();
    } catch (error) {
      report(error instanceof Error ? error.message : "No se pudo sacar la foto.", true);
    } finally {
      setPending("");
    }
  }

  async function remove() {
    setPending("delete");
    report("");
    try {
      await deleteProfessor({ id: professor.id, photo_url: professorPhotoUrl(professor) });
      onChanged();
    } catch (error) {
      report(error instanceof Error ? error.message : "No se pudo borrar el perfil.", true);
      setDeleting(false);
      setPending("");
    }
  }

  if (deleting) {
    return (
      <DeleteConfirm
        detail="Se borra tu perfil y tu foto. No se puede deshacer: si mas adelante queres volver, hay que anotarse de nuevo y Fulbito lo valida otra vez."
        label={`¿Borrar el perfil de ${professor.name}?`}
        onCancel={() => setDeleting(false)}
        onConfirm={() => void remove()}
        pending={pending === "delete"}
      />
    );
  }

  return (
    <form className="professor-profile" onSubmit={save}>
      <header className="professor-profile__head">
        <span className="professor-profile__photo">
          {preview || photoUrl
            ? <img alt="" src={preview || photoUrl || ""} />
            : <b>{professorInitials(professor.name)}</b>}
        </span>
        <div>
          <strong>{professor.name}</strong>
          <small className={`professor-profile__status ${paused ? "is-paused" : "is-live"}`}>
            {paused ? <RotateCcw size={12} /> : <BadgeCheck size={12} />}
            {professorStatusLabels[professor.status] ?? professor.status}
          </small>
          <small>Tu WhatsApp y tu identidad se validan una vez: si cambian, escribinos por soporte.</small>
        </div>
      </header>

      <section className="professor-profile__photo-tools">
        <label className="professor-photo-input">
          <Camera size={16} />
          <span>{photoUrl || preview ? "Cambiar foto" : "Subir foto"}</span>
          <input
            accept="image/*"
            name="photo"
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            ref={photoRef}
            type="file"
          />
        </label>
        <small>Tu foto o la de tu club. Se ve en el directorio, en tu ficha y en el mapa. Se ajusta sola: no hace falta recortarla.</small>
        {photoUrl ? (
          <button className="is-ghost" disabled={pending === "photo"} onClick={() => void takePhotoOut()} type="button">
            <Trash2 size={14} />Sacar la foto
          </button>
        ) : null}
      </section>

      <section className="professor-profile__fields">
        <div className="store-field">
          <span>Nombre y apellido</span>
          <input defaultValue={professor.name} name="name" />
        </div>
        <div className="store-field">
          <span>{esInstitucion ? "Barrio o zona donde queda" : "Barrio donde das las clases"}</span>
          <input defaultValue={professor.neighborhood} name="neighborhood" />
        </div>
        <div className="professor-profile__disciplines">
          <span>{esInstitucion ? "Que ofrece" : "Que ensenas"}</span>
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
        </div>
        <div className="store-field">
          <span>{esInstitucion ? "Para quien es" : "Para quien son tus clases"}</span>
          <textarea defaultValue={professor.bio ?? ""} name="bio" rows={3} />
        </div>
        <div className="store-field">
          <span>Instagram (opcional)</span>
          <input defaultValue={professor.instagram_url ?? ""} name="instagramUrl" placeholder="https://instagram.com/..." />
        </div>
      </section>

      <div className="professor-profile__actions">
        <button className="professor-profile__save" disabled={pending === "save"} type="submit">
          {pending === "save" ? "Guardando..." : "Guardar cambios"}
        </button>
        <button className={paused ? "is-ghost" : "is-warn"} disabled={pending === "status"} onClick={() => void toggleStatus()} type="button">
          {paused ? <><RotateCcw size={15} />Volver a publicar</> : "Darme de baja del directorio"}
        </button>
        <button className="is-danger" onClick={() => setDeleting(true)} type="button">
          <Trash2 size={15} />Borrar mi perfil
        </button>
      </div>

      {notice ? <p className={noticeIsError ? "professor-profile__notice is-error" : "professor-profile__notice"}>{notice}</p> : null}

      <p className="professor-profile__hint">
        {paused
          ? "Mientras estas de baja, tu perfil no aparece en el directorio ni en el mapa. Tus datos quedan guardados."
          : "Darte de baja no borra nada: tu perfil deja de verse hasta que lo vuelvas a publicar."}
      </p>
    </form>
  );
}
