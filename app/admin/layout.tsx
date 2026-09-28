import "../globals.css";
import "../ui-modern.css";
import "./admin-shell.css";
import type { ReactNode } from "react";

import { AdminShellNav } from "@/components/admin-shell-nav";
import { guionDeArranqueDeDensidad } from "@/lib/densidad";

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
      {/* La densidad elegida se aplica antes del primer pintado. Sin esto, la pagina aparece en
          el modo neutro y salta al elegido cada vez que se entra al panel. El guion se arma desde
          `lib/densidad.ts`, asi que la clave y los valores validos estan en un solo lugar. */}
      <script dangerouslySetInnerHTML={{ __html: guionDeArranqueDeDensidad() }} />
      <AdminShellNav />
      <div className="admin-layout__contenido">{children}</div>
    </div>
  );
}
