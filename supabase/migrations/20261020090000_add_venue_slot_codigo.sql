/* CODIGO DE REFERENCIA DEL TURNO (20/10/2026)
   Sin codigo, confirmar depende de la memoria: el jugador dice "el que te pedi recien" y el dueno
   tiene tres pedidos parecidos el mismo dia. Un codigo de 4 caracteres resuelve el cruce y sirve
   de comprobante cuando el jugador llega a la cancha. */

alter table public.venue_slots
  add column if not exists codigo text;

/* Backfill determinista para filas viejas: 4 caracteres derivados del id, sin O/0 ni I/1. */
update public.venue_slots
set codigo = upper(substr(translate(md5(id::text), '01il', 'ZQRT'), 1, 4))
where codigo is null;

/* Un codigo no se repite dentro de la misma cancha. */
create unique index if not exists venue_slots_codigo_unico
  on public.venue_slots (venue_id, codigo)
  where codigo is not null;
