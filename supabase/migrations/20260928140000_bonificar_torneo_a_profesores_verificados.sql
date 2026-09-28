-- BONIFICACION DEL BENEFICIO DE TORNEO PARA PROFESORES VERIFICADOS.
--
-- QUE PASA HOY (verificado en produccion)
--
-- Un profe verificado entra a "Crear nuevo torneo" y la app le ofrece pagar $29.999 por el Torneo
-- Pro. Y en toda la base hay CERO beneficios `professor_pro`: nunca se le otorgo a nadie.
--
-- El mecanismo existe y esta bien hecho: hay un plan `professor_pro` a $0, una funcion
-- `app_private.has_active_professor_pro`, una politica de INSERT para torneos con origen
-- `professor_pro_included`, y hasta el enum de origen comercial. Lo que NO existe es nada que lo
-- otorgue: el beneficio solo se creaba si el profe pedia el plan y un admin lo aprobaba, y nunca
-- paso. O sea: el producto promete "podes crear torneos sin pagar" y no hay camino para llegar.
--
-- LA DECISION: BONIFICADO, NO GRATIS
--
-- Es lo que corresponde por dos razones.
--
-- 1) De producto. El estudio de mercado mostro que el competidor real de una liga de barrio NO es
--    otra app: es WhatsApp y una planilla de calculo. Hoy nadie en este publico paga por gestionar
--    un torneo. Entonces lo gratis es el PISO del mercado, no una concesion que haya que justificar.
--    Y como el piso es gratis, la unica forma de cobrar despues sin romper la confianza es que hoy
--    diga BONIFICADO: un beneficio otorgado, con fecha, que manana se puede dejar de otorgar.
--
-- 2) De arquitectura. Un derecho adquirido ("los profes no pagan nunca") es imposible de revertir
--    sin quedar mal. Una bonificacion con vencimiento es lo mismo para el usuario hoy y es cobrable
--    manana, sin migrar datos ni avisarle a nadie que le cambiamos las reglas.
--
-- POR QUE CON VENCIMIENTO
--
-- El beneficio se otorga por 12 meses. Es una ventana de fundador, no una perpetuidad: cuando
-- termine, el profe sigue teniendo su perfil verificado y su historial, y la app puede empezar a
-- cobrar. La fecha queda visible en el propio beneficio, asi que la decision se puede revisar con el
-- dato a la vista en vez de discutirla de memoria.

begin;

-- ---------------------------------------------------------------------------
-- 1. Otorgar el beneficio a los profesores que YA estan verificados
-- ---------------------------------------------------------------------------
-- Idempotente por la restriccion unica (owner_id, plan_code, target_type, target_id): correr esta
-- migracion dos veces no duplica nada ni pisa un beneficio existente con otro vencimiento.

insert into public.account_entitlements (owner_id, plan_code, target_type, target_id, starts_at, expires_at)
select p.owner_id, 'professor_pro'::public.billing_plan_code, 'professor', p.id, now(), now() + interval '12 months'
from public.professors p
where p.status = 'verified'
  and p.owner_id is not null
on conflict (owner_id, plan_code, target_type, target_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Que los proximos profesores verificados lo reciban solos
-- ---------------------------------------------------------------------------
-- Sin esto, el arreglo vale solo para los profesores que ya existian y el proximo verificarse vuelve
-- a quedar sin beneficio: el mismo agujero, una semana despues.

create or replace function app_private.bonificar_professor_pro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Solo cuando el perfil esta verificado y tiene dueño. Un perfil sin dueño no puede tener
  -- beneficios: no hay a quien cobrarle ni a quien avisarle.
  if new.status <> 'verified' or new.owner_id is null then
    return new;
  end if;

  insert into public.account_entitlements (owner_id, plan_code, target_type, target_id, starts_at, expires_at)
  values (new.owner_id, 'professor_pro'::public.billing_plan_code, 'professor', new.id, now(), now() + interval '12 months')
  on conflict (owner_id, plan_code, target_type, target_id) do nothing;

  return new;
end $$;

drop trigger if exists professors_bonificar_professor_pro on public.professors;
create trigger professors_bonificar_professor_pro
  after insert or update of status on public.professors
  for each row
  execute function app_private.bonificar_professor_pro();

commit;
