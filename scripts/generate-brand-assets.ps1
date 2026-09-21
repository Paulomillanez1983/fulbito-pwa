# El icono y la tarjeta del enlace salen del mismo lugar: los activos de la app y el navegador
# (Playwright), no de una maqueta. Genera `public/og-fulbito-arena.png` y los iconos PNG.
$root = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $root "public\assets"

function Generate-OgImage {
  # La tarjeta se arma con los activos REALES de la app (su icono, su nombre y su paleta).
  # Antes salia de `public/brand-reference.png`, una maqueta con otro logo y pantallas que no
  # existen: era lo primero que veia alguien al recibir el enlace y no se parecia a la app que
  # iba a encontrar al abrirlo.
  & node (Join-Path $PSScriptRoot "generate-og-card.mjs")
  if ($LASTEXITCODE -ne 0) {
    throw "No se pudo generar la tarjeta del enlace"
  }
}

function Rasterize-Icon([int]$size) {
  $svgPath = (Join-Path $assets "icon.svg").Replace("\", "/")
  $outPath = Join-Path $assets "icon-$size.png"
  $url = "file:///$svgPath"
  & npx playwright screenshot "--viewport-size=$size,$size" $url $outPath
  if ($LASTEXITCODE -ne 0) {
    throw "Playwright no pudo rasterizar icon-$size.png"
  }
}

Generate-OgImage
Rasterize-Icon 512
Rasterize-Icon 192
