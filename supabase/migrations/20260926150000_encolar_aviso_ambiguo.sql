-- ENCOLAR UN AVISO DEJO DE FUNCIONAR: DOS FIRMAS PARA EL MISMO NOMBRE
--
-- EL SINTOMA
--
-- Guardar una cancha falla con un error que no dice nada util y no depende de los datos:
--   function app_private.encolar_aviso(...) is not unique
-- El trigger que avisa "se creo una cancha" llama a esa funcion, y la llamada no se puede
-- resolver. No es un problema de la cancha: es de la funcion.
--
-- LA CAUSA
--
-- La funcion se define tres veces, y dos de esas definiciones NO son la misma funcion:
--   20260925030000 -> 10 parametros (sin target_group_key)
--   20260925060000 -> 11 parametros (agrega target_group_key text default null)
--   20260925080000 -> la misma firma de 11, asi que esta si la reemplaza
--
-- En Postgres, `create or replace` reemplaza solo si la FIRMA es identica. Al agregar el
-- parametro 11 CON VALOR POR DEFECTO, la segunda definicion no reemplazo a la primera: creo
-- una sobrecarga. Y como el parametro nuevo es opcional, una llamada con 10 argumentos encaja
-- en LAS DOS. Postgres no puede elegir y responde "is not unique".
--
-- Vale decirlo derecho porque el comentario de 20260925060000 afirma lo contrario: dice que
-- agregar el parametro al final "con valor por defecto" deja funcionando las llamadas que ya
-- existen. Es exactamente al reves. Un parametro nuevo con default no es compatible hacia
-- atras si el nombre ya existia: es la forma mas facil de crear una ambiguedad, porque las
-- llamadas viejas siguen siendo validas para las dos firmas.
--
-- EL ARREGLO
--
-- Se borra la definicion vieja. Queda la de 11 parametros y las llamadas de 10 argumentos
-- resuelven por el default, que es lo que se buscaba desde el principio.
--
-- Si la de 10 no existiera, el `if exists` lo tolera y la migracion no rompe.

drop function if exists app_private.encolar_aviso(
  uuid, text, text, text, text, text, text, text, jsonb, text
);

comment on function app_private.encolar_aviso(
  uuid, text, text, text, text, text, text, text, jsonb, text, text
) is
  'Encola un aviso para una persona. Firma unica a proposito: agregar parametros con default bajo el mismo nombre crea sobrecargas ambiguas y rompe todas las llamadas que ya existian.';
