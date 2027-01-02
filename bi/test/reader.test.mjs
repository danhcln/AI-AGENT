// Kiểm thử phần tính giờ của zalo-reader.ps1, không cần Zalo. Chỉ chạy trên Windows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const reader = fileURLToPath(new URL('../zalo-reader.ps1', import.meta.url));

// Lấy đúng các hàm cần thử từ cây cú pháp, giả lập "bây giờ" là 30/12/2026 16:20.
const script = String.raw`
$ast = [Management.Automation.Language.Parser]::ParseFile($env:BI_READER, [ref]$null, [ref]$null)
foreach ($n in 'ConvertTo-Plain', 'Get-LatestTime', 'Get-RangeState') {
  . ([scriptblock]::Create($ast.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq $n }, $true).Extent.Text))
}
$clockNow = [datetime]'2026-12-30T16:20:00'
function Get-Date { param($Year, $Month, $Day, $Hour, $Minute, $Second) if ($Year) { New-Object datetime $Year, $Month, $Day, $Hour, $Minute, $Second } else { $clockNow } }
$today = $clockNow.Date
$out = foreach ($c in ($env:BI_CASES | ConvertFrom-Json)) { Get-RangeState $c[0] $today.AddDays($c[1]) $today.AddDays($c[2]) }
$out -join ','`;

const TODAY = [0, 1];
const YESTERDAY = [-1, 0];
const TWO_DAYS = [-1, 1];
const CASES = [
  ['15 phút', TODAY, 'in'],
  ['5 giờ', TODAY, 'in'],
  ['16 giờ', TODAY, 'maybe'], // 23:20 hôm qua đến 00:20 hôm nay
  ['20 giờ', TODAY, 'old'],
  ['Hôm qua', TODAY, 'old'],
  ['Hôm qua', YESTERDAY, 'in'],
  ['20 giờ', YESTERDAY, 'in'],
  ['3 giờ', YESTERDAY, 'later'],
  ['2 ngày', TWO_DAYS, 'old'],
  ['Hôm qua', TWO_DAYS, 'in'],
  ['27/11', TODAY, 'old'],
  ['chữ lạ', TODAY, 'maybe'],
];

test('nhãn giờ của Zalo so với khoảng cần đọc', { skip: process.platform !== 'win32' }, () => {
  // Chuyển chữ có dấu thành \uXXXX để không phụ thuộc bảng mã của máy.
  const cases = JSON.stringify(CASES.map(([t, r]) => [t, ...r])).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const p = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
    encoding: 'utf8', env: { ...process.env, BI_READER: reader, BI_CASES: cases },
  });
  assert.deepEqual(p.stdout.trim().split(','), CASES.map((c) => c[2]), p.stderr);
});

// Các trạng thái lúc Zalo đang tải, đăng nhập, ở mục khác: dựng cây giao diện giả, chạy đúng các hàm chờ của bộ đọc.
const waitScript = String.raw`
$ast = [Management.Automation.Language.Parser]::ParseFile($env:BI_READER, [ref]$null, [ref]$null)
foreach ($n in $ast.FindAll({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] }, $true)) {
  if ($n.Name -notin 'Initialize-Native', 'Get-Snap', 'Get-ZaloAge', 'Write-Result', 'Invoke-Wake') { . ([scriptblock]::Create($n.Extent.Text)) }
}
Add-Type -TypeDefinition 'using System; public static class BiWin { public static int Hidden; public static IntPtr FindMain(int[] p) { return Hidden-- > 0 ? IntPtr.Zero : new IntPtr(7); } public static void StartCloak() { } }'
Add-Type -AssemblyName UIAutomationClient
$Allowed = @{ row = '\bconv-item\b.*\bconv-rel\b'; tab = '\btab-item\b'; search = '\bz--btn--v2\b.*\bbtn-tertiary-neutral\b.*\bgrid-item\b' }
$FreshSec = 90; $SettleSec = 0.6; $BareNodes = 5   # cây giả chỉ vài phần tử
# Mỗi nút: độ sâu, class, id, chữ (có chữ là nút văn bản).
function New-Tree($rows) {
  $l = New-Object Collections.ArrayList
  foreach ($r in $rows) { [void]$l.Add([pscustomobject]@{ I = $l.Count; End = 0; Depth = $r[0]; Cls = $r[1]; Id = $r[2]; Name = [string]$r[3]; IsText = [bool]$r[3]; IsPassword = $r[1] -eq 'pw'; Top = 0; Bottom = 10; El = $null }) }
  for ($i = 0; $i -lt $l.Count; $i++) { $j = $i + 1; while ($j -lt $l.Count -and $l[$j].Depth -gt $l[$i].Depth) { $j++ }; $l[$i].End = $j }
  , $l
}
function New-Nav($icon) { @(1, 'nav__tabs', 'main-tab'), @(2, 'clickable leftbar-tab flx rel selected', ''), @(3, $icon, ''), @(2, 'clickable leftbar-tab flx rel', ''), @(3, 'fa fa-Setting_28_Line', '') }
$chats = New-Nav 'fa fa-Message_28_Filled'
$bar = @(1, 'flx', 'sidebarNav'), @(2, 'h100 tab-item selected', ''), @(3, '', '', 'Tat ca'), @(2, 'filter-preview-v2 label-filter-preview', '')
$trees = @{
  boot = New-Tree @(, @(0, 'Chrome_WidgetWin_1', ''))
  ready = New-Tree (@(, @(0, '', '')) + $chats + $bar + @(@(2, 'ReactVirtualized__Grid', 'conversationList'), @(3, 'conv-item conv-rel', ''), @(4, 'truncate', ''), @(5, '', '', 'A')))
  empty = New-Tree (@(, @(0, '', '')) + $chats + $bar + @(, @(2, 'fa fa-empty-list', '')))
  nolist = New-Tree (@(, @(0, '', '')) + $chats + $bar)
  contact = New-Tree (@(, @(0, '', '')) + (New-Nav 'fa fa-Contact_28_Filled'))
  search = New-Tree (@(, @(0, '', '')) + $chats + $bar + @(@(2, 'gridv2', 'contact-search'), @(3, 'z--btn--v2 btn-tertiary-neutral medium grid-item', ''), @(4, '', '', 'Dong'), @(2, 'virtualized', 'conversationList'), @(2, 'win32', 'searchResultList'), @(3, 'win32', 'searchResultList')))
  login = New-Tree @(@(0, '', ''), @(1, 'pw', ''))
}
$script:step = 0
function Get-Snap { $k = $script:plan[[Math]::Min($script:step, $script:plan.Count - 1)]; $script:step++; if ($k -eq 'boom') { throw 'gone' }; , $trees[$k] }
function Get-ZaloAge($p) { $script:age }
function Invoke-Safe($node, $kind) { $script:clicks += $kind }
function Invoke-Wake($n) { $script:clicks += 'wake'; $script:woke = @{ before = $n; after = 0 }; if ($script:afterWake) { $script:plan = @($script:afterWake); $script:step = 0 } }
function Get-Process { if ($script:none -gt 0) { $script:none-- } else { [pscustomobject]@{ Id = 1 } } }
function Get-ZaloPath { if (!$script:noexe) { 'C:\Zalo.exe' } }
function Wait-Watcher { $true }
function Open-Zalo($path) { $script:clicks += 'start' }
$out = foreach ($c in ($env:BI_CASES | ConvertFrom-Json)) {
  $script:plan = @($c.plan); $script:age = $c.age; $script:step = 0; $script:clicks = @(); $script:root = 1; $script:hwnd = [IntPtr]7
  $script:launched = $false; $script:woke = $null; $script:extraSec = 0; $script:afterWake = $c.wake; $script:none = [int]$c.none; $script:noexe = [bool]$c.noexe
  [BiWin]::Hidden = [int]$c.hidden; $ReadySec = $c.limit; $clock = [Diagnostics.Stopwatch]::StartNew()
  try { if ($c.hidden -or $c.none) { $script:hwnd = Wait-Window }; Wait-Ready @(1); (@('ready') + $script:clicks) -join '+' } catch { if ($_.Exception.Data['code']) { $_.Exception.Data['code'] } else { "$_" } }
}
$out -join ','`;

const WAITS = [
  { name: 'đã sẵn sàng', plan: ['ready'], want: 'ready' },
  { name: 'vừa mở, danh sách hiện dần', plan: ['boot', 'boot', 'nolist', 'ready'], age: 16, want: 'ready' },
  { name: 'thoáng qua màn hình đăng nhập', plan: ['login', 'contact', 'ready'], age: 16, want: 'ready' },
  { name: 'danh sách trống vẫn là sẵn sàng', plan: ['empty'], want: 'ready' },
  { name: 'đang ở Danh bạ', plan: ['contact'], want: 'NOT_IN_CHATS' },
  { name: 'ô tìm kiếm còn mở thì đóng một lần', plan: ['search', 'search', 'search', 'ready'], want: 'ready+search' },
  { name: 'ô tìm kiếm không đóng được', plan: ['search'], want: 'NOT_IN_CHATS' },
  { name: 'chưa đăng nhập', plan: ['login'], want: 'ZALO_LOCKED' },
  { name: 'mới mở mà tải quá hạn', plan: ['boot'], age: 16, limit: 0.7, want: 'ZALO_LOADING' },
  { name: 'chạy lâu mà chỉ có khung cửa sổ thì đánh thức rồi đọc', plan: ['boot'], wake: ['boot', 'ready'], want: 'ready+wake' },
  { name: 'đánh thức mà vẫn chỉ có khung cửa sổ', plan: ['boot'], wake: ['boot'], limit: 1.5, want: 'ZALO_ASLEEP' },
  { name: 'đánh thức xong thì ra màn hình đăng nhập', plan: ['boot'], wake: ['login'], want: 'ZALO_LOCKED' },
  { name: 'vừa mở mà chưa có danh sách', plan: ['nolist'], age: 16, limit: 0.7, want: 'ZALO_LOADING' },
  { name: 'chạy lâu mà không có danh sách', plan: ['nolist'], limit: 0.7, want: 'UNKNOWN_LAYOUT' },
  { name: 'ẩn ở khay thì tự mở lại một lần', plan: ['ready'], hidden: 3, want: 'ready+start' },
  { name: 'ẩn ở khay mà không có file để bật', plan: ['ready'], hidden: 99, noexe: true, want: 'ZALO_HIDDEN' },
  { name: 'chưa chạy thì tự bật rồi chờ tải', plan: ['boot', 'nolist', 'ready'], age: 5, none: 3, hidden: 2, want: 'ready+start' },
  { name: 'chưa chạy mà không có file để bật', plan: ['ready'], none: 99, noexe: true, want: 'ZALO_NOT_RUNNING' },
  { name: 'tự bật mà ra màn hình đăng nhập', plan: ['login'], age: 5, none: 1, want: 'ZALO_LOCKED' },
  { name: 'vừa mở, cửa sổ hiện sau', plan: ['ready'], age: 5, hidden: 3, want: 'ready' },
];

test('chờ Zalo tải xong và gọi đúng tên trạng thái', { skip: process.platform !== 'win32' }, async () => {
  // Mỗi trạng thái phải chờ thật vài giây: chia cho 4 tiến trình độc lập chạy cùng lúc.
  const run = (cases) => new Promise((resolve, reject) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
      windowsHide: true, env: { ...process.env, BI_READER: reader, BI_CASES: JSON.stringify(cases.map(({ plan, wake = null, age = 9999, hidden = 0, limit = 25, none = 0, noexe = false }) => ({ plan, wake, age, hidden, limit, none, noexe }))) },
    });
    let out = ''; let err = '';
    p.stdout.setEncoding('utf8').on('data', (d) => { out += d; }); p.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    p.on('error', reject); p.on('close', () => resolve({ got: out.trim().split(','), err }));
    p.stdin.end(`& {${waitScript}\n}\n\n`.replace(/^#.*$/gm, ''));
  });
  const parts = [0, 1, 2, 3].map((k) => WAITS.filter((_, i) => i % 4 === k));
  const results = await Promise.all(parts.map(run));
  parts.forEach((cases, k) => assert.deepEqual(results[k].got, cases.map((c) => c.want), results[k].err));
});
