# El tope de peso de las pantallas grandes

## La regla tecnica

`components/arena-experience.tsx` no puede pasar de **270.000 bytes**. Lo vigilan trece pruebas de
`tests/security/`, todas con el mismo limite escrito (`< 270000`), en archivos distintos y por razones
distintas: el peso de la pantalla se paga en cada visita, y una pantalla que crece de a poco termina siendo
imposible de leer. La direccion correcta es **que baje**.

## La instruccion del dueño, 07/10/2026

> "Para no superar los 270.000, vas a crear otro archivo y lo vas a exportar a Arena Experiencia TSX para
> que no te limites en la creacion de las innovaciones que te estoy solicitando y mas alla de las que te
> estoy solicitando: la que vos creas conveniente para la experiencia del usuario y para la que vos creas
> conveniente para la interfaz que va a usar el usuario. No te limites."

Traducido a una regla de trabajo:

1. **El tope no es un motivo para recortar una idea.** Si una mejora no entra en el archivo grande, no se
   achica la idea: se muda a su propio archivo y se importa. La pantalla grande sigue bajando de peso y la
   funcion crece igual.
2. **Se espera iniciativa.** No solo lo pedido: tambien lo que mejore la experiencia de quien usa la app y
   la interfaz que ve, con criterio propio.
3. **Lo unico que no se negocia es no romper.** Toda pieza nueva entra con su prueba, y las suites
   completas tienen que quedar en verde antes de desplegar.

## Como se hace, en concreto

- **Una pieza por archivo.** Los componentes van en `components/` o `components/torneo/` (por ejemplo
  `agenda-del-inicio.tsx`, `friendly-replay.tsx`, `tarjetas-de-partido.tsx`) y se importan con `import` en
  `arena-experience.tsx`. El estado se pasa por props; la dependencia va en una sola direccion, nunca desde
  la pieza hacia la pantalla grande.
- **La logica, aparte y pura.** Toda regla -ordenar, filtrar, decidir- vive en `lib/` como funcion pura:
  entra dato, sale dato, sin React y sin base. Eso permite probarla con `node --test` sin navegador.
- **Import relativo con extension en `lib/`.** Las piezas que se leen con `node --test` importan a sus
  vecinas como `./estado-de-partido.ts`, no con el alias `@/...`, porque `node` no resuelve los alias del
  proyecto.
- **Prueba nueva, declarada.** Los archivos de `tests/logic/` y `tests/security/` se nombran uno por uno en
  `package.json` (`test:logic`, `test:security`), y `test:files` falla si alguna prueba declarada no corre o
  si queda una prueba huerfana sin declarar.
- **El CSS tambien se reparte.** Cada pieza nueva agrega lo suyo al final de `app/globals.css`, con un
  comentario que diga de que archivo es.

## Lo que ya se hizo con esta regla

| Commit | Que se saco / se agrego |
| --- | --- |
| - | `components/friendly-replay.tsx`: el panel del replay de un amistoso |
| - | `components/torneo/agenda-del-inicio.tsx`: la tira de "Tu agenda" |
| - | `lib/agenda-del-inicio.ts`: la regla del corte por dia |

## Lo que sigue, con la misma regla

Las piezas grandes que todavia viven adentro de la pantalla grande -el panel del sorteo y el bloque del rol
activo- se mudan a sus propios archivos. Ademas de bajar el peso, es lo que hace falta para trabajar encima
de ellas: el sorteo cuando ya se hizo y el rol predeterminado.
