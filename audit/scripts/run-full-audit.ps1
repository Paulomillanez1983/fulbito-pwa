param(
  [switch]$SkipDevice
)

$ErrorActionPreference = "Stop"
$root = Resolve-Path "."
$requiredDirs = @(
  "audit/evidence", "audit/screenshots", "audit/videos", "audit/ui-dumps", "audit/logs",
  "audit/traces", "audit/flows", "audit/tests", "audit/reports", "audit/data", "audit/scripts"
)
foreach ($d in $requiredDirs) { New-Item -ItemType Directory -Force -Path $d | Out-Null }

Write-Host "Fulbito audit runner - modo seguro"
Write-Host "Repo: $root"
Write-Host "Restricciones: sin commit, sin deploy, sin acciones reales, sin ADB destructivo."

& "audit/scripts/capture-state.ps1" -OutDir "audit/evidence"

if (-not $SkipDevice) {
  $adb = Get-Command adb -ErrorAction SilentlyContinue
  if ($adb) {
    adb devices -l | Out-File -Encoding UTF8 "audit/evidence/adb-devices-latest.txt"
  } else {
    "ADB no disponible en PATH." | Out-File -Encoding UTF8 "audit/evidence/adb-devices-latest.txt"
  }
}

Write-Host "Preparacion de auditoria finalizada. Ejecutar fases funcionales manualmente segun el protocolo."
