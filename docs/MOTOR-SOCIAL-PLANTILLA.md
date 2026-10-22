# Motor social: cómo replicarlo en otra página de Facebook

Esto es lo que publica todos los días en Fulbito Arena, con las piezas que lo componen y lo que hay que tener para levantarlo en otra marca. No es una guía teórica: cada cosa que figura acá está funcionando en producción.

---

## 1. Qué publica, exactamente

Cada día, sin intervención:

| Pieza | Dónde | Formato |
|---|---|---|
| Carrusel de 3 láminas | Instagram | 1080×1350 |
| Reel vertical | Instagram | 1080×1920, 8,6 s, con música |
| Historia | Instagram | mismo video del reel |
| Imagen de portada | Facebook | 1080×1350, una sola |
| Reel | Facebook | el mismo video, por la ruta de video_reels |
| Primer comentario con enlace | Facebook | en la imagen y en el reel |

Reglas que no se negocian:

- **Facebook recibe una sola imagen de portada.** Con varias, la app móvil arma un collage y recorta el texto. El carrusel queda para Instagram.
- **El enlace nunca va en el cuerpo.** En Facebook baja el alcance y en Instagram no es tocable. Va en el primer comentario en Facebook y en la biografía en Instagram.
- **El modelo de negocio se dice en la misma pieza.** Si el sello dice GRATIS, la aclaración de qué se paga viaja en esa publicación, no en otra.

---

## 2. Requisitos en Meta

1. Página de Facebook de la marca.
2. Cuenta de Instagram **profesional** vinculada a esa página (desde la app de Instagram: Configuración → Cuenta → Vincular a una página).
3. Una app en [developers.facebook.com](https://developers.facebook.com) con el producto **Instagram Graph API**.
4. Un **usuario del sistema** de Meta con la página asignada y un token **sin caducidad**. Es lo que evita rehacer tokens cada 60 días.

### Permisos que hay que pedir

```
pages_show_list
pages_read_engagement
pages_manage_posts
pages_manage_engagement
instagram_basic
instagram_content_publish
instagram_manage_comments
instagram_manage_insights
```

Sin `pages_manage_engagement` no se pueden crear comentarios. Sin `instagram_manage_comments` falla el comentario de Instagram. Sin `pages_show_list` falla la publicación de video en la página, y el error no lo dice: simplemente devuelve un rechazo genérico.

### Cómo se obtiene el token

1. Crear el usuario del sistema en Business Settings → Usuarios → Usuarios del sistema.
2. Asignarle la página con permiso total.
3. Generar token con los permisos de arriba.
4. Verificar que el token de página (no el de usuario) sea el que se usa para publicar.

---

## 3. Variables

En `.env.local` para trabajar local y como **secrets** del repositorio para que corra en GitHub Actions.

```
FB_PAGE_ID              id de la página
FB_PAGE_TOKEN           token del usuario del sistema
IG_USER_ID              id de la cuenta de Instagram (no el @usuario)
IG_ACCESS_TOKEN          token con permisos de Instagram
CLOUDFLARE_ACCOUNT_ID   cuenta de Cloudflare
CLOUDFLARE_AI_TOKEN     token de Workers AI
JAMENDO_CLIENT_ID       opcional, para sumar música
NEXT_PUBLIC_SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
R2_ENDPOINT / R2_BUCKET / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY   para alojar el video
```

Un detalle que costó caro: **los ids copiados desde el panel de Meta suelen traer un carácter invisible al inicio**. La API responde `Object with ID '***' does not exist` y parece un problema de permisos. Conviene guardarlos limpios y comprobarlos con una llamada de lectura antes de publicar.

---

## 4. Archivos y qué hace cada uno

```
scripts/social/
  generar.mjs        arma la pieza del día: elige pilar, ángulo, foto, textos y dispara el reel
  motor.mjs          catálogo de pilares, ángulos, titulares y llamados
  director-arte.mjs  construye el prompt de la imagen (escena, luz, lente, encuadre)
  imagen.mjs         Cloudflare Workers AI, con reintento y fallback a la biblioteca
  foto.mjs           compone la lámina: foto, velo, titular, sello, botón
  pantalla.mjs       variante de lámina sin foto (pantalla del producto)
  carrusel.mjs       las tres láminas del carrusel
  reel.mjs           arma el video vertical con ffmpeg: gancho, titular, sello, cierre
  musica.mjs         elige pista sin repetir hasta agotar la biblioteca
  jamendo.mjs        suma una pista nueva por semana (opcional, con respaldo local)
  modelo.mjs         la frase que explica qué es gratis y qué se paga
  viral.mjs          el texto de la publicación y el primer comentario
  enlace.mjs         separa el enlace del cuerpo
  hashtags.mjs       cuatro etiquetas: dos de marca, dos del pilar
  noticias.mjs       lee titulares como señal, nunca para republicar
  contexto.mjs       clima y fecha como señal de escena
  publicar-api.mjs   Facebook e Instagram: carrusel, reel, historia y comentarios
  publicar-si-corresponde.mjs  decide si toca publicar, con recuperación de horarios
  publicar.mjs       arma las láminas finales antes de publicar
  verificar.mjs      control posterior: confirma que cada pieza exista
  medir.mjs          métricas de lo publicado
```

Piezas de infraestructura:

- `.github/workflows/social.yml` — el ciclo completo.
- `contenido/calendario.json` — la pieza del día (texto, imagen, enlace, reel).
- `contenido/musica-usada.json` — qué pista sonó y cuándo.
- `contenido/publicado.json` — si el día ya salió, para no duplicar.
- `public/assets/musica/` — la biblioteca. **Nunca se borra: es el respaldo.**
- `public/assets/ia/` — fotos de la biblioteca, usadas cuando la IA no responde.

---

## 5. El ciclo

```
node scripts/social/generar.mjs --cantidad 1 --desde 2026-10-22   # prepara
node scripts/social/publicar.mjs --fecha 2026-10-22               # publica
node scripts/social/verificar.mjs                                 # controla
```

Modos del workflow:

| modo | qué hace |
|---|---|
| `preparar` | genera la pieza del día y la deja en `contenido/` |
| `publicar` | publica solo si corresponde por horario |
| `prueba` | publica sin guardar estado |
| `forzar` | publica aunque el horario no corresponda |
| `verificar` | corre solo el control |
| `medir` | lee métricas |
| `doctor` | diagnóstico de credenciales |

El horario no es fijo: el motor elige una franja y, si el día se pasó, recupera la publicación atrasada en lugar de perderla.

---

## 6. Contenido: qué se decide y qué no

**Pilares:** organizador, club, escuela, federación, equipo, jugador, femenino, cancha, profe, plataforma.

**Ángulos por pilar:** cada pilar tiene variantes (fixture, tabla, inscripción, categorías). El motor rota y evita repetir la misma combinación.

**Lo que se lee del mundo:** clima y titulares. Se usan **como señal para la escena**, nunca para escribir la noticia. Si el tema del día es un clásico, la pieza muestra dos equipos frente a frente y vende "armá el próximo clásico", no comenta el partido.

**Lo que se rota:** estilo tipográfico, botón, acento, disposición, sello GRATIS (tres formas), foto (con ventana de no repetición), género (paridad forzada), música y tramo de la música.

---

## 7. Música

- La biblioteca vive en `public/assets/musica`. Todo archivo que se agregue ahí entra solo.
- La rotación es por antigüedad de uso: nunca la misma dos días seguidos, ninguna se repite hasta que suenen las demás.
- Cada reel arranca en un segundo distinto del tema.
- Jamendo es opcional: suma una pista por semana si hay `JAMENDO_CLIENT_ID`. Si falla, la biblioteca sigue funcionando.
- Para uso comercial, Jamendo pide declarar el estado comercial en el portal.

**No existe API pública de música en Pixabay ni en Meta Sound Collection.** Esas pistas se descargan una vez y quedan en el repositorio.

---

## 8. Imágenes

Dos modelos de Cloudflare en cadena, con la biblioteca local como respaldo. El prompt lo arma `director-arte.mjs`: escena, cantidad de personas, género, composición, lente, luz, espacio sobre las cabezas y prohibición de texto, logos y escudos dentro de la imagen.

Antes de usar una imagen se comprueba que vuelva en 4:5 y con las dimensiones pedidas. Si no cumple, se descarta y se regenera. Si el proveedor no responde o se agota el cupo, se usa la biblioteca: la publicación nunca depende de la IA.

---

## 9. Errores que ya nos costaron tiempo

| Síntoma | Causa real |
|---|---|
| `Object with ID '***' does not exist` | carácter invisible al inicio del id |
| Comentario de Facebook rechazado | falta `pages_manage_engagement` |
| Comentario de Instagram falla al instante | el medio todavía no está indexado: hay que reintentar |
| `(#12) singular statuses API is deprecated` | se comentó un reel con el id sin el prefijo de la página |
| Reel de 229 segundos | `-loop` mal usado en ffmpeg |
| Historia no aparece en el control | la API no permite leer historias propias: es "no verificable", no un fallo |
| Dos publicaciones el mismo día | se corrió `forzar` dos veces; el estado está en `contenido/publicado.json` |

---

## 10. Réplica en otra página: orden de trabajo

1. Crear la app en Meta y el usuario del sistema.
2. Vincular la cuenta de Instagram profesional a la nueva página.
3. Generar el token con los ocho permisos y guardarlo como secret.
4. Copiar `scripts/social/` al nuevo repositorio.
5. Reemplazar en `motor.mjs` los pilares, titulares y llamados por los del nuevo rubro.
6. Reemplazar `hashtags.mjs` por etiquetas del nuevo nicho y su ciudad.
7. Cambiar el enlace corto en `generar.mjs`.
8. Cargar fotos propias en `public/assets/ia/` y música en `public/assets/musica/`.
9. Ajustar `viral.mjs`: aperturas, confirmaciones, promesas y preguntas del nuevo público.
10. Correr `modo=prueba` y revisar las piezas en el celular, no en la computadora.
11. Publicar una sola vez con `modo=forzar` y mirar el resultado en móvil.
12. Recién entonces activar el horario automático.

El paso 10 no es opcional: Facebook en móvil recorta distinto que en escritorio, y es donde se descubre si el texto se corta.
