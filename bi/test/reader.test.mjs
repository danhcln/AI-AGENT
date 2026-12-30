// Kiểm thử phần tính giờ của zalo-reader.ps1, không cần Zalo. Chỉ chạy trên Windows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
