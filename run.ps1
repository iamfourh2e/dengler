<#
.SYNOPSIS
    Run Dengler development services on Windows.
.EXAMPLE
    .\run.ps1
    .\run.ps1 dev
    .\run.ps1 dev-emulator
    .\run.ps1 server
    .\run.ps1 web
    .\run.ps1 test
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet("dev", "all", "dev-emulator", "mongo", "server", "web", "emulator", "seed", "test", "help")]
    [string]$Target = "dev"
)

$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$BackendDir = Join-Path $Root "backend"
$WebDir = Join-Path $Root "web-admin"

function Show-Help {
    Write-Host "Usage: .\run.ps1 [target]" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Targets:"
    Write-Host "  dev           Default: start MongoDB (if Docker is running), Go backend, and Vite web UI"
    Write-Host "  all           Alias for dev"
    Write-Host "  dev-emulator  Start Firebase Auth Emulator + Go backend + Vite web UI"
    Write-Host "  mongo         Start MongoDB 7 via Docker Compose"
    Write-Host "  server        Run Go gRPC + HTTP Gateway server"
    Write-Host "  web           Run React + Vite web app"
    Write-Host "  emulator      Start Firebase Auth Emulator (port 9099) + Emulator UI (4000)"
    Write-Host "  seed          Seed Cambodia checkpoints, safety zones, submissions, and accounts"
    Write-Host "  test          Run Go vet/tests (-race) and Web typecheck/build"
    Write-Host "  help          Show this help message"
}

function Start-MongoIfAvailable {
    $mongoListening = Get-NetTCPConnection -LocalPort 27017 -State Listen -ErrorAction SilentlyContinue
    if ($mongoListening) {
        Write-Host "[mongo] MongoDB already listening on port 27017." -ForegroundColor Green
        return
    }
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        Write-Host "[mongo] docker not found; assuming MongoDB is already available." -ForegroundColor Yellow
        return
    }
    cmd /c "docker info >nul 2>&1"
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[mongo] Docker daemon is not running; skipping MongoDB container." -ForegroundColor Yellow
        return
    }
    try {
        Write-Host "[mongo] Starting MongoDB container..." -ForegroundColor Green
        $proc = Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "docker compose up -d mongo >nul 2>&1" -WorkingDirectory $Root -NoNewWindow -PassThru
        if (-not $proc.WaitForExit(15000)) {
            Write-Host "[mongo] Timed out waiting for docker compose; continuing in background." -ForegroundColor Yellow
        } elseif ($proc.ExitCode -ne 0) {
            Write-Host "[mongo] docker compose up failed; continuing anyway." -ForegroundColor Yellow
        }
    }
    catch {
        Write-Host "[mongo] Could not start Docker MongoDB: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

function Stop-ExistingPortListeners {
    param([int[]]$Ports = @(50051, 8080, 5173))
    foreach ($port in $Ports) {
        $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        foreach ($conn in $conns) {
            if ($conn.OwningProcess -gt 4 -and $conn.OwningProcess -ne $PID) {
                Write-Host "[cleanup] Stopping existing process PID $($conn.OwningProcess) on port $port..." -ForegroundColor Yellow
                & taskkill /PID $conn.OwningProcess /T /F 2>$null | Out-Null
            }
        }
    }
}

function Stop-ProcessTree {
    param([System.Diagnostics.Process]$Process)
    if ($null -ne $Process -and -not $Process.HasExited) {
        & taskkill /PID $Process.Id /T /F 2>$null | Out-Null
    }
}

function Start-DevGroup {
    param(
        [switch]$WithEmulator
    )

    Start-MongoIfAvailable
    Stop-ExistingPortListeners -Ports @(50051, 8080, 5173)

    $procs = @()
    try {
        if ($WithEmulator) {
            Write-Host "Starting Dengler [firebase] (9099/4000) + [server] + [web]... (Ctrl+C stops all)" -ForegroundColor Cyan
            $fbCmd = if (Get-Command firebase -ErrorAction SilentlyContinue) {
                "firebase emulators:start --only auth"
            } else {
                "npx --yes firebase-tools emulators:start --only auth"
            }
            $procs += Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $fbCmd -WorkingDirectory $Root -NoNewWindow -PassThru

            $serverEnv = "set FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099&& set FIREBASE_PROJECT_ID=dengler-fc2a8&& go run ./cmd/server"
            $procs += Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $serverEnv -WorkingDirectory $BackendDir -NoNewWindow -PassThru

            $webEnv = "set VITE_FIREBASE_AUTH_EMULATOR_HOST=http://127.0.0.1:9099&& npm.cmd run dev"
            $procs += Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $webEnv -WorkingDirectory $WebDir -NoNewWindow -PassThru
        }
        else {
            Write-Host "Starting Dengler [server] + [web]... (Ctrl+C stops all)" -ForegroundColor Cyan
            $procs += Start-Process -FilePath "go" -ArgumentList "run", "./cmd/server" -WorkingDirectory $BackendDir -NoNewWindow -PassThru
            $procs += Start-Process -FilePath "npm.cmd" -ArgumentList "run", "dev" -WorkingDirectory $WebDir -NoNewWindow -PassThru
        }

        while ($true) {
            foreach ($p in $procs) {
                if ($p.HasExited) {
                    Write-Host "A dev process (PID $($p.Id)) exited with code $($p.ExitCode). Stopping remaining services..." -ForegroundColor Yellow
                    return
                }
            }
            Start-Sleep -Milliseconds 300
        }
    }
    finally {
        foreach ($p in $procs) {
            Stop-ProcessTree -Process $p
        }
    }
}

switch ($Target) {
    "help" {
        Show-Help
    }
    "mongo" {
        Push-Location $Root
        try {
            docker compose up -d mongo
            exit $LASTEXITCODE
        }
        finally {
            Pop-Location
        }
    }
    "server" {
        Push-Location $BackendDir
        try {
            go run ./cmd/server
            exit $LASTEXITCODE
        }
        finally {
            Pop-Location
        }
    }
    "web" {
        Push-Location $WebDir
        try {
            npm.cmd run dev
            exit $LASTEXITCODE
        }
        finally {
            Pop-Location
        }
    }
    "emulator" {
        Push-Location $Root
        try {
            if (Get-Command firebase -ErrorAction SilentlyContinue) {
                firebase emulators:start --only auth
            } else {
                npx --yes firebase-tools emulators:start --only auth
            }
            exit $LASTEXITCODE
        }
        finally {
            Pop-Location
        }
    }
    "seed" {
        Push-Location $BackendDir
        try {
            go run ./cmd/seed
            exit $LASTEXITCODE
        }
        finally {
            Pop-Location
        }
    }
    "test" {
        Push-Location $BackendDir
        try {
            go vet ./...
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            go test -race ./...
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        }
        finally {
            Pop-Location
        }

        Push-Location $WebDir
        try {
            npm.cmd run typecheck
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            npm.cmd run build
            exit $LASTEXITCODE
        }
        finally {
            Pop-Location
        }
    }
    "dev-emulator" {
        Start-DevGroup -WithEmulator
    }
    default {
        Start-DevGroup
    }
}

