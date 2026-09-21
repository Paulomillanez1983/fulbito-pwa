"use client";

import { photoPathInBucket, uploadPhoto } from "@/lib/photo-upload";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/**
 * Acciones del perfil de profesor.
 *
 * Viven aparte de la pantalla porque el mismo perfil se toca en dos lugares: en el alta guiada
 * y en el panel "Mi perfil". Con la logica escrita una sola vez, el limite de peso de la foto y
 * la validacion del link de Instagram no pueden quedar distintos en cada pantalla.
 */

/**
 * Las fotos de personas (jugadores y ahora tambien profes) van a `player-photos`: es un bucket
 * publico y sus politicas ya dejan que cada usuario suba, reemplace y borre lo suyo. Reusarlo
 * evita un bucket nuevo y, sobre todo, evita otro paso manual en Supabase.
 */
export const professorPhotoBucket = "player-photos";

const professorPhotoSize = { height: 512, width: 512 };
const professorPhotoBackground = "#0b1019";

/** El perfil de profesor, tal como se guarda. */
export type ProfessorDraft = {
  name: string;
  neighborhood: string;
  disciplines: string[];
  bio: string | null;
  instagramUrl: string | null;
  phone: string | null;
  photo: File | null;
};

function safeLink(value: string) {
  const url = value.trim();
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

export function readProfessorDraft(form: FormData, currentPhone: string | null) {
  const photo = form.get("photo");
  const disciplines = String(form.get("disciplines") || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return {
    name: String(form.get("name") || "").trim(),
    neighborhood: String(form.get("neighborhood") || "").trim(),
    disciplines,
    bio: String(form.get("bio") || "").trim() || null,
    instagramUrl: safeLink(String(form.get("instagramUrl") || "")),
    // El WhatsApp no se toca desde la edicion: cambiar el numero es volver a validar el perfil
    // y eso lo revisa Fulbito. Se conserva el que ya estaba.
    phone: currentPhone,
    photo: photo instanceof File && photo.size > 0 ? photo : null
  } satisfies ProfessorDraft;
}

/** Sube la foto del profe o de su club y devuelve la direccion publica. */
export async function uploadProfessorPhoto(userId: string, file: File) {
  return uploadPhoto({
    background: professorPhotoBackground,
    bucket: professorPhotoBucket,
    fallbackName: "profe",
    file,
    folder: `profesores/${userId}`,
    preset: "professor_photo",
    size: professorPhotoSize
  });
}

/**
 * Guarda los cambios del perfil.
 *
 * La foto es opcional: si no se elige una nueva, se conserva la que tenia. Y si la subida
 * falla, se guarda el resto igual y se devuelve el motivo: perder la edicion entera por una
 * imagen es el peor resultado posible (por eso el mismo criterio que en la tienda).
 */
export async function updateProfessorProfile({
  draft,
  existingPhotoUrl,
  professorId,
  userId
}: {
  draft: ProfessorDraft;
  existingPhotoUrl: string | null;
  professorId: string;
  userId: string;
}) {
  const supabase = createSupabaseBrowserClient();
  let photoUrl = existingPhotoUrl;
  let photoError: string | null = null;
  if (draft.photo) {
    try {
      photoUrl = await uploadProfessorPhoto(userId, draft.photo);
    } catch (error) {
      photoError = error instanceof Error ? error.message : "No se pudo subir la foto.";
    }
  }
  const { error } = await supabase
    .from("professors")
    .update({
      bio: draft.bio,
      disciplines: draft.disciplines,
      instagram_url: draft.instagramUrl,
      name: draft.name,
      neighborhood: draft.neighborhood,
      photo_url: photoUrl
    })
    .eq("id", professorId);
  if (error) throw error;
  return { photoError };
}

/** Saca la foto y vuelve al icono. El archivo tambien se borra: no tiene por que quedar. */
export async function removeProfessorPhoto(professor: { id: string; photo_url: string | null }) {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("professors").update({ photo_url: null }).eq("id", professor.id);
  if (error) throw error;
  const path = photoPathInBucket(professor.photo_url, professorPhotoBucket);
  if (path) await supabase.storage.from(professorPhotoBucket).remove([path]);
}

/**
 * La baja y la vuelta.
 *
 * `paused` es la baja que elige el propio profesor: el perfil sale del directorio y del mapa,
 * pero no se borra nada. Volver a publicarlo es el mismo camino al reves, y el estado lo
 * autoriza la base: la politica de la tabla no deja que el dueno se ponga cualquier cosa.
 */
export async function setProfessorStatus(professorId: string, status: "paused" | "verified") {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("professors").update({ status }).eq("id", professorId);
  if (error) throw error;
}

/** Borra el perfil y su foto. Es lo unico de esta pantalla que no se puede deshacer. */
export async function deleteProfessor(professor: { id: string; photo_url: string | null }) {
  const supabase = createSupabaseBrowserClient();
  const path = photoPathInBucket(professor.photo_url, professorPhotoBucket);
  const { error } = await supabase.from("professors").delete().eq("id", professor.id);
  if (error) throw error;
  // El archivo se borra despues: si la fila no se pudo borrar, no se pierde la foto.
  if (path) await supabase.storage.from(professorPhotoBucket).remove([path]);
}
