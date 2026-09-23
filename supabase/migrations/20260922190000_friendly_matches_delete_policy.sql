-- Borrar un amistoso.
--
-- Lo pidio el dueno del canal: un partido cargado por error (o uno de prueba) no tiene que quedar para
-- siempre ocupando la pantalla.
--
-- Ojo con esto: la tabla ya tenia permisos de lectura, alta y edicion, pero NUNCA de borrado. Sin esta
-- politica, el boton "Eliminar amistoso" no borra nada: la base ignora la orden en silencio y el partido
-- sigue ahi. Con esta politica, borra de verdad quien lo creo (y nadie mas).
create policy "quien lo creo puede borrar su amistoso"
on public.friendly_matches for delete
using (created_by = auth.uid());
