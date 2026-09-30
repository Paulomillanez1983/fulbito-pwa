-- ============================================================================
-- LA FEDERACION CORDOBESA DE FUTBOL EN FULBITO: LA REPLICA Y SU CAMPEONATO
-- ============================================================================
--
-- QUE ES ESTO
--
-- Una carga de DATOS —no un cambio de esquema— que deja en la base la estructura real de la
-- Federacion Cordobesa de Futbol y el campeonato que empieza hoy: el Campeonato Provincial de
-- Selecciones de Ligas Sub 13 y Sub 15, del 29 de septiembre al 4 de octubre de 2026, con sede
-- central en Atletico Miramar (Miramar de Ansenuza) y subsedes en Balnearia (Sportivo Balnearia y
-- las dos canchas de Independiente), todas de la Liga Regional de Futbol de San Francisco.
--
-- POR QUE ESTOS DATOS Y NO OTROS: NADA ESTA INVENTADO
--
--   * La FCF publica 18 ligas afiliadas (el nombre esta declarado una sola vez, en `v_ligas`).
--   * El Provincial reune 16 de esas 18: no participan la Liga Regional del Departamento Roca ni
--     la Liga de Punilla.
--   * El sorteo del 7/9/2026 armo cuatro zonas de cuatro; la composicion real va en `v_zonas` y
--     termina en el `group_code` de cada inscripcion.
--   * Clasifican los dos primeros de cada zona a la Copa de Oro y los dos ultimos a la Copa de
--     Plata, asi que TODOS juegan un minimo de cuatro partidos.
--   * Reglamento: Sub 15 dos tiempos de 35 minutos; Sub 13 dos tiempos de 30; lista de buena fe de
--     18 jugadores y cuatro integrantes de cuerpo tecnico por categoria.
--
-- LAS TRES COSAS QUE ESTA REPLICA DEJA A LA VISTA
--
--   1) LAS LIGAS NO TIENEN DUENO, Y NO ES UN DESCUIDO. El indice `professors_una_por_tipo` es
--      `unique (owner_id, kind)`: una misma cuenta puede tener UNA federacion, UNA liga, UN club y
--      UNA escuela, y no mas. En la realidad cada liga es una institucion con su propia comision
--      directiva y su propia cuenta —que todavia no existe—, asi que las 18 ligas se cargan con
--      `owner_id` nulo (los nulos quedan fuera del indice) y la federacion las sigue leyendo por
--      `parent_id`, que es como las lee el panel (`app/federacion/page.tsx`).
--
--   2) UNA SELECCION ES UN EQUIPO DE LA LIGA, no de un club. Por eso cada liga participante tiene
--      sus dos equipos con `organization_id` = la liga. Es el caso que el panel de la federacion no
--      mostraba: cuando una liga tenia clubes, escondia los equipos propios.
--
--   3) LOS CLUBES DE LA LIGA DE SAN FRANCISCO VAN SIN EQUIPOS. Son las sedes reales del torneo
--      —Sportivo Balnearia, Atletico Miramar e Independiente— y no se les invento un plantel: lo
--      unico que se sabe de ellos es que prestan la cancha.
--
-- POR QUE NO HAY `create temp table` NI NINGUN OTRO DDL
--
-- Porque el editor de Supabase frena cualquier script con DDL detras de un modal ("destructive
-- operations / creates tables without enabling RLS") que hay que confirmar a mano. Aca no hace
-- falta: las tres listas son arrays de texto en el `declare` y se recorren con `for`.
--
-- POR QUE EL VEREDICTO DE LAS PRUEBAS NEGATIVAS VA EN LA GRILLA Y NO EN UN `raise notice`
--
-- Porque el SQL Editor de Supabase no dibuja los NOTICE. Un mensaje que no se ve no prueba nada.
-- El resultado se guarda con `set_config` y la ultima consulta lo lee con `current_setting`, asi
-- que sale en una grilla comun. Los `raise notice` quedan igual, de yapa.
--
-- ES IDEMPOTENTE: se puede correr dos veces. Toda insercion usa `on conflict`, y la federacion, las
-- ligas, los clubes, las selecciones y las copas se reconocen por su `slug`.
-- ============================================================================


do $$
declare
  v_fed          uuid;
  v_owner        uuid;
  v_liga_id      uuid;
  v_sf           uuid;
  v_t13          uuid;
  v_t15          uuid;
  v_ligas_ok     integer;
  v_ligas_total  integer;
  v_clubes       integer;
  v_selecciones  integer;
  v_anotados13   integer;
  v_anotados15   integer;
  v_prueba       uuid;
  i              integer;
  v_nombre       text;
  v_slug         text;
  v_localidad    text;
  v_corto        text;
  v_sigla        text;
  v_zona         text;
  v_orden        integer;
  v_cat_nombre   text;
  v_cat_num      text;
  v_cat_clave    text;
  v_cat_desde    integer;
  v_cat_hasta    integer;

  -- ---------------------------------------------------------------------------
  -- LAS 18 LIGAS AFILIADAS, EN UNA SOLA LINEA CADA UNA
  -- ---------------------------------------------------------------------------
  -- Formato: nombre oficial | slug | localidad | como se la nombra | sigla de tres o cuatro letras.
  -- Las localidades son las que el propio nombre de la liga declara; donde el nombre no la dice
  -- —Independiente, Beccar Varela, del Sur— queda "Localidad a confirmar" en vez de inventarla.
  v_ligas text[] := array[
    'Liga Bellvillense de Futbol|liga-bellvillense-de-futbol|Bell Ville|Bellvillense|BELL',
    'Liga Cordobesa de Futbol|liga-cordobesa-de-futbol|Cordoba|Cordobesa|CBA',
    'Liga Cruzdelejena de Futbol|liga-cruzdelejena-de-futbol|Cruz del Eje|Cruzdelejena|CRUZ',
    'Liga Regional de Futbol San Alberto|liga-regional-de-futbol-san-alberto|Departamento San Alberto|San Alberto|SALT',
    'Liga de Futbol de Punilla|liga-de-futbol-de-punilla|Valle de Punilla|Punilla|PUNI',
    'Liga Dolorense de Futbol|liga-dolorense-de-futbol|Villa Dolores|Dolorense|DOLO',
    'Liga Independiente de Futbol|liga-independiente-de-futbol|Localidad a confirmar|Independiente|INDE',
    'Liga Ischilin de Futbol|liga-ischilin-de-futbol|Dean Funes|Ischilin|ISCH',
    'Liga Regional de Futbol de Colon|liga-regional-de-futbol-de-colon|Departamento Colon|Colon|COLO',
    'Liga Regional de Futbol de Canals|liga-regional-de-futbol-de-canals|Canals|Canals|CANA',
    'Liga Regional de Futbol de Laboulaye|liga-regional-de-futbol-de-laboulaye|Laboulaye|Laboulaye|LABO',
    'Liga Regional de Futbol de Rio Cuarto|liga-regional-de-futbol-de-rio-cuarto|Rio Cuarto|Rio Cuarto|RIO4',
    'Liga Regional de Futbol Dr. Adrian Beccar Varela|liga-regional-de-futbol-dr-adrian-beccar-varela|Localidad a confirmar|Beccar Varela|BVAR',
    'Liga Regional de Futbol General Roca|liga-regional-de-futbol-general-roca|Departamento General Roca|General Roca|ROCA',
    'Liga Regional de Futbol de San Francisco|liga-regional-de-futbol-de-san-francisco|San Francisco|San Francisco|SFRAN',
    'Liga Regional de Futbol del Sur|liga-regional-de-futbol-del-sur|Localidad a confirmar|del Sur|SUR',
    'Liga Riotercerense de Futbol|liga-riotercerense-de-futbol|Rio Tercero|Riotercerense|RIOT',
    'Liga Villamariense de Futbol|liga-villamariense-de-futbol|Villa Maria|Villamariense|VILLA'
  ];

  -- ---------------------------------------------------------------------------
  -- EL SORTEO DEL 7/9/2026: CUATRO ZONAS DE CUATRO
  -- ---------------------------------------------------------------------------
  -- Formato: zona | orden dentro de la zona | slug de la liga. Las 16 que juegan, y ninguna mas:
  -- afuera quedan la Liga Regional del Departamento Roca y la Liga de Punilla.
  v_zonas text[] := array[
    'Zona 1|1|liga-ischilin-de-futbol',
    'Zona 1|2|liga-regional-de-futbol-de-rio-cuarto',
    'Zona 1|3|liga-villamariense-de-futbol',
    'Zona 1|4|liga-regional-de-futbol-dr-adrian-beccar-varela',
    'Zona 2|1|liga-cruzdelejena-de-futbol',
    'Zona 2|2|liga-riotercerense-de-futbol',
    'Zona 2|3|liga-bellvillense-de-futbol',
    'Zona 2|4|liga-regional-de-futbol-del-sur',
    'Zona 3|1|liga-regional-de-futbol-san-alberto',
    'Zona 3|2|liga-independiente-de-futbol',
    'Zona 3|3|liga-regional-de-futbol-de-san-francisco',
    'Zona 3|4|liga-regional-de-futbol-de-canals',
    'Zona 4|1|liga-dolorense-de-futbol',
    'Zona 4|2|liga-regional-de-futbol-de-colon',
    'Zona 4|3|liga-cordobesa-de-futbol',
    'Zona 4|4|liga-regional-de-futbol-de-laboulaye'
  ];

begin
  -- =========================================================================
  -- PASO 1. La federacion que ya existe en la cuenta del telefono
  -- =========================================================================
  -- Se la reconoce por `slug` y no por un id escrito a mano: el id cambia entre entornos y el
  -- script tiene que poder correrse sobre la copia de cualquiera.
  select p.id, p.owner_id
    into v_fed, v_owner
  from public.professors p
  where p.kind = 'federacion'
    and (
      p.slug in ('federacion-de-futbol-del-centro-de-cordoba', 'federacion-cordobesa-de-futbol')
      or p.name ilike '%federacion%cordobesa%'
    )
  order by case
             when p.slug = 'federacion-cordobesa-de-futbol' then 0
             when p.slug = 'federacion-de-futbol-del-centro-de-cordoba' then 1
             else 2
           end
  limit 1;

  if v_fed is null then
    raise exception 'No encontre la federacion de la cuenta del telefono. Corre antes: select id,name,slug,kind,owner_id from public.professors where kind = ''federacion'';';
  end if;

  update public.professors
     set name         = 'Federacion Cordobesa de Futbol',
         slug         = 'federacion-cordobesa-de-futbol',
         kind         = 'federacion',
         status       = 'verified',
         neighborhood = 'Cordoba Capital',
         disciplines  = array['futbol'],
         bio          = 'Federacion provincial: agrupa 18 ligas afiliadas y organiza los campeonatos provinciales de selecciones.'
   where id = v_fed;

  perform set_config('replica.paso1', 'Federacion ' || v_fed::text || ' del dueno ' || v_owner::text, false);
  raise notice 'PASO 1  Federacion: % (dueno %)', v_fed, v_owner;

  -- =========================================================================
  -- PASO 2. Las 18 ligas afiliadas
  -- =========================================================================
  for i in 1..array_length(v_ligas, 1) loop
    v_nombre    := split_part(v_ligas[i], '|', 1);
    v_slug      := split_part(v_ligas[i], '|', 2);
    v_localidad := split_part(v_ligas[i], '|', 3);

    insert into public.professors (owner_id, name, slug, kind, status, neighborhood, disciplines, bio, parent_id)
    values (null, v_nombre, v_slug, 'liga', 'verified', v_localidad, array['futbol'],
            'Liga afiliada a la Federacion Cordobesa de Futbol.', v_fed)
    on conflict (slug) do update
      set name         = excluded.name,
          kind         = 'liga',
          status       = 'verified',
          neighborhood = excluded.neighborhood,
          disciplines  = excluded.disciplines,
          bio          = excluded.bio,
          parent_id    = excluded.parent_id;
  end loop;

  -- Cuantas de LAS MIA estan puestas (es la cuenta que importa) y cuantas ligas tiene la federacion
  -- en total (que puede ser mas: si la cuenta ya tenia una liga de prueba, se informa y no se toca).
  select count(*) into v_ligas_ok
  from public.professors
  where parent_id = v_fed
    and kind = 'liga'
    and slug in (select trim(both from split_part(x, '|', 2)) from unnest(v_ligas) as x);

  select count(*) into v_ligas_total
  from public.professors
  where parent_id = v_fed and kind = 'liga';

  if v_ligas_ok <> 18 then
    raise exception 'Esperaba que quedaran las 18 ligas de la FCF y quedaron %.', v_ligas_ok;
  end if;

  perform set_config('replica.paso2',
    'FCF puestas: ' || v_ligas_ok::text || ' de 18. Ligas que cuelgan de la federacion en total: ' || v_ligas_total::text, false);
  raise notice 'PASO 2  Ligas de la FCF: % de 18. Total que cuelga de la federacion: %', v_ligas_ok, v_ligas_total;

  -- =========================================================================
  -- PASO 3. Las sedes: los tres clubes de la Liga de San Francisco
  -- =========================================================================
  -- Son los unicos clubes de los que esta carga tiene dato duro: son los que ponen las canchas
  -- (Atletico Miramar como sede central, Sportivo Balnearia y las dos canchas de Independiente como
  -- subsedes). No se les carga ningun equipo: no hay plantel publicado que cargar.
  select id into v_sf from public.professors where slug = 'liga-regional-de-futbol-de-san-francisco';

  if v_sf is null then
    raise exception 'No quedo la Liga Regional de Futbol de San Francisco: no puedo colgarle las sedes.';
  end if;

  for i in 1..3 loop
    v_nombre    := (array['Club Sportivo Balnearia', 'Club Atletico Miramar', 'Club Independiente de Balnearia'])[i];
    v_slug      := (array['club-sportivo-balnearia', 'club-atletico-miramar', 'club-independiente-de-balnearia'])[i];
    v_localidad := (array['Balnearia', 'Miramar de Ansenuza', 'Balnearia'])[i];

    insert into public.professors (owner_id, name, slug, kind, status, neighborhood, disciplines, bio, parent_id)
    values (null, v_nombre, v_slug, 'institucion', 'verified', v_localidad, array['futbol'],
            'Sede del Campeonato Provincial de Selecciones 2026.', v_sf)
    on conflict (slug) do update
      set name         = excluded.name,
          kind         = 'institucion',
          status       = 'verified',
          neighborhood = excluded.neighborhood,
          parent_id    = excluded.parent_id;
  end loop;

  select count(*) into v_clubes
  from public.professors
  where kind = 'institucion' and parent_id = v_sf;

  perform set_config('replica.paso3', 'Clubes (sedes) de la Liga de San Francisco: ' || v_clubes::text, false);
  raise notice 'PASO 3  Clubes (sedes) de la Liga de San Francisco: %', v_clubes;

  -- =========================================================================
  -- PASO 4. Las 36 selecciones: dos por liga, Sub 13 y Sub 15
  -- =========================================================================
  -- La banda de anos es el dato duro y sale del catalogo de la app (`lib/categories.ts`): en la
  -- temporada 2026 el Sub 13 son los nacidos en 2013 y 2014, y el Sub 15 los de 2011 y 2012. El
  -- nombre "Sub 13" es la etiqueta local de esa misma banda, y va en `category_label`.
  for i in 1..array_length(v_ligas, 1) loop
    v_slug  := split_part(v_ligas[i], '|', 2);
    v_corto := split_part(v_ligas[i], '|', 4);
    v_sigla := split_part(v_ligas[i], '|', 5);

    select id into v_liga_id from public.professors where slug = v_slug;
    if v_liga_id is null then
      raise exception 'No quedo la liga %: no puedo cargarle las selecciones.', v_slug;
    end if;

    for v_cat_nombre, v_cat_num, v_cat_clave, v_cat_desde, v_cat_hasta in
      select * from (values
        ('Sub 13', '13', 'juvenil-sub-13', 2013, 2014),
        ('Sub 15', '15', 'juvenil-sub-15', 2011, 2012)
      ) as t(nombre, num, clave, desde, hasta)
    loop
      insert into public.teams (owner_id, name, slug, short_name, organization_id,
                                gender, discipline, birth_year_from, birth_year_to, age_group_key, category_label)
      values (null,
              'Seleccion ' || v_cat_nombre || ' - ' || v_corto,
              'seleccion-' || v_cat_clave || '-' || v_slug,
              'SEL' || v_cat_num || ' ' || v_sigla,
              v_liga_id,
              'masculino', 'futbol', v_cat_desde, v_cat_hasta, v_cat_clave, v_cat_nombre)
      on conflict (slug) do update
        set name            = excluded.name,
            short_name      = excluded.short_name,
            organization_id = excluded.organization_id,
            gender          = excluded.gender,
            discipline      = excluded.discipline,
            birth_year_from = excluded.birth_year_from,
            birth_year_to   = excluded.birth_year_to,
            age_group_key   = excluded.age_group_key,
            category_label  = excluded.category_label;
    end loop;
  end loop;

  select count(*) into v_selecciones
  from public.teams t
  join public.professors l on l.id = t.organization_id
  join unnest(v_ligas) as x on l.slug = split_part(x, '|', 2);

  if v_selecciones <> 36 then
    raise exception 'Esperaba 36 selecciones (18 ligas x 2 categorias) y quedaron %.', v_selecciones;
  end if;

  perform set_config('replica.paso4', 'Selecciones cargadas: ' || v_selecciones::text || ' (18 ligas x Sub 13 y Sub 15)', false);
  raise notice 'PASO 4  Selecciones (equipos de liga): %', v_selecciones;

  -- =========================================================================
  -- PASO 5. Las dos copas: Sub 13 y Sub 15
  -- =========================================================================
  -- `copa_con_zonas` es EL modelo real de este campeonato: cuatro zonas de cuatro, clasifican los
  -- dos primeros y despues eliminacion directa. Su tamano valido para 16 equipos esta declarado en
  -- `lib/tournament-models.ts`, no escrito a mano aca.
  for i in 1..2 loop
    v_cat_nombre := (array['Sub 13', 'Sub 15'])[i];
    v_cat_clave  := (array['juvenil-sub-13', 'juvenil-sub-15'])[i];
    v_cat_desde  := (array[2013, 2011])[i];
    v_cat_hasta  := (array[2014, 2012])[i];
    v_sigla      := (array['sub-13', 'sub-15'])[i];

    insert into public.tournaments (
      organizer_id, organization_id, name, slug, format, status, field_mode, max_teams,
      registration_fee, starts_on, ends_on, playable_weekdays, playable_start_time, playable_end_time,
      schedule_notes, rules, commercial_origin, commercial_status, commercial_note,
      model_key, age_group_key, birth_year_from, birth_year_to, gender, discipline, category_label,
      allow_one_year_exception, edition_label, division_label, public_summary
    )
    values (
      v_owner, v_fed,
      'Torneo Provincial de Selecciones ' || v_cat_nombre,
      'provincial-selecciones-' || v_sigla || '-2026',
      'world_cup', 'active', '11v11', 16,
      0, date '2026-09-29', date '2026-10-04',
      array[0,2,3,4,5,6]::smallint[],
      case when i = 1 then time '09:45' else time '15:00' end, time '22:00',
      'Cuatro zonas de cuatro. Clasifican los dos primeros de cada zona a la Copa de Oro y los dos ultimos a la Copa de Plata: todos juegan un minimo de cuatro partidos. Cuartos el 2/10, semifinales el 3/10 y final el 4/10.',
      case when i = 1
           then 'Dos tiempos de 30 minutos con 10 de descanso. Lista de buena fe de 18 jugadores y cuatro integrantes de cuerpo tecnico. Provincial cardioprotegido: DEA y ambulancia en cada cancha.'
           else 'Dos tiempos de 35 minutos con 10 de descanso. Lista de buena fe de 18 jugadores y cuatro integrantes de cuerpo tecnico. Provincial cardioprotegido: DEA y ambulancia en cada cancha.'
      end,
      'admin_grant', 'active',
      'Replica de la Federacion Cordobesa de Futbol para probar el sistema de punta a punta. Corresponde al campeonato real del 29/09 al 04/10/2026.',
      'copa_con_zonas', v_cat_clave, v_cat_desde, v_cat_hasta,
      'masculino', 'futbol', v_cat_nombre,
      false,
      case when i = 1 then 'IX Campeonato Provincial' else 'XXXI Campeonato Provincial' end,
      'Selecciones de Ligas',
      'Zona 1: Ischilin, Rio Cuarto, Villamariense y Beccar Varela. Zona 2: Cruzdelejena, Riotercerense, Bellvillense y del Sur. Zona 3: San Alberto, Independiente, San Francisco y Canals. Zona 4: Dolorense, Colon, Cordobesa y Laboulaye. Sedes: Atletico Miramar (Miramar de Ansenuza), Sportivo Balnearia y las dos canchas de Independiente de Balnearia.'
    )
    on conflict (slug) do update
      set name              = excluded.name,
          organization_id   = excluded.organization_id,
          organizer_id      = excluded.organizer_id,
          format            = excluded.format,
          status            = excluded.status,
          field_mode        = excluded.field_mode,
          max_teams         = excluded.max_teams,
          starts_on         = excluded.starts_on,
          ends_on           = excluded.ends_on,
          playable_weekdays = excluded.playable_weekdays,
          schedule_notes    = excluded.schedule_notes,
          rules             = excluded.rules,
          commercial_origin = excluded.commercial_origin,
          commercial_status = excluded.commercial_status,
          commercial_note   = excluded.commercial_note,
          model_key         = excluded.model_key,
          age_group_key     = excluded.age_group_key,
          birth_year_from   = excluded.birth_year_from,
          birth_year_to     = excluded.birth_year_to,
          gender            = excluded.gender,
          discipline        = excluded.discipline,
          category_label    = excluded.category_label,
          edition_label     = excluded.edition_label,
          division_label    = excluded.division_label,
          public_summary    = excluded.public_summary;
  end loop;

  select id into v_t13 from public.tournaments where slug = 'provincial-selecciones-sub-13-2026';
  select id into v_t15 from public.tournaments where slug = 'provincial-selecciones-sub-15-2026';

  if v_t13 is null or v_t15 is null then
    raise exception 'No quedaron las dos copas (Sub 13 % / Sub 15 %).', v_t13, v_t15;
  end if;

  perform set_config('replica.paso5', 'Copas: Sub 13 ' || v_t13::text || ' / Sub 15 ' || v_t15::text, false);
  raise notice 'PASO 5  Copas: Sub 13 % / Sub 15 %', v_t13, v_t15;

  -- =========================================================================
  -- PASO 6. Las 16 selecciones de cada copa, con la zona del sorteo
  -- =========================================================================
  -- `group_code` guarda la zona real y `seed` el orden dentro de la zona. El motor puede volver a
  -- sortear cuando se le pida; hasta entonces, la copa ya muestra las zonas que se juegan.
  for i in 1..array_length(v_zonas, 1) loop
    v_zona  := split_part(v_zonas[i], '|', 1);
    v_orden := split_part(v_zonas[i], '|', 2)::integer;
    v_slug  := split_part(v_zonas[i], '|', 3);

    insert into public.tournament_teams (tournament_id, team_id, group_code, seed, status)
    select v_t13, t.id, v_zona, v_orden, 'approved'
    from public.teams t
    join public.professors l on l.id = t.organization_id
    where l.slug = v_slug and t.age_group_key = 'juvenil-sub-13'
    on conflict (tournament_id, team_id) do update
      set group_code = excluded.group_code, seed = excluded.seed, status = excluded.status;

    insert into public.tournament_teams (tournament_id, team_id, group_code, seed, status)
    select v_t15, t.id, v_zona, v_orden, 'approved'
    from public.teams t
    join public.professors l on l.id = t.organization_id
    where l.slug = v_slug and t.age_group_key = 'juvenil-sub-15'
    on conflict (tournament_id, team_id) do update
      set group_code = excluded.group_code, seed = excluded.seed, status = excluded.status;
  end loop;

  select count(*) into v_anotados13 from public.tournament_teams where tournament_id = v_t13;
  select count(*) into v_anotados15 from public.tournament_teams where tournament_id = v_t15;

  if v_anotados13 <> 16 or v_anotados15 <> 16 then
    raise exception 'Esperaba 16 inscriptos por copa y quedaron % y %.', v_anotados13, v_anotados15;
  end if;

  perform set_config('replica.paso6', 'Inscriptos: Sub 13 = ' || v_anotados13::text || ' / Sub 15 = ' || v_anotados15::text, false);
  raise notice 'PASO 6  Inscriptos: Sub 13 = % / Sub 15 = %', v_anotados13, v_anotados15;

  -- =========================================================================
  -- PRUEBA 1. La categoria: un Sub 15 no entra en la copa Sub 13
  -- =========================================================================
  -- La seleccion Sub 15 de la Liga Cordobesa (nacidos 2011 y 2012) intenta entrar en la copa Sub 13
  -- (nacidos 2013 y 2014). Son dos anos de diferencia y el organizador no habilito la excepcion de
  -- un ano: el trigger `tournament_teams_categoria` tiene que decir que no.
  select t.id into v_prueba
  from public.teams t
  join public.professors l on l.id = t.organization_id
  where l.slug = 'liga-cordobesa-de-futbol' and t.age_group_key = 'juvenil-sub-15';

  begin
    insert into public.tournament_teams (tournament_id, team_id) values (v_t13, v_prueba);
    perform set_config('replica.prueba1', 'FALLO: dejo entrar un Sub 15 en la copa Sub 13', false);
    raise notice 'PRUEBA 1 FALLO: dejo entrar un Sub 15 en la copa Sub 13.';
  exception when others then
    perform set_config('replica.prueba1', 'OK: ' || sqlerrm || ' [' || sqlstate || ']', false);
    raise notice 'PRUEBA 1 OK (categoria): % [%]', sqlerrm, sqlstate;
  end;

  -- =========================================================================
  -- PRUEBA 2. El cupo: la 17ma seleccion no entra en una copa de 16
  -- =========================================================================
  -- La copa tiene 16 lugares y los 16 estan ocupados. La seleccion Sub 13 de la Liga de Punilla es
  -- real: es una de las dos ligas afiliadas que no participan del Provincial. Que la base la rechace
  -- por cupo es exactamente lo que la dejo afuera.
  select t.id into v_prueba
  from public.teams t
  join public.professors l on l.id = t.organization_id
  where l.slug = 'liga-de-futbol-de-punilla' and t.age_group_key = 'juvenil-sub-13';

  begin
    insert into public.tournament_teams (tournament_id, team_id) values (v_t13, v_prueba);
    perform set_config('replica.prueba2', 'FALLO: entro un 17mo equipo en una copa de 16', false);
    raise notice 'PRUEBA 2 FALLO: entro un 17mo equipo en una copa de 16.';
  exception when others then
    perform set_config('replica.prueba2', 'OK: ' || sqlerrm || ' [' || sqlstate || ']', false);
    raise notice 'PRUEBA 2 OK (cupo): % [%]', sqlerrm, sqlstate;
  end;

  raise notice '=== FIN ===';
end $$;


-- ============================================================================
-- COMO QUEDO: las grillas para leer de un vistazo
-- ============================================================================
-- La primera trae los pasos y el veredicto de las dos pruebas negativas, que es lo que no se puede
-- ver en un `raise notice`.

select 'paso 1' as bloque, current_setting('replica.paso1', true) as resultado
union all select 'paso 2', current_setting('replica.paso2', true)
union all select 'paso 3', current_setting('replica.paso3', true)
union all select 'paso 4', current_setting('replica.paso4', true)
union all select 'paso 5', current_setting('replica.paso5', true)
union all select 'paso 6', current_setting('replica.paso6', true)
union all select 'PRUEBA categoria', current_setting('replica.prueba1', true)
union all select 'PRUEBA cupo', current_setting('replica.prueba2', true);

select p.name as federacion, p.slug, p.kind, p.status
from public.professors p
where p.slug = 'federacion-cordobesa-de-futbol';

select count(*) filter (where kind = 'liga') as ligas,
       count(*) filter (where kind = 'institucion') as clubes,
       count(*) filter (where kind = 'federacion') as federaciones
from public.professors;

select l.name as liga, l.slug, l.neighborhood as localidad,
       count(distinct c.id) as clubes,
       count(distinct t.id) as selecciones
from public.professors l
left join public.professors c on c.parent_id = l.id and c.kind = 'institucion'
left join public.teams t on t.organization_id = l.id
where l.parent_id = (select id from public.professors where slug = 'federacion-cordobesa-de-futbol')
  and l.kind = 'liga'
group by l.name, l.slug, l.neighborhood
order by l.name;

select t.name as copa, t.model_key, t.max_teams, t.starts_on, t.ends_on,
       t.category_label, t.birth_year_from || '-' || t.birth_year_to as banda,
       t.commercial_status, count(tt.team_id) as inscriptos
from public.tournaments t
left join public.tournament_teams tt on tt.tournament_id = t.id
where t.slug like 'provincial-selecciones-%'
group by t.id, t.name, t.model_key, t.max_teams, t.starts_on, t.ends_on,
         t.category_label, t.birth_year_from, t.birth_year_to, t.commercial_status
order by t.name;

select tt.group_code as zona, tt.seed, l.name as liga, t.name as seleccion, t.age_group_key
from public.tournament_teams tt
join public.tournaments to2 on to2.id = tt.tournament_id
join public.teams t on t.id = tt.team_id
join public.professors l on l.id = t.organization_id
where to2.slug = 'provincial-selecciones-sub-13-2026'
order by tt.group_code, tt.seed;
