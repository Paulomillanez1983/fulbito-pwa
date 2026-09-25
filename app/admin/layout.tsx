import "../globals.css";
import "./admin-shell.css";
import type { ReactNode } from "react";

import { AdminShellNav } from "@/components/admin-shell-nav";

/**
 * EL ENVASE DEL PANEL
 *
 * Antes este archivo era `return children`: cada panel se dibujaba solo, con su propia barra
 * distinta de las otras seis y sin nada en comun entre secciones. Con la barra en un solo
 * lugar, todas las secciones se ven siempre y el administrador sabe donde esta parado.
 *
 * Las paginas siguen siendo las mismas y con las mismas direcciones: el envase suma, no
 * reemplaza. Cambiar una ruta aca sin cambiar el destino del aviso que la usa es exactamente
 * el desajuste que el contrato de destinos evita.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="admin-layout">
      <AdminShellNav />
      <div className="admin-layout__contenido">{children}</div>
    </div>
  );
}
