import type { AppRole } from "@/lib/types";

/**
 * Link de entrada con Google que vuelve a un destino concreto de la app.
 *
 * Vive en `lib` y no dentro de una pantalla porque lo usan tres lugares distintos: la portada
 * del servidor, el arranque de la app y el corte de Tiendas para quien todavia no entro. Antes
 * estaba escrito a mano en la portada; con tres copias, cambiar el parametro de una sola dejaba
 * a las otras dos entrando sin rol.
 *
 * `next` lo sanea `/auth/start` con `sanitizeInternalNext`, asi que un destino armado por el
 * usuario no puede sacar a nadie del sitio.
 *
 * Sin Supabase configurado (`configured = false`) no hay proveedor: se devuelve el destino
 * directo para que la app siga siendo navegable en modo demostracion.
 */
export function googleEntryHref(role: AppRole, next: string, configured: boolean) {
  if (!configured) return next;
  const params = new URLSearchParams({ role, next });
  return `/auth/start?${params.toString()}`;
}
