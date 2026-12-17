#!/usr/bin/env pwsh
<#
.SYNOPSIS
  One-command dev runner for Dengler (Windows / PowerShell):
  MongoDB + Firebase Auth Emulator + Go backend (air live-reload) + React web admin (Vite).

.DESCRIPTION
  Starts every local development service with color-prefixed logs in a single
  terminal. Ctrl+C stops every service that this script started. Services that
  are already listening on their ports are reused and left running on exit.
  When Firebase is enabled, an already-running Dengler backend/web that is not
  wired to the emulator is detected and restarted automatically.

.PARAMETER NoSeed
  Skip running the idempotent seed (admin/approver accounts + sample data).

.PARAMETER NoMongo
  Do not try to start / check MongoDB (assume it is managed externally).

.PARAMETER NoFirebase
  Do not start / check the Firebase Auth Emulator.

.PARAMETER Restart
  Force-stop existing Dengler dev services (backend on :8080, web on :5173, and
  the Firebase emulator on :9099/:4000 when enabled) before starting fresh ones.

.PARAMETER NoServer
  Do not start the Go backend.

.PARAMETER NoWeb
  Do not start the Vite web admin.

.EXAMPLE
  .\dev.ps1
.EXAMPLE
  .\dev.cmd
#>
[CmdletBinding()]
param(
  [switch]$NoSeed,
  [switch]$NoMongo,
  [switch]$NoFirebase,
  [switch]$Restart,
  [switch]$NoServer,
  [switch]$NoWeb
)

$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }
$backendDir = Join-Path $root "backend"
$webDir = Join-Path $root "web-admin"
$logDir = Join-Path ([System.IO.Path]::GetTempPath()) "dengler-dev"

if (Test-Path -LiteralPath $logDir) {
  Remove-Item -LiteralPath $logDir -Recurse -Force -ErrorAction SilentlyContinue
}
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$spawned = [System.Collections.Generic.List[object]]::new()
$tails = [System.Collections.Generic.List[object]]::new()
$stopAll = $false

function Write-Prefixed {
  param(
    [string]$Prefix,
    [string]$Color,
    [string]$Line
  )
  Write-Host ("[{0}] " -f $Prefix) -NoNewline -ForegroundColor $Color
  Write-Host $Line
}

function Test-PortOpen {
  param([int]$Port)
  $client = $null
  try {
    $client = [System.Net.Sockets.TcpClient]::new()
    $iar = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
    if (-not $iar.AsyncWaitHandle.WaitOne(250)) { return $false }
    $client.EndConnect($iar)
    return $true
  } catch {
    return $false
  } finally {
    if ($client) { $client.Close() }
  }
}

function Get-ListenerProcess {
  param([int]$Port)
  try {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
    if (-not $conn) { return $null }
    return Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f [int]$conn.OwningProcess) -ErrorAction SilentlyContinue
  } catch {
    return $null
  }
}

function Test-DevListenerOnPort {
  param([int]$Port)
  $info = Get-ListenerProcess -Port $Port
  if (-not $info) { return $false }
  $cmdLine = [string]$info.CommandLine
  if ($info.Name -ieq "dengler-server.exe") { return $true }
  if ($info.Name -ieq "air.exe" -and $cmdLine -match '\.air\.toml') { return $true }
  if ($info.Name -ieq "node.exe" -and ($cmdLine -match 'vite' -or $cmdLine -match 'firebase-tools')) { return $true }
  return $false
}

function Test-BackendEmulatorWired {
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8080/healthz" -UseBasicParsing -TimeoutSec 2
    $json = $resp.Content | ConvertFrom-Json
    return ($json.auth_verifier -eq "firebase-emulator")
  } catch {
    return $false
  }
}

function Test-WebEmulatorWired {
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:5173/src/lib/firebase.ts" -UseBasicParsing -TimeoutSec 2
    return [bool]($resp.Content -match '"VITE_FIREBASE_AUTH_EMULATOR_HOST"\s*:\s*"https?://')
  } catch {
    return $false
  }
}

function Find-Executable {
  param([string]$Name, [string[]]$PreferredPaths = @())
  foreach ($p in $PreferredPaths) {
    if ($p -and (Test-Path -LiteralPath $p)) { return $p }
  }
  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

function Load-DotEnv {
  param([string]$Path)
  $result = @{}
  if (-not (Test-Path -LiteralPath $Path)) { return $result }
  foreach ($rawLine in Get-Content -LiteralPath $Path) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith("#")) { continue }
    $idx = $line.IndexOf("=")
    if ($idx -lt 1) { continue }
    $key = $line.Substring(0, $idx).Trim()
    $val = $line.Substring($idx + 1).Trim()
    if ($val.Length -ge 2 -and (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'")))) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    $result[$key] = $val
  }
  return $result
}

function Stop-DevStack {
  param(
    [int[]]$Ports = @(8080, 5173),
    [bool]$IncludeFirebase = $false
  )
  $stopBackend = $Ports -contains 8080
  $killed = [System.Collections.Generic.HashSet[int]]::new()
  $listenerPids = @()
  try {
    $listenerPids = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $Ports -contains $_.LocalPort } |
        Select-Object -ExpandProperty OwningProcess -Unique)
  } catch {}

  foreach ($procId in $listenerPids) {
    if (-not $procId -or [int]$procId -eq $PID) { continue }
    $info = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f [int]$procId) -ErrorAction SilentlyContinue
    if (-not $info) { continue }
    $cmdLine = [string]$info.CommandLine
    $isDevProcess = $false
    if ($info.Name -ieq "dengler-server.exe") {
      $isDevProcess = $true
    } elseif ($info.Name -ieq "node.exe" -and ($cmdLine -match 'vite' -or $cmdLine -match 'firebase-tools')) {
      $isDevProcess = $true
    } elseif ($info.Name -ieq "air.exe" -and $cmdLine -match '\.air\.toml') {
      $isDevProcess = $true
    }
    if (-not $isDevProcess) {
      Write-Prefixed -Prefix "dev" -Color "Yellow" -Line ("listener {0} (PID {1}) is not a Dengler dev process; leaving it alone." -f $info.Name, $procId)
      continue
    }
    if ($killed.Add([int]$procId)) {
      try { & taskkill.exe /PID ([int]$procId) /T /F 2>$null | Out-Null } catch {}
    }
    $parentId = [int]$info.ParentProcessId
    if ($parentId -gt 0 -and $parentId -ne $PID) {
      $parentInfo = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f $parentId) -ErrorAction SilentlyContinue
      if ($parentInfo -and $parentInfo.Name -ieq "air.exe" -and $killed.Add($parentId)) {
        try { & taskkill.exe /PID $parentId /T /F 2>$null | Out-Null } catch {}
      }
    }
  }

  if ($stopBackend) {
    $rootPattern = [Regex]::Escape($root)
    try {
      Get-CimInstance Win32_Process -Filter "Name = 'air.exe'" -ErrorAction SilentlyContinue | Where-Object {
        $_.CommandLine -match '\.air\.toml' -and $_.CommandLine -match $rootPattern
      } | ForEach-Object {
        $airPid = [int]$_.ProcessId
        if ($airPid -ne $PID -and $killed.Add($airPid)) {
          try { & taskkill.exe /PID $airPid /T /F 2>$null | Out-Null } catch {}
        }
      }
    } catch {}
  }

  if ($IncludeFirebase) {
    try {
      Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object {
        $_.CommandLine -match 'firebase-tools' -and $_.CommandLine -match 'emulators:start'
      } | ForEach-Object {
        $fbPid = [int]$_.ProcessId
        if ($fbPid -ne $PID -and $killed.Add($fbPid)) {
          try { & taskkill.exe /PID $fbPid /T /F 2>$null | Out-Null } catch {}
        }
      }
    } catch {}
  }
}

function Add-Tail {
  param([string]$Prefix, [string]$Color, [string]$Path)
  $tails.Add([pscustomobject]@{
      Prefix    = $Prefix
      Color     = $Color
      Path      = $Path
      Offset    = [long]0
      Remainder = ""
    })
}

function Read-Tail {
  param($Tail)
  if (-not (Test-Path -LiteralPath $Tail.Path)) { return }
  $fs = $null
  try {
    $fs = [System.IO.File]::Open($Tail.Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
  } catch {
    return
  }
  try {
    $len = $fs.Length
    if ($len -lt $Tail.Offset) {
      # Log file was truncated/recreated; restart from the beginning.
      $Tail.Offset = 0
      $Tail.Remainder = ""
    }
    if ($len -le $Tail.Offset) { return }
    [void]$fs.Seek($Tail.Offset, [System.IO.SeekOrigin]::Begin)
    $count = [int]($len - $Tail.Offset)
    $buffer = New-Object byte[] $count
    $read = $fs.Read($buffer, 0, $count)
    $Tail.Offset += $read
    $text = $Tail.Remainder + [System.Text.Encoding]::UTF8.GetString($buffer, 0, $read)
    $lines = $text -split "`r?`n"
    $Tail.Remainder = $lines[$lines.Length - 1]
    for ($i = 0; $i -lt ($lines.Length - 1); $i++) {
      if ($lines[$i] -ne "") {
        Write-Prefixed -Prefix $Tail.Prefix -Color $Tail.Color -Line $lines[$i]
      }
    }
  } finally {
    if ($fs) { $fs.Dispose() }
  }
}

function Start-ServiceProcess {
  param(
    [string]$Name,
    [string]$Prefix,
    [string]$Color,
    [string]$FilePath,
    [string[]]$Arguments,
    [string]$WorkingDirectory
  )
  $outLog = Join-Path $logDir ("{0}.out.log" -f $Name)
  $errLog = Join-Path $logDir ("{0}.err.log" -f $Name)
  $proc = Start-Process -FilePath $FilePath -ArgumentList $Arguments `
    -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $outLog -RedirectStandardError $errLog
  $spawned.Add([pscustomobject]@{ Name = $Name; Proc = $proc })
  Add-Tail -Prefix $Prefix -Color $Color -Path $outLog
  Add-Tail -Prefix $Prefix -Color $Color -Path $errLog
  return $proc
}

$dotenvPath = Join-Path $root ".env"
if (-not (Test-Path -LiteralPath $dotenvPath)) {
  $examplePath = Join-Path $root ".env.example"
  if (Test-Path -LiteralPath $examplePath) {
    Copy-Item -LiteralPath $examplePath -Destination $dotenvPath
    Write-Prefixed -Prefix "dev" -Color "DarkGray" -Line "Created .env from .env.example"
  }
}
# Apply root .env values (existing shell env wins).
$dotenv = Load-DotEnv -Path $dotenvPath
foreach ($key in $dotenv.Keys) {
  $existing = [Environment]::GetEnvironmentVariable($key, "Process")
  if ([string]::IsNullOrEmpty($existing)) {
    Set-Item -Path ("Env:{0}" -f $key) -Value $dotenv[$key]
  }
}

if (-not $NoFirebase) {
  # Wire the Go backend and Vite web app to the local Firebase Auth Emulator.
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable("FIREBASE_AUTH_EMULATOR_HOST", "Process"))) {
    $env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
  }
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable("VITE_FIREBASE_AUTH_EMULATOR_HOST", "Process"))) {
    $env:VITE_FIREBASE_AUTH_EMULATOR_HOST = "http://127.0.0.1:9099"
  }
}

$restartPorts = @(8080, 5173)
if (-not $NoFirebase) { $restartPorts += @(9099, 4000) }

if ($Restart) {
  Write-Prefixed -Prefix "dev" -Color "DarkGray" -Line "stopping existing Dengler dev services..."
  Stop-DevStack -Ports $restartPorts -IncludeFirebase (-not $NoFirebase)
  for ($i = 0; $i -lt 20; $i++) {
    $stillOpen = $false
    foreach ($p in $restartPorts) {
      if (Test-PortOpen -Port $p) { $stillOpen = $true }
    }
    if (-not $stillOpen) { break }
    Start-Sleep -Milliseconds 150
  }
} elseif (-not $NoFirebase) {
  # Auto-heal reused Dengler dev services that predate the Firebase emulator env.
  $stalePorts = @()
  if (-not $NoServer -and (Test-PortOpen -Port 8080) -and -not (Test-BackendEmulatorWired) -and (Test-DevListenerOnPort -Port 8080)) {
    $stalePorts += 8080
  }
  if (-not $NoWeb -and (Test-PortOpen -Port 5173) -and -not (Test-WebEmulatorWired) -and (Test-DevListenerOnPort -Port 5173)) {
    $stalePorts += 5173
  }
  if ($stalePorts.Count -gt 0) {
    Write-Prefixed -Prefix "dev" -Color "Yellow" -Line ("reused dev service(s) on port(s) {0} are not wired to the Firebase emulator; restarting fresh..." -f ($stalePorts -join ", "))
    Stop-DevStack -Ports $stalePorts -IncludeFirebase $false
    for ($i = 0; $i -lt 20; $i++) {
      $stillOpen = $false
      foreach ($p in $stalePorts) {
        if (Test-PortOpen -Port $p) { $stillOpen = $true }
      }
      if (-not $stillOpen) { break }
      Start-Sleep -Milliseconds 150
    }
  }
}

Write-Host ""
Write-Host "Dengler dev services" -ForegroundColor White
Write-Host "  Web admin : http://localhost:5173"
Write-Host "  HTTP API  : http://localhost:8080  (health: /healthz)"
Write-Host "  gRPC      : localhost:50051"
Write-Host "  MongoDB   : 127.0.0.1:27017"
if (-not $NoFirebase) {
  Write-Host "  Firebase  : http://127.0.0.1:4000  (Auth emulator :9099)"
}
Write-Host "  Press Ctrl+C to stop services started by this script; Ctrl+D stops all Dengler dev services (incl. reused)." -ForegroundColor DarkGray
Write-Host ""

try {
  # 1. MongoDB
  if (-not $NoMongo) {
    if (Test-PortOpen -Port 27017) {
      Write-Prefixed -Prefix "mongo" -Color "Green" -Line "already running on 127.0.0.1:27017 (reusing)"
    } else {
      $mongodExe = Find-Executable -Name "mongod" -PreferredPaths @(
        (Join-Path $env:USERPROFILE "scoop\apps\mongodb\current\bin\mongod.exe")
      )
      if (-not $mongodExe) {
        Write-Prefixed -Prefix "mongo" -Color "Red" -Line "mongod not found. Install MongoDB (e.g. 'scoop install mongodb') or run Docker mongo manually."
        exit 1
      }
      $mongoArgs = @()
      $scoopCfg = Join-Path $env:USERPROFILE "scoop\apps\mongodb\current\bin\mongod.cfg"
      if (Test-Path -LiteralPath $scoopCfg) {
        $mongoArgs = @("--config", ('"{0}"' -f $scoopCfg))
      } else {
        $dbPath = Join-Path $backendDir "data\mongo"
        New-Item -ItemType Directory -Force -Path $dbPath | Out-Null
        $mongoArgs = @("--dbpath", ('"{0}"' -f $dbPath), "--bind_ip", "127.0.0.1", "--port", "27017")
      }
      Write-Prefixed -Prefix "mongo" -Color "Green" -Line "starting MongoDB on 127.0.0.1:27017..."
      [void](Start-ServiceProcess -Name "mongo" -Prefix "mongo" -Color "Green" `
          -FilePath $mongodExe -Arguments $mongoArgs -WorkingDirectory $root)
      $ready = $false
      for ($i = 0; $i -lt 80; $i++) {
        if (Test-PortOpen -Port 27017) { $ready = $true; break }
        Start-Sleep -Milliseconds 250
      }
      if (-not $ready) {
        Write-Prefixed -Prefix "mongo" -Color "Red" -Line "MongoDB did not start listening on 27017. See $logDir"
        exit 1
      }
      Write-Prefixed -Prefix "mongo" -Color "Green" -Line "ready on 127.0.0.1:27017"
    }
  }

  # 2. Firebase Auth Emulator
  if (-not $NoFirebase) {
    if (Test-PortOpen -Port 9099) {
      Write-Prefixed -Prefix "firebase" -Color "Yellow" -Line "already running on 127.0.0.1:9099 (reusing)"
    } else {
      $firebaseCmd = Find-Executable -Name "firebase.cmd"
      if (-not $firebaseCmd) {
        $firebaseCmd = Find-Executable -Name "firebase"
      }
      $npxCmd = Find-Executable -Name "npx.cmd"
      if (-not $npxCmd) {
        $npxCmd = Find-Executable -Name "npx"
      }
      if (-not $firebaseCmd -and -not $npxCmd) {
        Write-Prefixed -Prefix "firebase" -Color "Red" -Line "firebase CLI / npx not found. Install firebase-tools ('npm i -g firebase-tools') or pass -NoFirebase."
        exit 1
      }
      $emulatorCommand = if ($firebaseCmd) {
        "firebase emulators:start --only auth --project dengler-fc2a8"
      } else {
        "npx --yes firebase-tools emulators:start --only auth --project dengler-fc2a8"
      }
      Write-Prefixed -Prefix "firebase" -Color "Yellow" -Line "starting Firebase Auth Emulator on 127.0.0.1:9099 (UI http://127.0.0.1:4000)..."
      $fbProc = Start-ServiceProcess -Name "firebase" -Prefix "firebase" -Color "Yellow" `
          -FilePath "cmd.exe" -Arguments @("/d", "/c", $emulatorCommand) -WorkingDirectory $root
      $ready = $false
      for ($i = 0; $i -lt 120; $i++) {
        if (Test-PortOpen -Port 9099) { $ready = $true; break }
        if ($fbProc -and $fbProc.HasExited) { break }
        Start-Sleep -Milliseconds 500
      }
      if (-not $ready) {
        Write-Prefixed -Prefix "firebase" -Color "Red" -Line "Firebase Auth Emulator did not start listening on 9099. See $logDir"
        exit 1
      }
      Write-Prefixed -Prefix "firebase" -Color "Yellow" -Line "ready on 127.0.0.1:9099"
    }
  }

  # 3. Seed (idempotent)
  if (-not $NoSeed -and -not $NoMongo) {
    $goExe = Find-Executable -Name "go"
    if (-not $goExe) {
      Write-Prefixed -Prefix "seed" -Color "Red" -Line "go not found. Install Go 1.26+ first."
      exit 1
    }
    Write-Prefixed -Prefix "seed" -Color "Yellow" -Line "seeding MongoDB (idempotent)..."
    Push-Location $backendDir
    try {
      & $goExe run ./cmd/seed 2>&1 | ForEach-Object {
        Write-Prefixed -Prefix "seed" -Color "Yellow" -Line ("{0}" -f $_)
      }
      $seedCode = $LASTEXITCODE
    } finally {
      Pop-Location
    }
    if ($seedCode -ne 0) {
      Write-Prefixed -Prefix "seed" -Color "Red" -Line "seed failed with exit code $seedCode"
      exit 1
    }
  }

  # 4. Go backend (air live-reload)
  if (-not $NoServer) {
    if (Test-PortOpen -Port 8080) {
      Write-Prefixed -Prefix "server" -Color "Green" -Line "already running on :8080 (reusing)"
      if (-not $NoFirebase -and -not (Test-BackendEmulatorWired)) {
        Write-Prefixed -Prefix "server" -Color "Yellow" -Line "reused backend is not wired to the Firebase emulator; run '.\dev.cmd -Restart' if Google sign-in reports GOOGLE_CLIENT_ID is empty."
      }
    } else {
      $airExe = Find-Executable -Name "air" -PreferredPaths @(
        (Join-Path $env:USERPROFILE "scoop\apps\air\current\air.exe")
      )
      if (-not $airExe) {
        Write-Prefixed -Prefix "server" -Color "Red" -Line "air not found. Run 'scoop install air' or 'go install github.com/air-verse/air@latest'."
        exit 1
      }
      $airArgs = @("-c", ".air.toml")
      if (Test-Path -LiteralPath $dotenvPath) {
        $airArgs += @("-env_files", ('"{0}"' -f $dotenvPath))
      }
      Write-Prefixed -Prefix "server" -Color "Cyan" -Line "starting Go backend with air..."
      [void](Start-ServiceProcess -Name "server" -Prefix "server" -Color "Cyan" `
          -FilePath $airExe -Arguments $airArgs -WorkingDirectory $backendDir)
    }
  }

  # 5. Web admin (Vite)
  if (-not $NoWeb) {
    if (Test-PortOpen -Port 5173) {
      Write-Prefixed -Prefix "web" -Color "Magenta" -Line "already running on :5173 (reusing)"
      if (-not $NoFirebase -and -not (Test-WebEmulatorWired)) {
        Write-Prefixed -Prefix "web" -Color "Yellow" -Line "reused web server is not wired to the Firebase emulator; run '.\dev.cmd -Restart' to replace it."
      }
    } else {
      $npmCmd = Find-Executable -Name "npm.cmd"
      if (-not $npmCmd) {
        $npmCmd = Find-Executable -Name "npm"
      }
      if (-not $npmCmd) {
        Write-Prefixed -Prefix "web" -Color "Red" -Line "npm not found. Install Node.js 20+ first."
        exit 1
      }
      if (-not (Test-Path -LiteralPath (Join-Path $webDir "node_modules"))) {
        Write-Prefixed -Prefix "web" -Color "Yellow" -Line "installing web-admin dependencies (npm ci)..."
        Push-Location $webDir
        try {
          & $npmCmd ci
          $installCode = $LASTEXITCODE
        } finally {
          Pop-Location
        }
        if ($installCode -ne 0) {
          Write-Prefixed -Prefix "web" -Color "Red" -Line "npm ci failed with exit code $installCode"
          exit 1
        }
      }
      Write-Prefixed -Prefix "web" -Color "Magenta" -Line "starting Vite dev server..."
      [void](Start-ServiceProcess -Name "web" -Prefix "web" -Color "Magenta" `
          -FilePath "cmd.exe" -Arguments @("/d", "/c", "npm run dev") -WorkingDirectory $webDir)
    }
  }

  # Interactive Ctrl+C / Ctrl+D handling (so we can clean up process trees ourselves).
  $inputRedirected = $true
  $oldTreatCtrlC = $false
  try {
    $inputRedirected = [Console]::IsInputRedirected
    if (-not $inputRedirected) {
      $oldTreatCtrlC = [Console]::TreatControlCAsInput
      [Console]::TreatControlCAsInput = $true
    }
  } catch {
    $inputRedirected = $true
  }

  $notifiedServer = $false
  $notifiedWeb = $false
  $stop = $false

  try {
    while (-not $stop) {
      foreach ($tail in $tails) { Read-Tail -Tail $tail }

      if (-not $notifiedServer -and (Test-PortOpen -Port 8080)) {
        $notifiedServer = $true
        Write-Prefixed -Prefix "dev" -Color "Green" -Line "backend ready: http://localhost:8080/healthz"
      }
      if (-not $notifiedWeb -and (Test-PortOpen -Port 5173)) {
        $notifiedWeb = $true
        Write-Prefixed -Prefix "dev" -Color "Green" -Line "web ready: http://localhost:5173"
      }

      if (-not $inputRedirected) {
        try {
          while ([Console]::KeyAvailable) {
            $key = [Console]::ReadKey($true)
            $isCtrl = (($key.Modifiers -band [System.ConsoleModifiers]::Control) -ne 0)
            $isCtrlC = $isCtrl -and ($key.Key -eq [ConsoleKey]::C -or [int]$key.KeyChar -eq 3)
            $isCtrlD = $isCtrl -and ($key.Key -eq [ConsoleKey]::D -or [int]$key.KeyChar -eq 4)
            if ($isCtrlD) {
              $stop = $true
              $stopAll = $true
              break
            }
            if ($isCtrlC) {
              $stop = $true
              break
            }
          }
        } catch {
          # Console input closed/detached (e.g. terminal EOF) -> stop everything.
          $stop = $true
          $stopAll = $true
        }
      }

      if ($spawned.Count -gt 0) {
        $alive = 0
        foreach ($svc in $spawned) {
          if ($svc.Proc -and -not $svc.Proc.HasExited) { $alive++ }
        }
        if ($alive -eq 0) { $stop = $true }
      }

      if (-not $stop) { Start-Sleep -Milliseconds 150 }
    }
  } finally {
    # Flush any remaining output.
    Start-Sleep -Milliseconds 100
    foreach ($tail in $tails) { Read-Tail -Tail $tail }
    if (-not $inputRedirected) {
      try { [Console]::TreatControlCAsInput = $oldTreatCtrlC } catch {}
    }
  }
} finally {
  if ($spawned.Count -gt 0 -or $stopAll) {
    Write-Host ""
    Write-Prefixed -Prefix "dev" -Color "DarkGray" -Line "stopping services..."
  }
  for ($i = $spawned.Count - 1; $i -ge 0; $i--) {
    $svc = $spawned[$i]
    if ($svc.Proc -and -not $svc.Proc.HasExited) {
      try {
        & taskkill.exe /PID $svc.Proc.Id /T /F 2>$null | Out-Null
      } catch {}
      try {
        if (-not $svc.Proc.HasExited) { $svc.Proc.Kill() }
      } catch {}
    }
  }
  if ($stopAll) {
    # Ctrl+D / terminal EOF: also stop reused Dengler backend, web, and emulator listeners.
    $stopAllPorts = @(8080, 5173)
    if (-not $NoFirebase) { $stopAllPorts += @(9099, 4000) }
    Stop-DevStack -Ports $stopAllPorts -IncludeFirebase (-not $NoFirebase)
  }
}
