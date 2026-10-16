/*
  LA FICHA DEL JUGADOR SE GUARDA TAMBIEN EN SU CUENTA (16/10/2026)

  PEDIDO DEL DUENO, textual: "la ficha del jugador queda siempre en la app... para que si otro equipo lo
  invita a jugar no necesite estar cargando siempre su ficha". Y el limite que el mismo marco: la ficha
  tiene que seguir existiendo aunque el jugador salga del equipo o el equipo se borre.

  QUE HABIA. La ficha deportiva vivia SOLO en `public.team_members`, una fila por equipo: nombre, apodo,
  dorsal, puesto y foto. Esa tabla cuelga del equipo, asi que cuando el club se borra -o el jugador se va-
  las filas se van con el (`on delete cascade`), y con ellas la identidad. La proxima invitacion obligaba a
  cargar todo otra vez. El unico dato que ya vivia en la cuenta era la `favorite_position` de `profiles`.

  QUE CAMBIA. `public.profiles` ya era el lugar de la identidad de la persona: tiene `display_name`,
  `avatar_url` y `favorite_position`, y su politica de UPDATE (`users can update own profile`,
  `id = auth.uid()`) ya cubre CUALQUIER columna, asi que no hay que tocar la seguridad. Faltaban dos datos
  que son igual de personales -y no del equipo-: el apodo y el dorsal.

  POR QUE ESTOS DOS Y NO EL RESTO. El puesto ya estaba (`favorite_position`). El nombre ya estaba
  (`display_name`). La foto ya estaba (`avatar_url`). El apodo y el dorsal son los dos unicos campos que la
  persona elige en su ficha y que no tenian casa propia en su cuenta.

  `team_members` NO SE TOCA, y es una decision. Esa tabla sigue guardando la PARTICIPACION -el puesto
  aceptado en ESE equipo, el dorsal de ESA temporada, si es capitan-, que es exactamente lo que si es del
  equipo. Esta migracion AGREGA un lugar, no muda el que habia: nada de lo que hoy funciona deja de
  funcionar.

  QUE NO HACE, dicho claro. No copia los datos que ya estan en `team_members`: solo abre las columnas. El
  llenado lo hace la app al guardar la ficha (`components/arena-actions.tsx` escribe tambien en `profiles`),
  asi que el primer guardado de cada persona completa lo que le faltaba. Nadie queda con un dato inventado.

  COMPATIBILIDAD, EN LAS DOS DIRECCIONES:

    - CODIGO VIEJO CON ESTA MIGRACION APLICADA: nada. Las columnas nuevas son opcionales y nadie las lee
      de forma obligatoria.
    - CODIGO NUEVO SIN ESTA MIGRACION APLICADA: la app sigue funcionando igual. La lectura del perfil va
      con `select("*")` a proposito -pedir columnas que no existen haria fallar la consulta ENTERA, nombre
      incluido-; y la escritura manda el nombre y el puesto en un `update`, y el apodo y el dorsal en un
      SEGUNDO `update` aparte, asi que sin las columnas el unico que falla es el segundo -`PGRST204`, "Could
      not find the 'alias' column of 'profiles' in the schema cache", con HTTP 400- y la identidad ya quedo
      guardada. Se degrada, no se rompe.

  SIN RESTRICCIONES EN LAS COLUMNAS, Y ES A PROPOSITO. `team_members.alias` y `team_members.jersey_number`
  no tienen ninguna: son `text` y `integer` pelados. Poner aca un limite que alla no existe haria que el
  mismo apodo se guarde en la ficha del equipo y falle en el perfil, dejando los dos datos distintos. Si
  algun dia hace falta un limite, va en las DOS tablas a la vez y en una migracion propia.

  REVERSION (el estado previo exacto):

      alter table public.profiles drop column if exists alias;
      alter table public.profiles drop column if exists jersey_number;
*/

alter table public.profiles
  add column if not exists alias text;

alter table public.profiles
  add column if not exists jersey_number integer;
