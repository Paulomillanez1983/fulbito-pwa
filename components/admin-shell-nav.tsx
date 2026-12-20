"use client";

import { usePathname } from "next/navigation";

import { notificationSectionNames } from "@/lib/notifications/registry";

/**
 * LA BARRA DE SECCIONES DEL PANEL
 *
 * POR QUE EXISTE
 *
 * Cada panel traia su propia barra, distinta de las otras seis, y las secciones que no
 * estaban en ninguna de esas barras colgaban de un unico enlace metido en una fila que se
 * desplazaba en horizontal. En un telefono eso equivale a que la seccion no exista: si no se
 * ve, no se entra. Profesores y Campañas tenian una sola entrada cada una, y Tiendas no
 * figuraba en esa fila.
 *
 * QUE HACE
 *
 * Muestra todas las secciones siempre, agrupadas por mundo -operacion, comercial, contenido-
 * para que lo de plata no se mezcle con lo de fichas, y marca donde estas parado.
 *
 * QUE NO HACE
 *
 * No renombra ninguna ruta. Las direcciones actuales se quedan como estan porque los avisos
 * ya derivan a ellas: cambiar una ruta sin cambiar el destino del aviso es exactamente el
 * desajuste que el contrato de destinos evita. El orden final de la especificacion
 * (/admin/operacion, /admin/comercial...) llega cuando se muevan las paginas y el contrato
 * en el mismo cambio.
 */

type SeccionDelPanel = {
  grupo: string;
  items: { href: string; label: string }[];
};

const secciones: SeccionDelPanel[] = [
  {
    grupo: "Todos los dias",
    items: [
      { href: "/admin", label: "Resumen y pagos" },
      { href: "/admin/usuarios", label: "Usuarios" }
    ]
  },
  {
    // Los nombres de los tres mundos salen del contrato de avisos, que es donde vive la
    // seccion de cada asunto: la barra y la bandeja tienen que decir lo mismo.
    grupo: notificationSectionNames.operacion,
    items: [{ href: "/admin/torneos", label: "Torneos" }]
  },
  {
    grupo: notificationSectionNames.comercial,
    items: [
      { href: "/admin/precios", label: "Precios" },
      { href: "/admin/publicidad", label: "Publicidad" },
      { href: "/admin/emails", label: "Campañas" }
    ]
  },
  {
    grupo: notificationSectionNames.contenido,
    items: [
      { href: "/admin/canchas", label: "Canchas" },
      { href: "/admin/profesores", label: "Profesores" },
      { href: "/admin/tiendas", label: "Tiendas" }
    ]
  }
];

/** La seccion activa: el inicio es exacto, el resto por prefijo. */
function esActiva(pathname: string | null, href: string) {
  const actual = pathname || "";
  if (href === "/admin") return actual === "/admin" || actual === "/admin/";
  return actual === href || actual.startsWith(href + "/");
}

export function AdminShellNav() {
  const pathname = usePathname();

  return (
    <nav className="admin-sections" aria-label="Secciones del panel">
      {secciones.map((seccion) => (
        <div className="admin-sections__grupo" key={seccion.grupo}>
          <span className="admin-sections__titulo">{seccion.grupo}</span>
          <div className="admin-sections__items">
            {seccion.items.map((item) => {
              const activa = esActiva(pathname, item.href);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={activa ? "admin-sections__item admin-sections__item--activo" : "admin-sections__item"}
                  aria-current={activa ? "page" : undefined}
                >
                  {item.label}
                </a>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
