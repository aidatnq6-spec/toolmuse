# Starts everything Muse needs on this Windows machine and opens it in the browser.
# The desktop shortcut runs this file. Closing the window stops Muse (Postgres keeps running).
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = 'Muse'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$url = 'http://localhost:3100'
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
$logs = Join-Path $root 'storage-dev\logs'
Set-Location $root
New-Item -ItemType Directory -Force $logs | Out-Null

function Test-Listening($port) {
  [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}
function Test-Node($entry) {
  $mine = [regex]::Escape($root)
  [bool](Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -match $mine -and $_.CommandLine -match $entry })
}
function Test-Worker { Test-Node 'src/worker/index\.ts' }
function Test-Runner { Test-Node 'src[\\/]runner[\\/]index\.ts' }
# The build machine runner starts only once a connection code is in .env (Cài đặt › Máy dựng).
function Test-RunnerToken {
  (Test-Path "$root\.env") -and [bool](Select-String -Path "$root\.env" -Pattern '^\s*MUSE_RUNNER_TOKEN=\S' -Quiet)
}
$started = @{}
function Start-Part($name, $script) {
  Write-Host "  Đang bật $name..."
  $started[$name] = Start-Process npm.cmd -ArgumentList "run $script" -NoNewWindow -PassThru `
    -RedirectStandardOutput "$logs\$name.log" -RedirectStandardError "$logs\$name.err.log"
}

try {
  Write-Host "`n  MUSE`n" -ForegroundColor Yellow

  if (-not (Test-Listening 5433)) {
    Write-Host '  Đang bật cơ sở dữ liệu...'
    Start-Process "$pgBin\pg_ctl.exe" -ArgumentList '-D storage-dev/pg -l storage-dev/pg.log -o "-p 5433" start' -WindowStyle Hidden
  }
  $ready = $false
  for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
    & "$pgBin\pg_isready.exe" -q -h localhost -p 5433
    $ready = $LASTEXITCODE -eq 0
    if (-not $ready) { Start-Sleep 1 }
  }
  if (-not $ready) { throw 'Cơ sở dữ liệu không bật được. Xem storage-dev\pg.log' }

  if (-not (Test-Listening 9000)) { Start-Part 'storage' 'dev:s3' }
  if (-not (Test-Worker)) { Start-Part 'worker' 'worker' }
  if (-not (Test-Listening 3100)) { Start-Part 'web' 'dev' }
  if ((Test-RunnerToken) -and -not (Test-Runner)) { Start-Part 'runner' 'runner' }

  $ready = $false
  for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
    try { Invoke-WebRequest "$url/dang-nhap" -UseBasicParsing -TimeoutSec 30 | Out-Null; $ready = $true }
    catch { Start-Sleep 1 }
  }
  if (-not $ready) { throw "Trang web không mở được. Xem $logs\web.err.log" }
  Start-Process $url
} catch {
  Write-Host "`n  LỖI: $($_.Exception.Message)" -ForegroundColor Red
  Read-Host '  Nhấn Enter để đóng'
  exit 1
}

if ($started.Count -eq 0) { exit }  # already running: only open the browser

Write-Host "`n  Muse đang chạy: $url" -ForegroundColor Green
Write-Host '  Thu nhỏ cửa sổ này khi làm việc. Đóng cửa sổ là tắt Muse.'
while ($started.Count) {
  Start-Sleep 3
  $Host.UI.RawUI.WindowTitle = 'Muse'  # Next.js renames the window
  foreach ($name in @($started.Keys)) {
    if ($started[$name].HasExited) {
      Write-Host "  Phần '$name' đã dừng. Đóng cửa sổ rồi mở lại Muse. Log: $logs\$name.err.log" -ForegroundColor Red
      $started.Remove($name)
    }
  }
}
Read-Host '  Nhấn Enter để đóng'
