param(
  [string]$OutDir = "audit/evidence"
)

$ErrorActionPreference = "Continue"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"

$state = [ordered]@{
  captured_at = Get-Date -Format o
  repo = $null
  branch = $null
  head = $null
  url = "https://fulbito-pwa.vercel.app"
  adb_available = $false
  adb_devices = @()
  notes = @(
    "Captura no destructiva.",
    "No ejecuta pagos, mensajes, invitaciones ni notificaciones reales.",
    "No modifica codigo de producto."
  )
}

try { $state.repo = git rev-parse --show-toplevel } catch {}
try { $state.branch = git branch --show-current } catch {}
try { $state.head = git rev-parse HEAD } catch {}

$adb = Get-Command adb -ErrorAction SilentlyContinue
if ($adb) {
  $state.adb_available = $true
  try {
    $state.adb_devices = @(adb devices -l 2>&1)
    $state.adb_devices | Out-File -Encoding UTF8 (Join-Path $OutDir "adb-devices-$stamp.txt")
  } catch {
    $state.adb_devices = @($_.Exception.Message)
  }
}

try { git status --short | Out-File -Encoding UTF8 (Join-Path $OutDir "git-status-$stamp.txt") } catch {}
$state | ConvertTo-Json -Depth 6 | Out-File -Encoding UTF8 (Join-Path $OutDir "capture-state-$stamp.json")
Write-Host "Captura no destructiva guardada en $OutDir"
