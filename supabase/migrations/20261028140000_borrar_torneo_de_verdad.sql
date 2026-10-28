-- BORRAR UN TORNEO, DE VERDAD (28/10/2026)
--
-- EL DEFECTO. `DELETE /api/tournaments/[id]` valida todo —sesion, que quien pide organice el torneo, que
-- el torneo no tenga equipos ni partidos— y despues hace:
--
--   const { error } = await supabase.from("tournaments").delete().eq("id", id);
--   if (error) return 500;
--   return NextResponse.json({ deleted: true });
--
-- Pero `tournaments` tiene RLS activo y **no tenia ninguna politica de DELETE**. Con RLS activo y sin
-- politica, Postgres no borra ninguna fila y NO devuelve error: borra cero, en silencio. El endpoint
-- respondia 200 y la pantalla escribia "El torneo se elimino." con el torneo todavia ahi. No era un
-- problema de permisos de un usuario: no se podia borrar ningun torneo, nunca, para nadie.
--
-- QUE HACE ESTA MIGRACION. Agrega la politica que faltaba, con el mismo criterio que ya usa la pantalla
-- para habilitar el boton: **quien organiza el torneo, o un administrador**. No el duenio de la cancha:
-- la politica de UPDATE (`organizers can update tournaments`) usa `can_manage_tournament`, que incluye
-- al duenio de la sede, y para BORRAR eso seria demasiado — un tercero no deberia poder eliminar el
-- torneo de otro por prestar la cancha.
--
-- LO QUE ESTA POLITICA NO HACE. No alcanza por si sola: el endpoint sigue siendo el que decide si el
-- torneo esta vacio. RLS no sabe contar equipos. Por eso el arreglo va en los dos lados, y el endpoint
-- ahora comprueba que haya borrado algo (`.select("id")` y 409 si vuelve vacio) en vez de suponerlo.
--
-- Las 14 tablas que cuelgan del torneo estan en `on delete cascade`: borrar el torneo arrastra equipos,
-- partidos, planillas y llaves, que es lo que se espera de "eliminar".

create policy "el organizador borra su torneo"
  on public.tournaments
  for delete
  to authenticated
  using (
    app_private.has_role('admin')
    or exists (
      select 1
        from public.tournaments t
       where t.id = tournaments.id
         and t.organizer_id = auth.uid()
    )
  );

comment on policy "el organizador borra su torneo" on public.tournaments is
  'Permite borrar el torneo a quien lo organiza o a un admin. Sin esta politica DELETE fallaba en silencio: 0 filas, sin error, y la API respondia "deleted: true".';
