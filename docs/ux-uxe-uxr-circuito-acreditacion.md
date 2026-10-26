# Circuito de acreditación — qué es «la mejor UX», «la mejor UXE» y «la mejor UXR»

**26/10/2026 · decisión de producto, no catálogo de buenas intenciones**

El circuito es: un operador (admin) acredita Equipo Pro a mano → la persona lo ve en «Mis beneficios»
→ entiende qué incluye y hasta cuándo → crea su equipo → si se equivoca, deshace.

Todo lo que sigue está atado a lo que ya medimos en este repo, no a teoría suelta. Donde no hay
evidencia, lo dice.

---

## 0. Primero: qué significa «mejor» acá

«Mejor» no es «más bonito» ni «más moderno». Para este circuito, mejor se define con una sola frase:

> **Que una persona que ya tiene el beneficio no vuelva a pagarlo, y que una que no lo tiene no se
> quede sin saber cómo conseguirlo.**

Todo lo demás —el orden de los paneles, el contraste, los px— se juzga contra esa frase. Un rediseño
que embellece la pantalla y deja a alguien pagando dos veces es peor, no mejor.

Por eso el circuito se mide aparte del producto (§3). Un circuito en 9 con la app en 5,5 es un dato
más útil que un 7 promedio: dice dónde esta el valor y dónde la deuda.

---

## 1. La mejor UX: seis reglas que salen de defectos reales

No son diez heurísticas genéricas. Son seis reglas, cada una con el defecto que la originó.

### 1.1 Informar antes de ofrecer (y en ese orden, no en el mismo bloque)

**Defecto medido:** el encabezado «Beneficios disponibles» estaba 158 px ARRIBA del panel de
beneficios activos (medido en DOM: header top 1015 vs panel top 857 después del arreglo; antes, al
revés). Quien ya tenía el beneficio leía una oferta sobre algo que ya había pagado.

**Regla:** el estado del usuario va primero y en su propio bloque visual. La oferta va después, y
nunca se mezcla con el estado. Si el usuario ya tiene todo, la oferta **no se dibuja**.

**Estándar que lo respalda:** heurística 1 de Nielsen — *visibilidad del estado del sistema*: el
sistema tiene que comunicar qué está pasando, antes de pedir cualquier cosa.

### 1.2 El cero no es un precio

**Defecto medido:** con importe cero la pantalla dibujaba «$ 0 por mes» y los dos botones de pago.
Un botón que lleva a una pasarela por cero pesos es una promesa falsa.

**Regla:** un importe de cero no se formatea como precio. Se reemplaza por una línea de estado
(«Sin costo: no hay pago que hacer.») y **el paso conserva una salida**. Nunca un paso sin botones.

**Detalle que ya nos mordió:** el precio llegaba como *string* formateado (`"$ 9.000"`). Decidir con
un string es cómo se cuela este bug. La decisión se toma con el número crudo, y **falla abierto**:
si el plan no se pudo resolver, se muestra el camino de pago, no se esconde.

### 1.3 Un solo precio por plan, y una sola fuente que lo escriba

**Regla:** el importe no se escribe a mano en ninguna pantalla; sale de `billing_plan_settings`. Y si
un plan tiene promo, el copy de la promo sale de **una** función (`venueFounderPromoCopy`), no de los
campos crudos de la fila.

**Por qué importa más de lo que parece:** el lema «las primeras 1000 canchas» no existía como texto —
lo *armaba* el formulario con `maxRedemptions ?? 1000`. Buscar la frase no lo encontraba. **Un texto
que se arma con un `??` es un texto que nadie puede auditar.**

### 1.4 El método de pago es una elección, no una decoración

**Regla:** se ofrecen exactamente los métodos que funcionan, con la misma pieza visual en todas las
pantallas (invitación, alta de equipo, cancha). Si un método no está habilitado, **no se dibuja** y se
dice en una línea por qué. Un botón que existe y falla es peor que un botón ausente.

### 1.5 44 px es el piso táctil, no un ideal

**Medido:** 5 de 19 controles del inicio estaban en 40×40 (tiendas, soporte, campana, menú de cuenta,
avatar).

**Regla:** 44×44 CSS px como mínimo propio del producto. WCAG 2.2 AA (2.5.8) exige 24×24; 44 es el
número de Apple HIG y de Material, y es el que corresponde a una app que se usa de pie, en una cancha,
con una mano.

### 1.6 Un H1 por pantalla, un CTA primario por pantalla

**Medido:** el inicio tiene **0** `h1`. Cero no es «mejor que dos»: es una pantalla sin título para
quien navega con lector de pantalla. La regla es uno y bien puesto.

### Lo que falta y no se arregla con copy

- **Estados:** de los cuatro (vacío, cargando, error, sin conexión), en el inicio no aparece ninguno.
  No sabemos si existen en el resto. Hay que recorrerlos uno por uno.
- **Foco por teclado:** hay 19 reglas de foco en las hojas, pero no se puede probar sin foco real.
  Un `:focus-visible` que existe en el CSS y no se ve es una regla muerta.

---

## 2. La mejor UXE: medir el circuito, no la impresión

UXE es donde el producto se juzga con números. La regla que nos pusimos y que hay que sostener:

> **Ninguna nota sube sin un cambio verificado en pantalla que la justifique.**

### 2.1 Las siete dimensiones, con su evidencia

| Dimensión | Qué la mueve | Evidencia que la sostiene hoy |
|---|---|---|
| Comprensión del beneficio | ¿La persona sabe qué incluye y hasta cuándo? | DOM: «Beneficios activos» con vencimiento y «proximo vencimiento» en el encabezado |
| Éxito en la tarea | ¿Termina la acreditación, la ve, y crea el equipo? | Sin medir: no hay sesión de usuario |
| Primer uso | ¿Entiende el circuito sin que nadie le explique? | Sin medir. Dato en contra: hubo que sacar un instructivo porque no se entendía |
| Consistencia de precio | ¿El mismo plan muestra un solo importe? | Fuente única verificada (una función escribe el copy de promo) |
| Control del operador | ¿Puede deshacer? ¿Ve a quién acreditó? | Existe «deshacer»; verificado por test, no en pantalla |
| Layout / responsive | ¿Se superpone, se tapa, queda hueco? | Medido a 384: hueco 1 px (antes 31/87), 1 control bajo la barra |
| Accesibilidad | Contraste, táctil, foco, semántica | 4 textos medidos OK; **22 no verificables** por fondo con degradado; 5 controles a 40 px; 0 `h1` |

### 2.2 El agujero de método que hay que cerrar primero

**22 de 26 textos no se pudieron medir** porque están sobre degradados o imágenes. Un contraste que
no se puede medir no se puede aprobar. Antes de dar una nota de accesibilidad hay que resolver esto:
o se aplana el fondo detrás del texto, o se mide con muestreo de píxeles del render.

Esto no es un detalle de la herramienta: es la diferencia entre «creemos que cumple AA» y «cumple AA».

### 2.3 Los dos números, siempre separados

- **Circuito** (acreditar → ver → entender → usar → deshacer).
- **Producto completo** (las ocho pantallas).

No se promedian. Si el circuito va en 9 y el producto en 5,5, el mensaje es «esto es el activo, el
resto es la deuda», y eso dirige la inversión. Un 7 promedio esconde las dos cosas.

---

## 3. La mejor UXR: lo que sólo responde alguien usándolo

Todo lo anterior mide la pantalla. Esto mide a la persona. **Hoy no hay ni un dato de usuario real**, y
por eso cada conclusión de UX de arriba es sobre la interfaz, no sobre el uso.

### 3.1 Las cinco preguntas, y qué decisión destraba cada una

| # | Pregunta | Decisión que destraba |
|---|---|---|
| P1 | ¿El capitán entiende que Equipo Pro ya está pago en su equipo, sin que se lo digan? | Si no: el problema es de estado visible, no de copy |
| P2 | ¿Sabe distinguir «beneficio de la cuenta» de «beneficio de este equipo»? | Si no: hay que separar los dos conceptos en la pantalla |
| P3 | ¿Encuentra cómo deshacer una acreditación por error? | Si no: el control del operador no existe en la práctica |
| P4 | ¿Confunde el precio de otro equipo con una segunda oferta sobre el suyo? | Si sí: se bloquea la oferta cuando el equipo en foco ya pagó |
| P5 | ¿Termina de crear el equipo cuando ya tiene el beneficio? | Si no: es producto, no copy (§3.5) |

Sólo cinco. Cada una decide algo. Una pregunta que no cambia una decisión no se hace.

### 3.2 Hipótesis y su estado

| Hipótesis | Estado | Evidencia |
|---|---|---|
| H1: el orden «oferta arriba de activos» hizo creer que había que pagar de nuevo | **Abierta** | El defecto está arreglado, pero no hay usuario que confirme el efecto |
| H2: el término «Equipo Pro» se lee como beneficio de la cuenta, no del equipo | **Abierta** | El código ya se corrigió dos veces por este motivo (402 al inscribir) |
| H3: con importe cero la gente igual toca «pagar» | **Abierta** | El bug existía; no hay dato de cuántos lo tocaron |
| H4: deshacer una acreditación es invisible | **Abierta** | Existe la función; no hay evidencia de que se encuentre |
| H5: los 40 px de la barra superior producen toques errados | **Refutada como prioridad** | 40 vs 44 son 4 px; la regla se cumple igual, pero no es el problema del circuito |

### 3.3 Muestra

**6 sesiones de 20 minutos con capitanes reales.** No negociable: **nunca con las cuentas de prueba**
(las que tienen acreditaciones de $0), porque contaminan la lectura — ven un beneficio que no pagaron
y responden desde ahí.

Criterio de reclutamiento: capitán con al menos un equipo creado en los últimos 30 días, que haya
pagado o recibido Equipo Pro. 3 con beneficio vigente, 3 sin beneficio.

### 3.4 Guion y métricas

Cinco tareas, en el teléfono del participante, sin ayuda:

1. Encontrar dónde se acredita un beneficio a mano.
2. Acreditar Equipo Pro a una persona y confirmar que quedó.
3. Decir qué incluye Equipo Pro y cuándo vence.
4. Crear un equipo teniendo el beneficio ya acreditado.
5. Deshacer una acreditación hecha por error.

Por tarea: **éxito sí/no · pasos · tiempo · callejones sin salida · SEQ (1-7) inmediatamente después**.

**Comprensión medida con preguntas de comprensión, no de opinión:** «¿qué podés hacer con esto?»,
«¿hasta cuándo vale?», «¿qué pasa si lo tocás?». Nunca «¿te gustó?».

### 3.5 Instrumentación que falta (hoy no existe ningún evento de este embudo)

Sin esto, cada conclusión es una anécdota. Mínimo viable:

| Evento | Propiedades |
|---|---|
| `beneficio_panel_abierto` | `surface` (mis_beneficios/equipo), `activos`, `disponibles` |
| `beneficio_visto` | `plan_code`, `target_type`, `dias_restantes` |
| `acreditacion_iniciada` | `operador_id`, `plan_code`, `objetivo_tipo` |
| `acreditacion_confirmada` | `objetivo_id`, `importe`, `origen` (manual/pago) |
| `acreditacion_deshacer_iniciada` | `entitlement_id` |
| `acreditacion_deshacer_confirmada` | `entitlement_id`, `segundos_desde_creacion` |
| `equipo_creado_con_beneficio` | `tenia_pro`, `dias_restantes_pro` |
| `paso_pago_visto` | `importe`, `metodos_disponibles`, `metodos_visibles` |
| `metodo_elegido` | `metodo` (mercadopago/transferencia), `importe` |

Con `surface`, `origen` y `tenia_pro` alcanza para cortar el embudo por donde importa.

### 3.6 Regla de decisión, escrita ANTES de mirar los datos

- Si **menos de 4 de 6** crean el equipo sin ayuda → **no es copy, es producto**. Se rediseña el paso.
- Si **menos de 5 de 6** saben decir hasta cuándo vale el beneficio → el vencimiento no está visible;
  se sube al título del bloque, no al detalle.
- Si **3 o más** confunden el precio de otro equipo con una segunda oferta → se bloquea toda oferta
  cuando el equipo en foco ya pagó.
- Si **menos de 3 de 6** encuentran cómo deshacer → el control no existe; pasa a ser acción visible en
  la fila del beneficio.
- SEQ mediana **< 5** en T3 o T5 → la pantalla explica y no resuelve: se rehace la tarea, no el texto.

Escritas ahora, con los datos en contra o a favor. Si se escriben después, se escriben para que den
razón.

---

## 4. Lo que hay que hacer, en orden

1. **Cerrar el agujero de contraste** (22 textos no medibles). Sin eso, la nota de accesibilidad es
   una opinión.
2. **Instrumentar §3.5.** Sin eventos, las 6 sesiones producen 6 anécdotas.
3. **Correr las 6 sesiones** con capitanes que no sean cuentas de prueba.
4. **Aplicar §3.6** tal como está escrita.
5. Recién ahí, emitir el scorecard con los dos números separados.

---

## 5. Lo que este documento NO sostiene

- **No emite una nota UXE.** No hay pantalla verificada después de cada cambio ni datos de usuario.
  Una nota acá sería un número inventado, y el número inventado es peor que el hueco: se usa para
  decidir.
- **No afirma que el circuito esté resuelto.** Los defectos que encontramos están arreglados y
  medidos; el comportamiento de las personas, no.
- **La pasada 1 completa (8 pantallas × 12 puntos × 2 anchos) no está hecha.** Existe medición real
  de Inicio a 384. Lo demás falta, y no se completa por deducción.
