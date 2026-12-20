# Tải lại repo nguồn tham khảo vào research\<tên> đúng commit đã nghiên cứu (docs\01).
# Dùng: powershell -ExecutionPolicy Bypass -File scripts\fetch-research.ps1 [-Name ai-ceo-framework|agency-agents|paperclip|my-virtual-office|agent-office|hermes-virtual-office|all]
# Mặc định: ai-ceo-framework và agency-agents. Không xóa thư mục đã có đúng commit.
param([string]$Name = 'default')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sources = @(
  @{ Name = 'ai-ceo-framework';  Url = 'https://github.com/JOINCLASS/ai-ceo-framework.git';   Commit = 'f8c32d3601e44741ab8a1e5d2c7585c3d2496042'; Default = $true },
  @{ Name = 'agency-agents';     Url = 'https://github.com/msitarzewski/agency-agents.git';   Commit = 'dca2ec4dfad654e7e0b355786aa79566ecdeb7d1'; Default = $true },
  @{ Name = 'paperclip';         Url = 'https://github.com/paperclipai/paperclip.git';        Commit = 'd5be71cd47ba12480da84d60c89a0e211f85868f'; Default = $false },
  @{ Name = 'my-virtual-office'; Url = 'https://github.com/eliautobot/my-virtual-office.git'; Commit = '247e6b8d2efcb058c01211f453fb5285f8cdce66'; Default = $false },
  @{ Name = 'agent-office';          Url = 'https://github.com/Munizada/agent-office.git';            Commit = '228080bc0a8786b19e3eceebf416e2ceb02b3a16'; Default = $false },
  @{ Name = 'hermes-virtual-office'; Url = 'https://github.com/JuniorXcoder/hermes-virtual-office.git'; Commit = '1d23350d7df734b551bea52167d02aeaf23158e2'; Default = $false }
)
foreach ($s in $sources) {
  $pick = ($Name -eq 'all') -or ($Name -eq $s.Name) -or ($Name -eq 'default' -and $s.Default)
  if (-not $pick) { continue }
  $dir = Join-Path $root "research\$($s.Name)"
  if (Test-Path (Join-Path $dir '.git')) {
    $head = (git -C $dir rev-parse HEAD) 2>$null
    if ($head -eq $s.Commit) { Write-Host "$($s.Name): đã có"; continue }
  }
  if (Test-Path $dir) {
    Write-Host "$($s.Name): thư mục đã tồn tại nhưng không đúng commit, bỏ qua để không xóa nhầm: $dir"
    continue
  }
  New-Item -ItemType Directory -Force $dir | Out-Null
  git -C $dir init -q
  git -C $dir remote add origin $s.Url
  git -C $dir fetch -q --depth 1 origin $s.Commit
  git -C $dir checkout -q FETCH_HEAD
  Write-Host "$($s.Name): xong"
}
