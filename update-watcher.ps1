# Host-side update watcher for DiffractoBase on Windows PowerShell.
# Usage: .\update-watcher.ps1

$ErrorActionPreference = "Continue"
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ComposeFile = Join-Path $ProjectDir "docker-compose.yml"
$PollSeconds = 5

Write-Host "==> DiffractoBase update watcher started for $ProjectDir" -ForegroundColor Green
Write-Host "==> Watching /app/data/updates/pending.json every ${PollSeconds}s. Leave this window open (Ctrl+C to stop)." -ForegroundColor DarkGray

while ($true) {
    docker compose -f $ComposeFile exec -T backend test -f /app/data/updates/pending.json 2>$null
    if ($LASTEXITCODE -eq 0) {
        $markerRaw = (docker compose -f $ComposeFile exec -T backend cat /app/data/updates/pending.json) -join "`n"
        $marker = $markerRaw | ConvertFrom-Json

        if ($marker.scheduledApplyAtUtc) {
            $target = [DateTime]::Parse($marker.scheduledApplyAtUtc).ToUniversalTime()
            $waitSec = [int][Math]::Ceiling(($target - [DateTime]::UtcNow).TotalSeconds)
            if ($waitSec -gt 0) {
                Write-Host "==> Update scheduled in ${waitSec}s. Waiting..." -ForegroundColor Yellow
                Start-Sleep -Seconds $PollSeconds
                continue
            }
        }

        Write-Host "==> Applying pending ZIP update..." -ForegroundColor Cyan
        $tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("diffractobase_upd_" + [Guid]::NewGuid().ToString("N"))
        New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
        $tmpZip = Join-Path $tmpDir "pending.zip"

        docker compose -f $ComposeFile cp backend:/app/data/updates/pending.zip $tmpZip
        docker compose -f $ComposeFile exec -T backend rm -f /app/data/updates/pending.json /app/data/updates/pending.zip

        Write-Host "==> Extracting archive into $ProjectDir ..."
        Expand-Archive -Path $tmpZip -DestinationPath $ProjectDir -Force
        Remove-Item -Recurse -Force $tmpDir

        Write-Host "==> Rebuilding and force-restarting containers..." -ForegroundColor Cyan
        Push-Location $ProjectDir
        docker compose up -d --build --force-recreate
        Pop-Location

        Write-Host "==> Update applied successfully!" -ForegroundColor Green
    }

    Start-Sleep -Seconds $PollSeconds
}
