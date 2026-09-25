-- Cuarentena del proveedor de correo.
--
-- POR QUE EXISTE
-- El envio salio durante años por Gmail y ahora sale por un proveedor
-- transaccional con el dominio propio. Ese proveedor tiene tope de envio, y
-- tambien puede quedar desvinculado o desverificado.
--
-- Sin memoria de que fallo pasan dos cosas malas:
--  1. Cada aviso paga la espera del proveedor antes de caer al respaldo, aunque
--     ya sepamos que esta roto.
--  2. Nadie vuelve a intentar el camino rapido cuando el cupo se renueva, asi
--     que el respaldo se queda pegado para siempre.
--
-- QUE GUARDA
-- Una sola fila: hasta cuando esta en cuarentena, por que fallo y cuantas veces
-- seguidas. El codigo la lee antes de mandar. Cuando el proveedor responde bien
-- otra vez, la cuarentena se limpia sola.

create table if not exists public.email_provider_state (
  id text primary key,
  quarantined_until timestamptz,
  consecutive_failures integer not null default 0,
  last_error text,
  last_checked_at timestamptz,
  updated_at timestamptz not null default now()
);

comment on table public.email_provider_state is
  'Estado del proveedor de correo: cuarentena, motivo y fallas seguidas. Una sola fila (id = provider).';

-- Solo el servidor la toca: RLS encendido y sin politicas. El service role las saltea,
-- el navegador no puede leerla ni escribirla.
alter table public.email_provider_state enable row level security;

insert into public.email_provider_state (id)
values ('provider')
on conflict (id) do nothing;
