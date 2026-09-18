# 04 - Mapa de Navegacion

## Mapa ciego no logueado

```mermaid
flowchart TD
  A["Home publica / Inicio"] --> B["Continuar con Google"]
  A --> C["Amistoso"]
  A --> D["Torneos"]
  A --> E["Canchas"]
  A --> F["Bottom nav: Partidos"]
  A --> G["Bottom nav: Torneo"]
  A --> H["Bottom nav: Equipo"]
  B --> O["Google OAuth / Supabase Auth"]
  C --> O
  D --> O
  F --> O
  E --> A
```

## Rutas observadas
- `Amistoso` prepara retorno a `/app?start=friendly#friendly` con `role=captain`.
- `Torneos` prepara retorno a `/app?start=tournament#pro` con `role=organizer`.
- `Continuar con Google` prepara retorno a `/app` con `role=player`.
- `Canchas` no genero cambio perceptible en la pasada automatizada.

## Riesgo UX
La arquitectura tecnica conserva intencion en la URL de retorno, lo cual es bueno. La debilidad esta en que el usuario no ve una pantalla intermedia de Fulbito que confirme: "vas a crear un amistoso", "vas a crear un torneo", "vas a buscar canchas". Esa falta de confirmacion aumenta abandono y confusion.
