# Запуск n8n + бесплатного туннеля Cloudflare (чтобы Telegram и форма сайта достучались до n8n)
$ErrorActionPreference = 'Stop'
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')

$log = Join-Path $env:TEMP 'atlas-tunnel.log'
Remove-Item $log -ErrorAction SilentlyContinue

Write-Host 'Запускаю туннель...'
$tunnel = Start-Process cloudflared -ArgumentList 'tunnel','--url','http://localhost:5678','--no-autoupdate' `
  -RedirectStandardError $log -WindowStyle Hidden -PassThru

$url = $null
for ($i = 0; $i -lt 60 -and -not $url; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Path $log) {
    $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
    if ($m) { $url = $m.Matches[0].Value }
  }
}
if (-not $url) { Write-Host 'Туннель не поднялся, см.' $log; Stop-Process $tunnel; exit 1 }

Write-Host "Публичный адрес: $url"
$env:N8N_WEBHOOK_URL = "$url/"
$env:WEBHOOK_URL = "$url/"
$env:N8N_PROXY_HOPS = '1'
$env:GENERIC_TIMEZONE = 'Asia/Tashkent'
$env:TZ = 'Asia/Tashkent'
$env:N8N_DEFAULT_LOCALE = 'en'
$env:N8N_DIAGNOSTICS_ENABLED = 'false'
$env:N8N_RUNNERS_ENABLED = 'true'

Write-Host 'Запускаю n8n: открой http://localhost:5678 (окно не закрывай)'
$n8nCmd = (Get-Command n8n.cmd -ErrorAction Stop).Source
$n8n = Start-Process $n8nCmd -ArgumentList 'start' -NoNewWindow -PassThru
try {
  # Адрес туннеля новый при каждом запуске — переподключаем сценарии, чтобы Telegram узнал новый адрес
  for ($i = 0; $i -lt 120; $i++) {
    Start-Sleep -Seconds 2
    try { Invoke-WebRequest 'http://localhost:5678/healthz' -UseBasicParsing -TimeoutSec 3 | Out-Null; break } catch {}
  }
  Start-Sleep -Seconds 5
  foreach ($id in 'atlasLeadsMain01', 'atlasControl0001') {
    n8n unpublish:workflow --id=$id *> $null
  }
  Start-Sleep -Seconds 20
  foreach ($id in 'atlasLeadsMain01', 'atlasControl0001') {
    n8n publish:workflow --id=$id *> $null
  }
  Start-Sleep -Seconds 15
  Write-Host "Готово. Лендинг: $url/webhook/atlas"
  Wait-Process -Id $n8n.Id
} finally {
  Stop-Process $tunnel -ErrorAction SilentlyContinue
  Stop-Process -Id $n8n.Id -ErrorAction SilentlyContinue
}
