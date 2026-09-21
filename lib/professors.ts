/**
 * Perfil del profesor: tipos, etiquetas y ayudas compartidas.
 *
 * Vive en `lib` y no dentro de la pantalla porque ahora lo usan tres lugares: el directorio, el
 * panel "Mi perfil" del propio profesor y el mapa. Antes todo esto estaba escrito adentro de
 * `professors-screen.tsx` y cualquier cambio habia que hacerlo dos veces.
 */

export type PublicProfessor = {
  id: string;
  slug?: string | null;
  name: string;
  neighborhood: string;
  disciplines: string[] | null;
  bio: string | null;
  phone: string | null;
  instagram_url: string | null;
  photo_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type OwnProfessor = PublicProfessor & { status: string };

/**
 * Etiquetas del estado. `paused` es la baja que elige el propio profesor: no es una sancion,
 * y por eso se dice distinto que `suspended` (esa la decide Fulbito).
 */
export const professorStatusLabels: Record<string, string> = {
  pending_pro: "En revisión",
  verified: "Publicado",
  paused: "Dado de baja",
  suspended: "Suspendido por Fulbito"
};

const disciplineLabels: Record<string, string> = {
  futbol: "Futbol",
  futsal: "Futsal",
  arqueros: "Arqueros",
  "preparacion-fisica": "Preparacion fisica",
  femenino: "Futbol femenino",
  infantil: "Escuelita"
};

export const disciplineOptions = Object.keys(disciplineLabels);

export function disciplineLabel(value: string) {
  return disciplineLabels[value] ?? value;
}

/**
 * La foto, solo si es una direccion http(s).
 *
 * Es la unica defensa que hace falta porque la sube el propio profesor a nuestro Storage: si
 * llegara a guardarse algo raro (un `javascript:`, por ejemplo), no se dibuja y la tarjeta cae
 * al icono. Una imagen rota se ve peor que un perfil sin foto.
 */
export function professorPhotoUrl(professor: Pick<PublicProfessor, "photo_url">) {
  const url = (professor.photo_url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) return null;
  return url;
}

/** Iniciales para el recuadro cuando todavia no hay foto. */
export function professorInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase() || "P";
}

/**
 * Los que se pueden ubicar en el mapa.
 *
 * Solo los publicados y con coordenadas: el que no marco donde da las clases aparece en el
 * directorio pero no tiene punto que dibujar, y el que esta dado de baja no tiene por que
 * seguir apareciendo en el mapa.
 */
export function professorsWithLocation<T extends Pick<PublicProfessor, "latitude" | "longitude">>(professors: T[]) {
  return professors.filter(
    (professor): professor is T & { latitude: number; longitude: number } =>
      typeof professor.latitude === "number" && typeof professor.longitude === "number"
  );
}

/** Enlace de WhatsApp con el mensaje ya escrito, para no dejar al que consulta en un chat vacio. */
export function professorWhatsAppLink(phone: string | null, professorName: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola ${professorName}, te escribo desde Fulbito por las clases.`)}`;
}
