import "../globals.css";
import "../ui-modern.css";
import "./admin-shell.css";
import type { ReactNode } from "react";

import { AdminShellNav } from "@/components/admin-shell-nav";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { guionDeArranqueDeDensidad } from "@/lib/densidad";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types";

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
export default async function AdminLayout({ children }: { children: ReactNode }) {
  /*
   * LA BARRA SOLO SE LE DIBUJA A UN ADMIN DE VERDAD (14/10/2026)
   *
   * Antes se dibujaba siempre, para cualquiera. Medido con `curl` sobre `/admin` sin sesion: el HTML
   * traia los diez nombres de seccion del panel ("Resumen y pagos", "Torneos", "Precios",
   * "Publicidad", "Campañas", "Canchas", "Profesores", "Tiendas", y los tres mundos). Cada seccion ya
   * estaba cerrada por su cuenta, asi que no se filtraba ningun dato: lo que se filtraba era EL MAPA
   * de lo que hay. Un panel es privado o no es privado.
   *
   * Sin sesion -o sin Supabase configurado, que es como corre el e2e- no se dibuja ni la barra. Se
   * usa la MISMA comprobacion que la pagina (`hasAllowedAdminAccess`), para que la barra y el
   * contenido nunca digan cosas distintas: si un dia cambia quien es admin, cambia en un solo lugar.
   *
   * Esto vuelve dinamica toda la seccion `/admin`, que es lo que corresponde: el panel no se cachea.
   */
  const env = getSupabaseEnv();
  const supabase = env.configured ? await createSupabaseServerClient() : null;

  let esAdmin = false;
  if (supabase) {
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (user) {
      const { data: rolesData } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
      const roles = ((rolesData ?? []).map((item) => item.role) as AppRole[]) || [];
      esAdmin = hasAllowedAdminAccess(roles, user.email);
    }
  }

  return (
    <div className="admin-layout">
      {/* La densidad elegida se aplica antes del primer pintado. Sin esto, la pagina aparece en
          el modo neutro y salta al elegido cada vez que se entra al panel. El guion se arma desde
          `lib/densidad.ts`, asi que la clave y los valores validos estan en un solo lugar. */}
      <script dangerouslySetInnerHTML={{ __html: guionDeArranqueDeDensidad() }} />
      {esAdmin ? <AdminShellNav /> : null}
      <div className="admin-layout__contenido">{children}</div>
    </div>
  );
}
