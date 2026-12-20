# Khởi động Công ty AI trên Windows 11. Chạy: powershell -ExecutionPolicy Bypass -File integration\windows\start.ps1
# Chỉ dùng thuê bao Claude Code: không API key, không --bare, không --dangerously-skip-permissions.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root

# 1. Node >= 22
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Write-Host 'Không thấy node trong PATH. Cài Node 22 trở lên (khuyến nghị 24) rồi chạy lại.' -ForegroundColor Red; exit 1 }
$major = [int](((& node --version) -replace '^v', '').Split('.')[0])
if ($major -lt 22) { Write-Host "Node hiện tại là v$major, cần từ 22 trở lên." -ForegroundColor Red; exit 1 }

# 2. claude trong PATH
if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
  Write-Host 'Không thấy claude trong PATH. Cài Claude Code và đăng nhập bằng tài khoản thuê bao (lệnh: claude).' -ForegroundColor Red
  exit 1
}
if ($env:ANTHROPIC_API_KEY) {
  Write-Host 'Cảnh báo: ANTHROPIC_API_KEY đang được đặt, Claude Code có thể tính phí theo API. Nên xóa biến này.' -ForegroundColor Yellow
}

# 3. Nhắc tắt usage credits
Write-Host ''
Write-Host 'NHẮC: vào claude.ai > Settings > Usage, tắt "Extra usage" / usage credits để không bị tính thêm tiền.' -ForegroundColor Yellow
Write-Host ''

# 4. Chạy máy chủ; mở trình duyệt khi có dòng "Văn phòng: URL"
$port = if ($env:COMPANY_PORT) { $env:COMPANY_PORT } else { '4317' }
$env:COMPANY_PORT = $port
# Xóa log cũ của lần chạy trước (chứa URL có token) nếu lần đó bị tắt đột ngột.
Get-ChildItem -Path $env:TEMP -Filter 'ai-company-*.log' -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
$log = Join-Path $env:TEMP ("ai-company-" + [guid]::NewGuid().ToString('N') + '.log')
$proc = Start-Process -FilePath $node.Source -ArgumentList 'app.mjs' -WorkingDirectory $root -NoNewWindow -PassThru -RedirectStandardOutput $log
$opened = $false
try {
  while (-not $proc.HasExited) {
    Start-Sleep -Milliseconds 500
    if (Test-Path $log) {
      $lines = Get-Content $log -ErrorAction SilentlyContinue
      if (-not $opened -and ($lines | Where-Object { $_ -match 'http://127\.0\.0\.1:\d+/\?token=\S+' })) {
        $url = [regex]::Match(($lines -join "`n"), 'http://127\.0\.0\.1:\d+/\?token=\S+').Value
        Write-Host 'Mở văn phòng trong trình duyệt (URL có token, không in ra màn hình).' -ForegroundColor Green
        Start-Process $url
        $opened = $true
      }
    }
  }
  if (Test-Path $log) { Get-Content $log | ForEach-Object { $_ -replace 'token=\S+', 'token=***' } | Write-Host }
} finally {
  if (-not $proc.HasExited) { & taskkill /PID $proc.Id /T /F | Out-Null }
  # F-11: file log chứa URL có token, luôn xóa.
  Remove-Item -LiteralPath $log -Force -ErrorAction SilentlyContinue
}
exit $proc.ExitCode
