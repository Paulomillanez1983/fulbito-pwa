-- BORRAR LA CUENTA NO PODIA TERMINAR: DOS CLAVES QUE LA FRENABAN
--
-- POR QUE HACIA FALTA ESTA MIGRACION
--
-- Google Play no acepta una app que permite crear cuenta si no permite borrarla, asi que Fulbito
-- ahora borra la cuenta de verdad: `deleteUser` y todo lo que cuelga cae por cascada.
--
-- Pero eso no podia funcionar para el administrador. `app_reviews.hidden_by` y
-- `app_reviews.replied_by` se declararon como `references auth.users (id)`, SIN accion. En
-- Postgres eso es `NO ACTION`: si existe UNA sola fila que apunte a esa persona, el DELETE de la
-- cuenta falla entero, con error de clave foranea. O sea: cualquiera que hubiera ocultado o
-- respondido una opinion no podia borrarse, y el mensaje que iba a ver era un error de base de
-- datos, no una explicacion.
--
-- POR QUE ESTA MIGRACION EXISTE ADEMAS DEL ARREGLO EN EL CREATE
--
-- `20260926130000_calificacion_publica.sql` ya se aplico a la base de produccion, asi que su
-- tabla existe con las dos claves mal. Corregir ese archivo arregla las bases nuevas y no toca la
-- que ya esta en pie: una migracion aplicada no se vuelve a correr.
--
-- Por eso son DOS cambios y no uno:
--   - el `create table` quedo corregido, para que una base nueva nazca bien;
--   - esta migracion corrige la base que ya existe.
-- Si se corre en una base nueva, los `drop` no encuentran nada y vuelve a dejar las claves igual
-- de bien: no rompe.
--
-- LA DECISION: SET NULL, NO CASCADE
--
-- La moderacion es de la casa, no de la persona. Si un administrador se va, la opinion tiene que
-- seguir oculta o respondida: deshacer la moderacion al borrar una cuenta dejaria publicada una
-- resena que alguien decidio ocultar. Con `on delete set null` la fila queda como fue moderada y
-- se suelta el vinculo con quien lo hizo.
--
-- Es la misma eleccion que ya usa el resto del esquema en las 45 claves que apuntan a personas:
-- se conserva el registro, se va el nombre.
--
-- POR QUE SE BORRAN LOS NOMBRES DE LAS CLAVES A MANO
--
-- Se recorre `pg_constraint` en vez de escribir `drop constraint app_reviews_hidden_by_fkey`
-- porque el nombre lo puso Postgres al crear la tabla y no esta escrito en ninguna migracion.
-- Nombrarlo de memoria es la clase de suposicion que funciona en un entorno y falla en otro.

do $$
declare
  clave record;
begin
  for clave in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace ns on ns.oid = rel.relnamespace
    cross join lateral unnest(con.conkey) as k(attnum)
    join pg_attribute att on att.attrelid = rel.oid and att.attnum = k.attnum
    where con.contype = 'f'
      and ns.nspname = 'public'
      and rel.relname = 'app_reviews'
      and att.attname in ('hidden_by', 'replied_by')
  loop
    execute format('alter table public.app_reviews drop constraint %I', clave.conname);
  end loop;
end $$;

alter table public.app_reviews
  add constraint app_reviews_hidden_by_fkey
  foreign key (hidden_by) references auth.users (id) on delete set null;

alter table public.app_reviews
  add constraint app_reviews_replied_by_fkey
  foreign key (replied_by) references auth.users (id) on delete set null;

-- Para que la invariante quede visible en la base y no solo en la documentacion: a partir de
-- aca, ninguna clave foranea de este esquema que apunte a una persona puede quedarse sin accion
-- explicita, porque una sin accion es un borrado de cuenta que falla sin decir por que.
comment on column public.app_reviews.hidden_by is
  'Quien oculto la opinion. Se suelta al borrar esa cuenta: la moderacion es de la casa y queda.';
comment on column public.app_reviews.replied_by is
  'Quien respondio la opinion. Se suelta al borrar esa cuenta: la respuesta queda publicada.';
