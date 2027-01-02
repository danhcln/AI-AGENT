# Bộ đọc app Zalo cho Bi: CHỈ ĐỌC, qua Windows UI Automation. Hợp đồng JSON: bi/README.md.
# Không dùng chuột. Chỉ gọi Invoke lên năm loại phần tử: hàng chat, nút lọc "Phân loại", mục nhãn trong menu lọc, tab Tất cả/Chưa đọc, nút Đóng của ô tìm kiếm.
# Không gửi phím nào ngoài Escape (chỉ để đóng menu lọc, khi Zalo đang ở trước).
param(
  [string]$Label = '',
  [string]$Day = 'today',
  [string]$Person = '',
  [int]$MaxChats = 12,
  [switch]$PreviewOnly,
  [switch]$SkipUnread,
  [switch]$Restore,           # nội bộ: chỉ cho cửa sổ Zalo hiện lại nếu còn trong suốt, xem "Che Zalo"
  [int]$After = 0             # nội bộ, đi với -Restore: chờ tiến trình này dừng trước
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$clock = [Diagnostics.Stopwatch]::StartNew()
$BudgetSec = 110            # zalo.mjs dừng ở 150 giây; phải còn thời gian để bỏ lọc
$ReadySec = 25              # hạn chờ Zalo tải xong, tính từ lúc bộ đọc chạy
$SettleSec = 3              # màn hình đăng nhập hay mục khác phải đứng yên ngần này giây mới tin
$FreshSec = 90              # Zalo mở chưa quá ngần này giây thì coi là còn đang tải
$BareNodes = 30             # cây giao diện ít hơn ngần này phần tử là chỉ có khung cửa sổ (đo được 12), chưa có nội dung
$WakeSec = 10               # hạn chờ nội dung hiện ra sau khi đánh thức Zalo
$MaxMessages = 120
# Mở chat làm Zalo bật khỏi thu nhỏ và nhảy lên trước. Người dùng không muốn Zalo hiện lên lúc nào, nên chỉ mở khi cửa sổ Zalo
# đang trong suốt, xem "Che Zalo". $false: chỉ đọc dòng xem trước.
$OpenChats = $true
$warnings = New-Object Collections.ArrayList

function Write-Result($obj) {
  $bytes = (New-Object Text.UTF8Encoding $false).GetBytes((ConvertTo-Json $obj -Depth 8 -Compress))
  $o = [Console]::OpenStandardOutput(); $o.Write($bytes, 0, $bytes.Length); $o.Flush()
}
function Stop-With([string]$code, [string]$message) { $e = New-Object Exception $message; $e.Data['code'] = $code; throw $e }
function Add-Warning([string]$w) { if (-not $warnings.Contains($w)) { [void]$warnings.Add($w) } }

function Initialize-Native {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
  $refs = [Windows.Automation.AutomationElement].Assembly.Location, [Windows.Automation.ControlType].Assembly.Location, [Windows.Rect].Assembly.Location
  Add-Type -ReferencedAssemblies $refs -TypeDefinition @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Windows.Automation;
public class BiNode { public int I, End, Depth, Parent; public string Cls, Id, Name; public bool IsText, IsPassword; public double Top, Bottom; public AutomationElement El; }
public static class BiWin {
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint s, t; }
  delegate bool CB(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII l);
  [DllImport("user32.dll")] static extern bool EnumWindows(CB c, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] struct WP { public int len, flags, show, minX, minY, maxX, maxY, l, t, r, b; }
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref WP p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int g, uint f);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
  [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
  [DllImport("user32.dll")] static extern bool GetCursorPos(out PT p);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  static int[] pids = new int[0];
  // ---- Che cửa sổ Zalo: trong suốt hoàn toàn. Cửa sổ Zalo vốn là loại layered nên không phải đổi kiểu cửa sổ.
  // Độ trong ban đầu được ghi ra file trước khi đổi, để tiến trình khác trả lại được nếu bộ đọc bị dừng ngang. File chỉ có số.
  [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr h, out uint key, out byte a, out uint f);
  [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte a, uint f);
  static readonly string veilFile = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "bi-zalo-veil.txt");
  static readonly object veilLock = new object();
  static volatile bool veiling; public static int Resets;
  public static volatile bool Taken;   // người dùng tự mở Zalo trong lúc đọc: cửa sổ là của họ, không thu nhỏ lại
  public static bool Veiled(IntPtr h) { uint k, f; byte a; return GetLayeredWindowAttributes(h, out k, out a, out f) && (f & 2) != 0 && a == 0; }
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  static readonly List<IntPtr> targets = new List<IntPtr>();
  public static bool Veil(IntPtr h) {
    lock (veilLock) {
      if (own || (GetWindowLong(h, -20) & 0x80000) == 0) return false;
      if (!targets.Contains(h)) {
        uint k, f; byte a; if (!GetLayeredWindowAttributes(h, out k, out a, out f)) { k = 0; a = 255; f = 2; }
        uint p; GetWindowThreadProcessId(h, out p);
        System.IO.File.AppendAllText(veilFile, string.Join(",", new object[] { h.ToInt64(), p, k, a, f }) + "\n"); targets.Add(h);
      }
      veiling = true; SetLayeredWindowAttributes(h, 0, 0, 2); return Veiled(h);
    }
  }
  // Vừa bật khỏi thu nhỏ thì Zalo tự đặt lại độ trong của nó: giữ liên tục, và đẩy cửa sổ xuống dưới cùng để các cửa sổ khác che nó.
  static void Sink() { lock (veilLock) foreach (var h in targets) if (IsWindowVisible(h) && !IsIconic(h)) SetWindowPos(h, new IntPtr(1), 0, 0, 0, 0, 0x4013); }
  static void Hold() {
    if (!System.Threading.Monitor.TryEnter(veilLock)) return;
    try { if (veiling) foreach (var h in targets) if (!Veiled(h) && SetLayeredWindowAttributes(h, 0, 0, 2)) { Resets++; Sink(); } } finally { System.Threading.Monitor.Exit(veilLock); }
  }
  // Bộ đọc đã dừng: giữ thêm một lúc vì lần bấm cuối có thể còn làm Zalo bật lên trễ.
  public static void HoldFor(int ms) {
    if (!System.IO.File.Exists(veilFile)) return;
    foreach (var l in System.IO.File.ReadAllLines(veilFile)) { long n; if (long.TryParse(l.Split(',')[0], out n) && IsZalo(new IntPtr(n))) targets.Add(new IntPtr(n)); }
    timeBeginPeriod(1); veiling = true; var w = System.Diagnostics.Stopwatch.StartNew(); while (w.ElapsedMilliseconds < ms) { Hold(); System.Threading.Thread.Sleep(2); }
  }
  // Thu nhỏ lại trong lúc còn trong suốt rồi mới trả độ trong.
  public static void Unveil() {
    lock (veilLock) {
      veiling = false; cloaking = false; targets.Clear(); if (!System.IO.File.Exists(veilFile)) return;
      foreach (var l in System.IO.File.ReadAllLines(veilFile)) {
        var v = l.Split(','); long n; uint p0, k, f, p; byte a;
        if (v.Length != 5 || !long.TryParse(v[0], out n) || !uint.TryParse(v[1], out p0) || !uint.TryParse(v[2], out k) || !byte.TryParse(v[3], out a) || !uint.TryParse(v[4], out f)) continue;
        var h = new IntPtr(n); GetWindowThreadProcessId(h, out p); if (p != p0 || !IsZalo(h)) continue;
        if (!Taken && IsWindowVisible(h) && !IsIconic(h)) {
          SetLayeredWindowAttributes(h, 0, 0, 2); ShowWindow(h, 7);
          for (int i = 0; i < 50 && !IsIconic(h); i++) System.Threading.Thread.Sleep(20);
          System.Threading.Thread.Sleep(400);
        }
        SetLayeredWindowAttributes(h, k, a, f);
      }
      System.IO.File.Delete(veilFile);
    }
  }
  // Bộ đọc tự bật Zalo: che và thu nhỏ mọi cửa sổ chính của Zalo ngay khi nó được tạo, thường là trước khi nó hiện.
  static volatile bool cloaking;
  public static void StartCloak() {
    cloaking = true; timeBeginPeriod(1);
    var th = new System.Threading.Thread(() => {
      while (cloaking) {
        EnumWindows((h, l) => {
          if (!IsZalo(h)) return true;
          var s = new StringBuilder(64); GetWindowText(h, s, 64); var t = s.ToString(); if (t != "Zalo" && !t.StartsWith("Zalo - ")) return true;
          if (!Veiled(h)) Veil(h);
          if (!own && !waking && IsWindowVisible(h) && !IsIconic(h)) ShowWindow(h, 7);
          return true;
        }, IntPtr.Zero);
        System.Threading.Thread.Sleep(2);
      }
    });
    th.IsBackground = true; th.Priority = System.Threading.ThreadPriority.AboveNormal; th.Start();
  }
  public static void StopCloak() { cloaking = false; }
  // ---- Đánh thức Zalo: khôi phục cửa sổ (không kích hoạt) trong lúc trong suốt và nằm dưới cùng, rồi thu nhỏ lại.
  // SW_SHOWNOACTIVATE làm mất dấu "đang phóng to" của cửa sổ thu nhỏ, nên lúc thu nhỏ phải đặt lại đúng vị trí đã lưu.
  [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr h, ref WP p);
  static volatile bool waking; static WP slept;
  public static bool Wake(IntPtr h) {
    lock (veilLock) {
      if (own || Taken || !Veiled(h)) return false;
      if (!IsIconic(h)) { ShowWindow(h, 7); for (int i = 0; i < 50 && !IsIconic(h); i++) System.Threading.Thread.Sleep(20); }
      slept = new WP(); slept.len = 44; if (!IsIconic(h) || !GetWindowPlacement(h, ref slept)) return false;
      waking = true; MarkClick(); ShowWindow(h, 4); SetLayeredWindowAttributes(h, 0, 0, 2); Sink(); return true;
    }
  }
  public static bool Doze(IntPtr h) {
    lock (veilLock) {
      if (!waking) return true;
      try {
        if (own || Taken) return true;   // người dùng vừa tự mở Zalo: cửa sổ là của họ
        slept.show = 7; SetWindowPlacement(h, ref slept);
        for (int i = 0; i < 50 && !IsIconic(h); i++) System.Threading.Thread.Sleep(20);
        return IsIconic(h);
      } finally { waking = false; }
    }
  }
  // Zalo có thể đưa một cửa sổ con ẩn lên trước: quy về cửa sổ gốc, và mọi cửa sổ thuộc tiến trình Zalo đều là Zalo.
  static IntPtr Root(IntPtr h) { var r = h == IntPtr.Zero ? h : GetAncestor(h, 2); return r == IntPtr.Zero ? h : r; }
  public static IntPtr Front() { return Root(GetForegroundWindow()); }
  // Zalo bật sau khi bộ đọc chạy thì số tiến trình chưa có trong pids: tra theo tên, mỗi tiến trình một lần.
  static readonly Dictionary<uint, bool> known = new Dictionary<uint, bool>();
  static bool IsZalo(IntPtr h) {
    uint p; GetWindowThreadProcessId(h, out p); if (p == 0) return false; if (Array.IndexOf(pids, (int)p) >= 0) return true;
    lock (known) { bool z; if (!known.TryGetValue(p, out z)) { try { using (var q = System.Diagnostics.Process.GetProcessById((int)p)) z = q.ProcessName == "Zalo"; } catch { z = false; } known[p] = z; } return z; }
  }
  public static bool ZaloFront() { return IsZalo(Front()); }
  public static bool UserInZalo() { return own; }
  static bool Down(int k) { return (GetAsyncKeyState(k) & 0x8000) != 0; }
  // Luồng canh: mở chat có thể làm Zalo tự nhảy lên trước, có khi trễ. Zalo lên trước mà người dùng không tự chuyển sang
  // (bấm chuột ra ngoài cửa sổ đang làm, Alt+Tab, phím Windows) thì trả ngay cửa sổ của họ. Không bao giờ nhớ cửa sổ Zalo làm nơi trả về.
  // Windows có lúc từ chối SetForegroundWindow của bộ đọc (thường khi máy đã rảnh lâu) nhưng nhận từ một tiến trình phụ vừa mở.
  // Tiến trình phụ mở sẵn, chỉ gọi đúng hàm đó, và tự thoát khi bộ đọc dừng vì đầu vào bị đóng.
  static int tries; static int spawned;
  static System.Diagnostics.Process helper;
  static System.Diagnostics.Process Spawn() {
    spawned++;
    var i = new System.Diagnostics.ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -Command -") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true };
    // Console UTF-8 thì .NET chèn BOM vào đầu vào, làm hỏng lệnh đầu tiên: tạm chuyển sang ASCII lúc mở.
    Encoding enc = null; try { if (Console.InputEncoding.GetPreamble().Length > 0) { enc = Console.InputEncoding; Console.InputEncoding = Encoding.ASCII; } } catch { }
    System.Diagnostics.Process p;
    try { p = System.Diagnostics.Process.Start(i); } finally { if (enc != null) try { Console.InputEncoding = enc; } catch { } }
    p.StandardInput.WriteLine("Add-Type -Namespace Bi -Name F -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr h);'"); p.StandardInput.Flush(); return p;
  }
  static void Ask(System.Diagnostics.Process p) { try { p.StandardInput.WriteLine("[Bi.F]::SetForegroundWindow([IntPtr]" + back + ")"); p.StandardInput.Flush(); if (p != helper) p.StandardInput.Close(); } catch { } }
  static void GiveBack() {
    tries++;
    if (tries == 3) Ask(helper);
    else if (tries % 200 == 150 && spawned < 4) Ask(Spawn());
    else SetForegroundWindow(back);
  }
  static long clicked = -100000, chose = -100000; static volatile bool own; public static int Steals; static IntPtr back;
  static readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
  public static void MarkClick() { System.Threading.Interlocked.Exchange(ref clicked, clock.ElapsedMilliseconds); }
  public static void StartGuard(int[] zaloPids) {
    pids = zaloPids; helper = Spawn(); timeBeginPeriod(1);
    var first = Front(); own = IsZalo(first); if (!own) back = first;
    var th = new System.Threading.Thread(() => {
      bool held = false, wasZ = false;
      while (true) {
        long now = clock.ElapsedMilliseconds; bool mouse = Down(1) || Down(2);
        if (mouse && !held) { PT p; GetCursorPos(out p); if (Root(WindowFromPoint(p)) != back) chose = now; }
        held = mouse;
        if (Down(91) || Down(92) || (Down(18) && Down(9))) chose = now;
        if (veiling) Hold();
        var fg = Front(); bool z = fg != IntPtr.Zero && IsZalo(fg); if (veiling && wasZ && !z && !own) Sink(); wasZ = z;
        if (fg != IntPtr.Zero && !IsZalo(fg)) { tries = 0; back = fg; own = false; }
        else if (fg != IntPtr.Zero && !own) {
          bool nearClick = now - System.Threading.Interlocked.Read(ref clicked) <= 1500;
          // Zalo tự giả một phím khi giành phía trước, nên lúc đang che không dùng Idle để đoán là người dùng.
          if (now - chose < 1000 || (!veiling && !cloaking && !nearClick && Idle() < 500)) own = true;
          else { Steals++; GiveBack(); }
        }
        if (own && veiling) { Taken = true; Unveil(); }
        // Ngay sau khi mở chat thì canh sát: Zalo đặt lại độ trong khoảng 0,1-0,4 giây sau lần bấm.
        System.Threading.Thread.Sleep(veiling && now - System.Threading.Interlocked.Read(ref clicked) < 1500 ? 0 : 2);
      }
    });
    th.IsBackground = true; th.Priority = System.Threading.ThreadPriority.AboveNormal; th.Start();
  }
  // Cuối lượt: Zalo không được còn ở trước, trừ khi người dùng tự mở nó.
  public static bool Returned() {
    for (int i = 0; i < 100; i++) { if (own || !ZaloFront()) return true; GiveBack(); System.Threading.Thread.Sleep(20); }
    return false;
  }
  // Đang giữ nút chuột (rê, chọn chữ) cũng là đang thao tác.
  public static uint Idle() { if (Down(1) || Down(2)) return 0; var l = new LII(); l.s = 8; GetLastInputInfo(ref l); return unchecked((uint)Environment.TickCount - l.t); }
  public static void Escape() { keybd_event(27, 0, 0, UIntPtr.Zero); keybd_event(27, 0, 2, UIntPtr.Zero); }
  // Thông báo nổi của Zalo cũng mang tên "Zalo": chọn cửa sổ lớn nhất theo kích thước khi không thu nhỏ.
  public static IntPtr FindMain(int[] pids) {
    long best = 0;
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (Array.IndexOf(pids, (int)p) < 0 || !IsWindowVisible(h)) return true;
      var s = new StringBuilder(256); GetWindowText(h, s, 256); var t = s.ToString();
      if (t == "Zalo" || t.StartsWith("Zalo - ")) { var w = new WP(); w.len = 44; GetWindowPlacement(h, ref w); long area = (long)(w.r - w.l) * (w.b - w.t); if (area > best) { best = area; found = h; } }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  static CacheRequest cr;
  public static List<BiNode> Snap(AutomationElement root) {
    if (cr == null) {
      cr = new CacheRequest(); cr.TreeScope = TreeScope.Subtree; cr.TreeFilter = Automation.RawViewCondition;
      cr.Add(AutomationElement.NameProperty); cr.Add(AutomationElement.ClassNameProperty); cr.Add(AutomationElement.AutomationIdProperty);
      cr.Add(AutomationElement.ControlTypeProperty); cr.Add(AutomationElement.BoundingRectangleProperty); cr.Add(AutomationElement.IsPasswordProperty);
    }
    var list = new List<BiNode>(); Walk(root.GetUpdatedCache(cr), 0, -1, list); return list;
  }
  static void Walk(AutomationElement e, int d, int parent, List<BiNode> list) {
    var c = e.Cached; var r = c.BoundingRectangle;
    var n = new BiNode { I = list.Count, Depth = d, Parent = parent, Cls = c.ClassName ?? "", Id = c.AutomationId ?? "", Name = c.Name ?? "",
      IsText = c.ControlType == ControlType.Text, IsPassword = c.IsPassword, Top = r.IsEmpty ? 0 : r.Top, Bottom = r.IsEmpty ? 0 : r.Bottom, El = e };
    list.Add(n);
    foreach (AutomationElement k in e.CachedChildren) Walk(k, d + 1, n.I, list);
    n.End = list.Count;
  }
}
'@
}

# ---- Cây giao diện ----
function Get-Snap { , [BiWin]::Snap($script:root) }
function Find-Node($s, [string]$cls, [string]$id = '', $in = $null) {
  $a = 0; $b = $s.Count; if ($in) { $a = $in.I; $b = $in.End }
  for ($i = $a; $i -lt $b; $i++) { $n = $s[$i]; if ((!$cls -or $n.Cls -cmatch $cls) -and (!$id -or $n.Id -cmatch $id)) { return $n } }
}
function Find-Nodes($s, [string]$cls, [string]$id = '', $in = $null) {
  $a = 0; $b = $s.Count; if ($in) { $a = $in.I; $b = $in.End }
  $r = New-Object Collections.ArrayList
  for ($i = $a; $i -lt $b; $i++) { $n = $s[$i]; if ((!$cls -or $n.Cls -cmatch $cls) -and (!$id -or $n.Id -cmatch $id)) { [void]$r.Add($n) } }
  , $r
}
# Ghép chữ nhìn thấy trong một phần tử, bỏ biểu tượng (vùng Private Use) và các nhánh có class khớp $skip.
function Get-Text($s, $node, [string]$skip = '') {
  if (!$node) { return '' }
  $sb = New-Object Text.StringBuilder; $prev = $null; $i = $node.I
  while ($i -lt $node.End) {
    $n = $s[$i]
    if ($skip -and $i -ne $node.I -and $n.Cls -cmatch $skip) { $i = $n.End; continue }
    if ($n.IsText) {
      $t = $n.Name -replace '[\uE000-\uF8FF]', ''
      if ($t -ne '') { if ($prev -and $n.Top -ge $prev.Bottom - 2) { [void]$sb.Append("`n") }; [void]$sb.Append($t); $prev = $n }
      $i = $n.End
    } else { $i++ }
  }
  $sb.ToString().Trim()
}
function ConvertTo-Plain([string]$t) { (($t.Normalize('FormD') -replace '\p{M}', '') -replace '[đĐ]', 'd').ToLowerInvariant().Trim() }
function Test-Time { $clock.Elapsed.TotalSeconds -lt $BudgetSec }

# ---- Tôn trọng người đang dùng máy ----
# Mở chat có thể làm Zalo nhảy lên trước, và phím đang gõ (kể cả Enter) có thể rơi vào ô chat. Vì vậy chỉ mở chat
# khi máy đã rảnh 5 giây; không rảnh thì chỉ lấy dòng xem trước. Nút lọc chỉ cần nghỉ tay 1 giây.
function Wait-Idle([int]$need, [int]$limit = 10000) {
  $w = [Diagnostics.Stopwatch]::StartNew()
  while ($true) {
    if ([BiWin]::Idle() -ge $need) { return $true }
    if ($w.ElapsedMilliseconds -gt $limit) { return $false }
    Start-Sleep -Milliseconds 20
  }
}
# ---- Che Zalo ----
# Mở chat bật Zalo khỏi thu nhỏ. Cửa sổ được làm trong suốt trước khi mở chat đầu tiên; cuối lượt thu nhỏ lại rồi mới cho hiện.
# Bộ đọc bị dừng ngang thì có ba lớp trả cửa sổ: tiến trình canh (con của bộ đọc), zalo.mjs sau khi nó dừng cả cây tiến trình,
# và đầu lượt đọc sau. Ai trả cũng phải giữ mutex, để không cho hiện lúc một lượt khác đang che.
function Start-Watcher {
  $i = New-Object Diagnostics.ProcessStartInfo 'powershell.exe', "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Restore -After $PID"
  $i.UseShellExecute = $false; $i.CreateNoWindow = $true; $i.RedirectStandardOutput = $true; $i.RedirectStandardInput = $true
  $script:watcher = [Diagnostics.Process]::Start($i)
}
function Invoke-Restore {
  Initialize-Native
  if ($After) {
    [Console]::Out.WriteLine('ready')
    $p = Get-Process -Id $After -ErrorAction SilentlyContinue
    if ($p) { [void]$p.WaitForExit(180000) }
    $late = $true
  }
  $m = New-Object Threading.Mutex $false, 'BiZaloVeil'
  try { $got = $m.WaitOne(0) } catch [Threading.AbandonedMutexException] { $got = $true }
  if ($got) { if ($late) { [BiWin]::HoldFor(700) }; [BiWin]::Unveil(); $m.ReleaseMutex() }
}
# Che được chỉ khi tiến trình canh đã sẵn sàng.
function Wait-Watcher {
  if (!$script:watcher) { Start-Watcher }
  if (!$script:watchReady) { $script:watchReady = $script:watcher.StandardOutput.ReadLineAsync() }
  $script:watchReady.Wait(10000) -and $script:watchReady.Result -eq 'ready'
}
function Enter-Veil {
  if ([BiWin]::UserInZalo() -or [BiWin]::Taken) { Stop-With 'USER_BUSY' 'Người dùng đang xem Zalo.' }
  if ([BiWin]::Veiled($script:hwnd)) { return }
  if (!(Wait-Watcher) -or ![BiWin]::Veil($script:hwnd)) { Stop-With 'NO_VEIL' 'Không che được cửa sổ Zalo.' }
  Start-Sleep -Milliseconds 60
}
# Cổng duy nhất để bấm. $kind quyết định class được phép; phần tử được đọc lại ngay trước khi bấm.
$Allowed = @{ row = '\bconv-item\b.*\bconv-rel\b'; label = '^zmenu-item\s.*--NORMAL'; open = '\bfa-icon-solid-down\b'; clear = '\bfa-solid-close close\b'; tab = '\btab-item\b'; search = '\bz--btn--v2\b.*\bbtn-tertiary-neutral\b.*\bgrid-item\b' }
function Invoke-Safe($node, [string]$kind, [switch]$Cleanup) {
  if ($node.El.Current.ClassName -cnotmatch $Allowed[$kind]) { Stop-With 'UNKNOWN_LAYOUT' "Phần tử đã đổi trước khi bấm ($kind)." }
  $pattern = $node.El.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern)
  # Lúc dọn dẹp vẫn phải bỏ được bộ lọc, nên hết 10 giây thì bấm luôn.
  $need = 1000; if ($kind -eq 'row') { $need = 5000 } elseif ($kind -eq 'search') { $need = 2000 }
  if ($Cleanup) { [void](Wait-Idle $need) } elseif (!(Wait-Idle $need)) { Stop-With 'USER_BUSY' 'Người dùng đang thao tác.' }
  # Zalo mở phía sau thì bấm gì, kể cả nút lọc, cũng làm nó nhảy lên trên cửa sổ của người dùng (đo được 50-70 ms).
  # Đang thu nhỏ thì các nút lọc không làm nó hiện. Vì vậy chỉ bấm khi Zalo thu nhỏ, hoặc khi người dùng đang ở trong Zalo.
  # Zalo đang mở phía sau thì thu nhỏ nó (không kích hoạt) rồi mới bấm, và để thu nhỏ luôn: hiện lại sẽ làm nó đè lên cửa sổ khác.
  if ($kind -eq 'row') { Enter-Veil }
  elseif (!$Cleanup -and ![BiWin]::IsIconic($script:hwnd) -and ![BiWin]::UserInZalo() -and ![BiWin]::Veiled($script:hwnd)) {
    [void][BiWin]::ShowWindow($script:hwnd, 7)
    if (!(Wait-Until { [BiWin]::IsIconic($script:hwnd) } 1500)) { Stop-With 'ZALO_OPEN' 'Zalo đang mở phía sau và không thu nhỏ được.' }
    Start-Sleep -Milliseconds 400
  }
  [BiWin]::MarkClick(); $pattern.Invoke(); [BiWin]::MarkClick()
}
# ---- Bộ lọc nhãn ----
function Get-Filter($s) {
  $p = Find-Node $s '\blabel-filter-preview\b'; if (!$p) { Stop-With 'UNKNOWN_LAYOUT' 'Không thấy nút Phân loại.' }
  [pscustomobject]@{ node = $p; on = $p.Cls -cmatch '\bmc-selected\b'; open = Find-Node $s '\bfa-icon-solid-down\b' '' $p; clear = Find-Node $s '\bfa-solid-close\b' '' $p }
}
function Get-MenuItems($s) {
  foreach ($n in (Find-Nodes $s $Allowed.label)) { [pscustomobject]@{ node = $n; name = (Get-Text $s $n); active = $n.Cls -cmatch '\bactive\b' } }
}
function Wait-Until([scriptblock]$test, [int]$ms = 4000) {
  $w = [Diagnostics.Stopwatch]::StartNew()
  do { $r = & $test; if ($r) { return $r }; Start-Sleep -Milliseconds 120 } while ($w.ElapsedMilliseconds -lt $ms)
}
function Clear-Filter([switch]$Cleanup) {
  $f = Get-Filter (Get-Snap)
  if ($f.on -and $f.clear) { Invoke-Safe $f.clear 'clear' -Cleanup:$Cleanup; [void](Wait-Until { !(Get-Filter (Get-Snap)).on }) }
  !(Get-Filter (Get-Snap)).on
}
function Close-Menu {
  $s = Get-Snap; if (!@(Get-MenuItems $s).Count) { return $true }
  $f = Get-Filter $s
  if ($f.open) { Invoke-Safe $f.open 'open' -Cleanup; [void](Wait-Until { !@(Get-MenuItems (Get-Snap)).Count } 1500) }
  if (@(Get-MenuItems (Get-Snap)).Count -and [BiWin]::Front() -eq $script:hwnd) { [BiWin]::Escape(); [void](Wait-Until { !@(Get-MenuItems (Get-Snap)).Count } 1500) }
  !@(Get-MenuItems (Get-Snap)).Count
}
# Bộ lọc báo "đang bật" trước khi Zalo vẽ xong: danh sách cũ còn nằm đó vài trăm ms. Chỉ tin danh sách khi bộ lọc đúng tên,
# hai lần chụp liền nhau giống nhau và khác danh sách trước khi bấm (vẫn giống thì chờ đủ 1,5 giây).
# Trả 'rows', 'empty' (Zalo hiện "Chưa có hội thoại") hoặc 'unknown' (không chắc, không được đọc).
function Get-ListState($s) {
  $list = Find-Node $s '' '^conversationList$'
  if ($list) { $keys = @(Get-Rows $s | ForEach-Object key); if ($keys.Count) { return "$([int]($list.Bottom - $list.Top))|" + ($keys -join '|') }; return '' }
  if (Find-Node $s '\bfa-empty-list\b' '' (Find-Node $s '' '^sidebarNav$')) { return 'empty' }
  ''
}
function Wait-List([string]$before, [string]$want = '') {
  $w = [Diagnostics.Stopwatch]::StartNew(); $last = ''
  while ($w.ElapsedMilliseconds -lt 6000) {
    $s = Get-Snap; $f = Get-Filter $s; $state = ''
    if ($want) { $ok = $f.on -and (Get-Text $s $f.node).Normalize('FormC') -eq $want } else { $ok = !$f.on }
    if ($ok) { $state = Get-ListState $s }
    if ($state -and $state -eq $last) {
      if ($w.ElapsedMilliseconds -ge 1500) { if ($state -eq 'empty') { return 'empty' }; return 'rows' }
      if ($state -ne 'empty' -and $state -ne $before) { return 'rows' }
    }
    $last = $state; Start-Sleep -Milliseconds 150
  }
  'unknown'
}
function Set-Label([string]$name, [switch]$Cleanup) {
  $s = Get-Snap; $before = Get-ListState $s
  if (!@(Get-MenuItems $s).Count) {
    # Zalo vừa tải xong có thể vẽ lại đúng lúc bấm: menu chưa mở thì bấm lại một lần.
    for ($try = 0; $try -lt 2 -and !@(Get-MenuItems (Get-Snap)).Count; $try++) {
      $f = Get-Filter (Get-Snap); if (!$f.open) { Stop-With 'UNKNOWN_LAYOUT' 'Không thấy nút mở menu Phân loại.' }
      Invoke-Safe $f.open 'open' -Cleanup:$Cleanup
      [void](Wait-Until { @(Get-MenuItems (Get-Snap)).Count })
    }
  }
  if (!@(Get-MenuItems (Get-Snap)).Count) { Stop-With 'UNKNOWN_LAYOUT' 'Menu Phân loại không mở.' }
  $want = $name.Normalize('FormC').Trim()
  $item = Get-MenuItems (Get-Snap) | Where-Object { $_.name.Normalize('FormC') -eq $want } | Select-Object -First 1
  if (!$item) { Stop-With 'LABEL_NOT_FOUND' 'Không có nhãn này trong Phân loại.' }
  if (!$item.active) { Invoke-Safe $item.node 'label' -Cleanup:$Cleanup }
  if (!(Wait-Until { (Get-Filter (Get-Snap)).on })) { Stop-With 'UNKNOWN_LAYOUT' 'Không bật được bộ lọc.' }
  $script:listState = Wait-List $before $want
}
# ---- Tab Tất cả / Chưa đọc ----
function Get-Tabs($s) { foreach ($n in (Find-Nodes $s $Allowed.tab)) { [pscustomobject]@{ node = $n; name = ((ConvertTo-Plain (Get-Text $s $n)) -replace '[\d+\s]+$', ''); on = $n.Cls -cmatch '\bselected\b' } } }
function Set-Tab([string]$name, [switch]$Cleanup) {
  $t = Get-Tabs (Get-Snap) | Where-Object { $_.name -eq $name } | Select-Object -First 1
  if (!$t) { return $false }
  if (!$t.on) { Invoke-Safe $t.node 'tab' -Cleanup:$Cleanup }
  [bool](Wait-Until { Get-Tabs (Get-Snap) | Where-Object { $_.on -and $_.name -eq $name } })
}

# ---- Chờ Zalo sẵn sàng ----
# Zalo vừa mở thì cửa sổ, cây trợ năng và danh sách chat hiện dần; ở Danh bạ, Cloud... thì không có danh sách chat.
# Ô tìm kiếm đang mở thì kết quả tìm che danh sách chat: danh sách còn trong cây nhưng cao 0 và không có hàng.
# Trả 'ready', 'search', 'locked', 'other' (đang ở mục khác của thanh bên), 'no_list' (ở Tin nhắn mà chưa thấy danh sách) hoặc 'loading'.
# Danh sách trống (tab Chưa đọc không còn tin, nhãn chưa gắn cho ai) không có conversationList nhưng vẫn là sẵn sàng.
function Get-Stage($s) {
  foreach ($n in (Find-Nodes $s '' '^searchResultList$')) { if ($n.Bottom -gt $n.Top) { return 'search' } }
  if ((Get-ListState $s) -and (Find-Node $s '\blabel-filter-preview\b') -and (Get-Tabs $s | Where-Object on)) { return 'ready' }
  if (($s | Where-Object { $_.IsPassword }) -or (Find-Node $s '(?i)lock-?screen|app-?lock|login|qr-?code')) { return 'locked' }
  $nav = Find-Node $s '' '^main-tab$'; if (!$nav) { return 'loading' }
  $on = Find-Node $s '\bleftbar-tab\b.*\bselected\b' '' $nav; if (!$on) { return 'loading' }
  if (!(Find-Node $s '\bfa-Message_' '' $on)) { return 'other' }
  'no_list'
}
# Nút Đóng của ô tìm kiếm: phải nằm trong ô tìm kiếm và mang đúng chữ đó.
function Get-SearchClose($s) {
  $box = Find-Node $s '' '^contact-search$'; if (!$box) { return }
  Find-Nodes $s $Allowed.search '' $box | ForEach-Object { $_ } | Where-Object { (ConvertTo-Plain (Get-Text $s $_)) -eq 'dong' } | Select-Object -First 1
}
# Tuổi (giây) của tiến trình Zalo cũ nhất: biết Zalo vừa mở hay đã chạy lâu.
function Get-ZaloAge($procs) {
  $first = $procs | ForEach-Object { try { $_.StartTime } catch { } } | Sort-Object | Select-Object -First 1
  if ($first) { ((Get-Date) - $first).TotalSeconds } else { [double]::MaxValue }
}
# ---- Tự bật Zalo ----
# Đường dẫn lấy từ lối tắt trong Start Menu, không có thì từ mục gỡ cài đặt trong registry (chỉ đọc).
function Get-ZaloPath {
  $found = @()
  try {
    $sh = New-Object -ComObject WScript.Shell
    $found += foreach ($d in 'Programs', 'CommonPrograms') { $l = Join-Path ([Environment]::GetFolderPath($d)) 'Zalo.lnk'; if (Test-Path -LiteralPath $l) { $sh.CreateShortcut($l).TargetPath } }
  } catch { }
  $keys = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
  $found += Get-ItemProperty $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'Zalo*' -and $_.DisplayIcon } | ForEach-Object { ($_.DisplayIcon -replace ',-?\d+$', '').Trim('"') }
  $found | Where-Object { $_ -and (Split-Path $_ -Leaf) -eq 'Zalo.exe' -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
}
function Open-Zalo([string]$path) {
  $i = New-Object Diagnostics.ProcessStartInfo $path; $i.UseShellExecute = $true; $i.WindowStyle = 'Minimized'
  [void][Diagnostics.Process]::Start($i)
}
# Zalo chưa chạy, hoặc chạy ẩn ở khay (chạy lại file thì Zalo tự hiện cửa sổ cũ). Cửa sổ bị che và thu nhỏ từ lúc được tạo.
function Start-Zalo([string]$code, [string]$message) {
  $path = Get-ZaloPath; if (!$path) { Stop-With $code $message }
  if (!(Wait-Watcher)) { Stop-With $code 'Tiến trình canh không chạy nên không tự bật Zalo.' }
  $script:launched = $true; $script:ReadySec = $clock.Elapsed.TotalSeconds + 60; $script:SettleSec = 8
  [BiWin]::StartCloak()
  Open-Zalo $path
}
# Cửa sổ chính. Zalo đã chạy lâu mà không có cửa sổ là đang ẩn ở khay; vừa mở thì chờ.
function Wait-Window {
  while ($true) {
    $p = @(Get-Process -Name Zalo -ErrorAction SilentlyContinue)
    if (!$p.Count -and !$script:launched) { Start-Zalo 'ZALO_NOT_RUNNING' 'Zalo chưa chạy và không tìm thấy file để bật.' }
    if ($p.Count) {
      $h = [BiWin]::FindMain([int[]]$p.Id); if ($h -ne [IntPtr]::Zero) { return $h }
      if (!$script:launched -and (Get-ZaloAge $p) -gt $FreshSec) { Start-Zalo 'ZALO_HIDDEN' 'Zalo chạy ẩn ở khay và không tìm thấy file để bật.' }
    }
    if ($clock.Elapsed.TotalSeconds -gt $ReadySec) { Stop-With 'ZALO_LOADING' 'Zalo vừa mở, chưa có cửa sổ chính.' }
    Start-Sleep -Milliseconds 300
  }
}
# Zalo chạy cùng Windows ở dạng thu nhỏ và chưa từng hiện thì Chromium coi trang là đang ẩn và không dựng nội dung: cây giao diện
# chỉ có khung cửa sổ, hỏi bao nhiêu lần cũng vậy (truy vấn cửa sổ con, WM_GETOBJECT, trình nghe UIA đều không đổi được).
# Phải cho cửa sổ hiện một lần: hiện trong lúc trong suốt, chờ có nội dung, rồi thu nhỏ lại. Có nội dung rồi thì thu nhỏ vẫn đọc được.
function Invoke-Wake([int]$before) {
  if (!(Wait-Idle 5000)) { Stop-With 'USER_BUSY' 'Người dùng đang thao tác nên chưa đánh thức Zalo.' }   # như mở chat: Zalo có thể giành phía trước
  Enter-Veil
  $w = [Diagnostics.Stopwatch]::StartNew(); $n = $before
  if (![BiWin]::Wake($script:hwnd)) { Stop-With 'ZALO_ASLEEP' "Không đánh thức được Zalo ($before phần tử)." }
  try {
    $n = Wait-Until {
      try { $s = Get-Snap } catch { return }
      if ($s.Count -ge $BareNodes -and (Get-Stage $s) -ne 'loading') { $s.Count }
    } ($WakeSec * 1000)
  } finally { $down = [BiWin]::Doze($script:hwnd) }
  if (!$down) { Stop-With 'ZALO_ASLEEP' 'Đánh thức Zalo xong mà không thu nhỏ lại được.' }
  $script:root = $null
  $script:woke = [ordered]@{ before = $before; after = [int]$n; ms = $w.ElapsedMilliseconds }
}
# Chờ tới khi hai lần chụp liền nhau đều sẵn sàng. Cửa sổ có thể bị thay lúc Zalo khởi động nên tìm lại mỗi vòng.
function Wait-Ready($procs) {
  $prev = ''; $since = $clock.Elapsed.TotalSeconds; $nodes = 0; $closed = $false; $fault = ''; $age = Get-ZaloAge $procs
  while ($true) {
    $stage = 'loading'
    try {
      $h = [BiWin]::FindMain([int[]]@(Get-Process -Name Zalo -ErrorAction SilentlyContinue).Id)
      if ($h -ne [IntPtr]::Zero) {
        if ($h -ne $script:hwnd -or !$script:root) { $script:hwnd = $h; $script:root = [Windows.Automation.AutomationElement]::FromHandle($h) }
        $s = Get-Snap; $nodes = $s.Count; $stage = Get-Stage $s; $fault = ''
      }
    } catch { $script:root = $null; $fault = ', lỗi ' + $_.Exception.GetType().Name }   # cửa sổ vừa đóng hay đang vẽ lại: thử lại
    $now = $clock.Elapsed.TotalSeconds
    if ($stage -ne $prev) { $prev = $stage; $since = $now } elseif ($stage -eq 'ready') { return }
    # Đóng ô tìm kiếm bị bỏ quên (chỉ mất chữ đang tìm, không mở chat nào), một lần duy nhất.
    elseif ($stage -eq 'search' -and !$closed) {
      $closed = $true; $since = $now; $b = Get-SearchClose $s
      if ($b) { $script:touched = $true; Invoke-Safe $b 'search'; $since = $clock.Elapsed.TotalSeconds }
    }
    # Chỉ có khung cửa sổ: đánh thức, một lần duy nhất. Zalo vừa mở thì cho nó thêm thời gian tự tải.
    elseif ($stage -eq 'loading' -and $nodes -gt 0 -and $nodes -lt $BareNodes -and !$fault -and !$script:woke -and $now - $since -ge $(if ($age -gt $FreshSec) { $SettleSec } else { $SettleSec + 5 })) {
      Invoke-Wake $nodes; $since = $clock.Elapsed.TotalSeconds; $script:extraSec = $since - $now; $now = $since; $prev = ''
    }
    # Màn hình đăng nhập và mục khác có thể chỉ thoáng qua lúc khởi động: phải đứng yên $SettleSec giây.
    if ($now - $since -ge $SettleSec) {
      if ($stage -eq 'locked') { Stop-With 'ZALO_LOCKED' 'Zalo đang khóa hoặc chưa đăng nhập.' }
      if ($stage -eq 'other') { Stop-With 'NOT_IN_CHATS' 'Zalo đang ở mục khác của thanh bên, không phải Tin nhắn.' }
      if ($stage -eq 'search') { Stop-With 'NOT_IN_CHATS' 'Ô tìm kiếm của Zalo đang mở và không đóng được.' }
    }
    if ($now -gt $ReadySec + $script:extraSec) {
      $what = "chặng $stage, $nodes phần tử, Zalo chạy được $([int][Math]::Min($age, 999999)) giây$fault"
      if ($stage -eq 'no_list' -and $age -gt $FreshSec) { Stop-With 'UNKNOWN_LAYOUT' "Ở mục Tin nhắn mà không thấy danh sách trò chuyện, nút Phân loại hoặc tab ($what)." }
      if ($script:woke) { $what += ", đã đánh thức $($script:woke.before) -> $($script:woke.after) phần tử" }
      if ($nodes -lt $BareNodes -and ($script:woke -or $age -gt $FreshSec)) { Stop-With 'ZALO_ASLEEP' "Zalo không dựng nội dung cửa sổ ($what)." }
      if ($age -gt $FreshSec) { Stop-With 'UNKNOWN_LAYOUT' "Zalo chạy đã lâu mà không nhận ra màn hình ($what)." }
      Stop-With 'ZALO_LOADING' "Zalo chưa tải xong ($what)."
    }
    Start-Sleep -Milliseconds 250
  }
}

# ---- Danh sách chat ----
function Get-Rows($s) {
  $list = Find-Node $s '' '^conversationList$'; if (!$list) { return }
  $count = @{}
  foreach ($r in (Find-Nodes $s $Allowed.row '' $list)) {
    $nameNode = $null
    foreach ($t in (Find-Nodes $s '^truncate$' '' $r)) { $nameNode = $t; break }
    $name = Get-Text $s $nameNode; if (!$name) { continue }
    $count[$name] = 1 + [int]$count[$name]
    # Số chưa đọc nằm ở tên class (fa-3_24_Line, fa-5_Plus_24_Line = "5+", trả 6). Huy hiệu không số: tính là 1.
    $unread = 0
    $badge = Find-Node $s 'noti-badge' '' $r
    if ($badge) { $unread = 1; foreach ($b in (Find-Nodes $s 'noti-badge' '' $r)) { if ($b.Cls -cmatch '\bfa-(\d+)_Plus') { $unread = 1 + [int]$Matches[1] } elseif ($b.Cls -cmatch '\bfa-(\d+)_') { $unread = [int]$Matches[1] } } }
    [pscustomobject]@{
      node = $r; name = $name; key = "$name#$($count[$name])"; unread = $unread
      pinned = $r.Cls -cmatch '\bpinned\b'; selected = $r.Cls -cmatch '\bselected\b'
      is_group = [bool](Find-Node $s 'zavatar-multi|community__conv-indicator' '' $r)
      time_text = Get-Text $s (Find-Node $s 'conv-item-title__more' '' $r) 'conv-action|conv__mute'
      preview = Get-Text $s (Find-Node $s 'z-conv-message__preview-message' '' $r)
    }
  }
}
# Thời điểm muộn nhất mà nhãn giờ của hàng có thể chỉ tới; $null khi không hiểu (coi như trong khoảng).
function Get-LatestTime([string]$t) {
  $now = Get-Date; $x = ConvertTo-Plain $t
  if ($x -match 'giay|vua xong') { return $now }
  if ($x -match '^(\d+)\s*phut') { return $now.AddMinutes(-[int]$Matches[1]) }
  if ($x -match '^(\d+)\s*gio') { return $now.AddHours(-[int]$Matches[1]) }
  if ($x -match 'hom qua') { return $now.Date.AddSeconds(-1) }
  if ($x -match '^(\d+)\s*ngay') { return $now.AddDays(-[int]$Matches[1]).Date.AddDays(1).AddSeconds(-1) }
  if ($x -match '^(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?$') {
    $y = $now.Year; if ($Matches[3]) { $y = [int]$Matches[3]; if ($y -lt 100) { $y += 2000 } }
    try { $d = Get-Date -Year $y -Month ([int]$Matches[2]) -Day ([int]$Matches[1]) -Hour 23 -Minute 59 -Second 59 } catch { return $null }
    if (!$Matches[3] -and $d.Date -gt $now.Date) { $d = $d.AddYears(-1) }
    return $d
  }
  $null
}
# Nhãn giờ so với khoảng cần đọc: 'old' (cũ hơn), 'in' (chắc chắn trong khoảng), 'maybe' (có thể), 'later' (mới hơn khoảng).
function Get-RangeState([string]$t, [datetime]$from, [datetime]$to) {
  $latest = Get-LatestTime $t; if (!$latest) { return 'maybe' }
  if ($latest -lt $from) { return 'old' }
  $x = ConvertTo-Plain $t
  if ($x -match 'giay|vua xong|phut') { $earliest = $latest.AddMinutes(-1) } elseif ($x -match 'gio') { $earliest = $latest.AddHours(-1) } else { $earliest = $latest.Date }
  if ($earliest -ge $to) { return 'later' }
  if ($earliest -ge $from -and $latest -lt $to) { return 'in' }
  'maybe'
}
function Move-Into($node) { try { $node.El.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 250 } catch { } }
function Reset-ListTop {
  for ($i = 0; $i -lt 40; $i++) {
    $r = @(Get-Rows (Get-Snap)); if (!$r.Count) { return }
    $first = $r[0].key; Move-Into $r[0].node
    $r2 = @(Get-Rows (Get-Snap)); if (!$r2.Count -or $r2[0].key -eq $first) { return }
  }
}

# ---- Tin nhắn ----
$SkipInMessage = 'message-reaction|emoji-list|reacts-list|send-time|message-sender-name|quote-fragment|floating-menu|bubble-message-status|cloud-status'
function Get-Messages($s) {
  $box = Find-Node $s '' '^messageViewScroll$'; if (!$box) { return }
  foreach ($m in (Find-Nodes $s '\bchat-message\b' '^bb_msg_id_' $box)) {
    $at = $null
    if ($m.Id -match '^bb_msg_id_(\d{13})(?:_|$)') { $at = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$Matches[1]).LocalDateTime }
    $sender = ''
    if ($m.Cls -cmatch '\bme\b') { $sender = 'me' } else { $sender = Get-Text $s (Find-Node $s 'message-sender-name-content' '' $m) }
    $body = Find-Node $s '' '^mtc-' $m; $kind = 'other'
    $all = ''; for ($i = $m.I; $i -lt $m.End; $i++) { $all += ' ' + $s[$i].Cls + ' ' + $s[$i].Id }
    if ($all -cmatch 'image-mCntr|photo-message|chatImageMessage|ImageMessage') { $kind = 'image' }
    elseif ($all -cmatch '\bsticker') { $kind = 'sticker' }
    elseif ($all -cmatch 'file-icon|file-message|file-tit-box|zic_svg-icon-(pdf|word|excel|zip|video)') { $kind = 'file' }
    elseif ($all -cmatch 'svg-call|call-message|msg-call') { $kind = 'call' }
    elseif ($all -cmatch 'text-is-link|link-message|link-thumb') { $kind = 'link' }
    elseif ($body) { $kind = 'text' }
    if ($body) { $text = Get-Text $s $body } else { $text = Get-Text $s (Find-Node $s 'message-content-wrapper' '' $m) $SkipInMessage }
    $text = ($text -replace '(?m)^\s*\d{1,2}:\d{2}\s*$', '').Trim()
    [pscustomobject]@{ id = $m.Id; at = $at; sender = $sender; kind = $kind; text = $text }
  }
}
function Get-HeaderTitle($s) { $h = Find-Node $s 'threadChat__title' '' (Find-Node $s '' '^header$'); if ($h) { Get-Text $s $h 'subtitle' } }
# Kéo tin đầu (hoặc cuối) đang có vào khung nhìn; tới đầu thì Zalo tự tải thêm tin cũ.
function Show-Message($s, [switch]$Last) {
  $m = Find-Nodes $s '\bchat-message\b' '^bb_msg_id_' (Find-Node $s '' '^messageViewScroll$')
  if ($m.Count) { $k = 0; if ($Last) { $k = $m.Count - 1 }; Move-Into $m[$k] }
}
function Read-Chat($row, [datetime]$from, [datetime]$to) {
  $same = $row.selected
  if (!$same) { $before = @(Get-Messages (Get-Snap) | ForEach-Object id) -join ','; Invoke-Safe $row.node 'row' }
  $want = $row.name -replace '\s+', ' '; $last = ''; $snap = $null
  # Chờ đúng chat (tiêu đề trùng tên hàng) và nội dung đứng yên hai lần liên tiếp.
  $ready = Wait-Until {
    $script:cur = Get-Snap
    if (((Get-HeaderTitle $script:cur) -replace '\s+', ' ') -ne $want) { return $false }
    $ids = @(Get-Messages $script:cur | ForEach-Object id) -join ','
    $ok = $ids -and $ids -eq $script:lastIds -and ($same -or $ids -ne $before); $script:lastIds = $ids; $ok
  } 6000
  if (!$ready) { return $null }
  $header = Find-Node $script:cur '\bthreadChat\b'
  $isGroup = [bool]($header -and $header.Cls -cmatch '\bgroup\b')
  $byId = @{}; $truncated = $false; $idle = 0; $scrolled = $false
  for ($n = 0; $n -lt 15; $n++) {
    $s = Get-Snap
    foreach ($m in (Get-Messages $s)) { if (!$byId[$m.id] -or $m.sender) { $byId[$m.id] = $m } }
    $oldest = $byId.Values | Where-Object at | Sort-Object at | Select-Object -First 1
    if ($oldest -and $oldest.at -lt $from) { $truncated = $false; break }
    $truncated = $true
    if ($byId.Count -ge $MaxMessages -or !(Test-Time)) { break }
    $size = @(Get-Messages $s).Count; $scrolled = $true
    Show-Message $s
    if (Wait-Until { @(Get-Messages (Get-Snap)).Count -gt $size } 1500) { $idle = 0 } else { $idle++ }
    if ($idle -ge 2) { $truncated = $false; break }     # không tải thêm được nữa: đã tới đầu cuộc trò chuyện
  }
  if ($scrolled) { Show-Message (Get-Snap) -Last }  $who = ''; if (!$isGroup) { $who = $row.name }
  $out = New-Object Collections.ArrayList
  foreach ($m in ($byId.Values | Sort-Object id)) {
    # Zalo chỉ ghi tên ở tin đầu của một loạt tin cùng người gửi.
    if ($m.sender -eq 'me') { if ($isGroup) { $who = '' } } elseif ($m.sender) { $who = $m.sender } elseif ($who) { $m.sender = $who } else { $m.sender = '?' }
    if ($m.at -and ($m.at -lt $from -or $m.at -ge $to)) { continue }
    $dayText = $null; $time = $null
    if ($m.at) {
      $time = $m.at.ToString('HH:mm'); $diff = ((Get-Date).Date - $m.at.Date).Days
      if ($diff -eq 0) { $dayText = 'Hôm nay' } elseif ($diff -eq 1) { $dayText = 'Hôm qua' } else { $dayText = $m.at.ToString('dd/MM/yyyy', [Globalization.CultureInfo]::InvariantCulture) }
    }
    [void]$out.Add([ordered]@{ from = $m.sender; day = $dayText; time = $time; kind = $m.kind; text = $m.text })
  }
  [pscustomobject]@{ is_group = $isGroup; truncated = $truncated; messages = $out }
}

function Read-Chats([datetime]$from, [datetime]$to) {
  $chats = New-Object Collections.ArrayList; $seen = @{}; $old = 0; $stuck = 0; $who = ConvertTo-Plain $Person
  while ($true) {
    if (!(Test-Time)) { Add-Warning 'Hết thời gian, có thể còn cuộc trò chuyện chưa đọc.'; break }
    $snap = Get-Snap; $rows = @(Get-Rows $snap); $row = $rows | Where-Object { !$seen[$_.key] } | Select-Object -First 1
    if (!$row) {
      # Danh sách chỉ dựng các hàng quanh khung nhìn; kéo hàng cuối vào khung để dựng thêm.
      # Chỉ coi là hết khi hàng cuối nằm sát đáy danh sách.
      $stuck++
      if ($rows.Count) {
        $list = Find-Node $snap '' '^conversationList$'; $n = $rows[-1].node
        if ($stuck -gt 2 -and $list.Bottom - $n.Bottom -lt $n.Bottom - $n.Top) { $scan.list_end = $true; break }
      }
      if ($stuck -gt 6) { Add-Warning 'Danh sách trò chuyện chưa tải hết, có thể còn cuộc chưa đọc.'; break }
      if ($rows.Count) { Move-Into $rows[-1].node } else { Start-Sleep -Milliseconds 300 }
      continue
    }
    $stuck = 0; $seen[$row.key] = $true; $scan.rows++
    $range = Get-RangeState $row.time_text $from $to
    if ($range -eq 'in' -or $range -eq 'maybe') { $scan.in_range++ }
    if ($range -eq 'old') { if (!$row.pinned) { $old++; if ($old -ge 3) { $scan.list_end = $true; break } }; continue }  # chat ghim nằm trên cùng, không dùng để dừng
    if (!$row.pinned) { $old = 0 }
    if ($who -and !(ConvertTo-Plain $row.name).Contains($who)) { continue }
    if ($chats.Count -ge $MaxChats) { Add-Warning "Còn cuộc trò chuyện khác, chỉ đọc $MaxChats cuộc đầu."; break }
    $c = [ordered]@{ name = $row.name; is_group = $row.is_group; time_text = $row.time_text; preview = $row.preview; unread = $row.unread; opened = $false; truncated = $false; messages = @() }
    if (!$OpenChats) { Add-Warning 'Bi chỉ đọc dòng xem trước (tin mới nhất) của mỗi cuộc để Zalo không nhảy lên màn hình.' }
    if ($OpenChats -and !$PreviewOnly -and !($SkipUnread -and $row.unread -gt 0) -and !$script:busy) {
      try {
        $r = Read-Chat $row $from $to
        if ($r) {
          if ($r.messages.Count -or $r.truncated) {
            $c.opened = $true; $c.is_group = $r.is_group; $c.truncated = $r.truncated; $c.messages = $r.messages.ToArray()
          } elseif ($range -eq 'in') { Add-Warning 'Có cuộc trò chuyện ghi giờ trong khoảng cần xem nhưng Bi không đọc được tin, chỉ có dòng xem trước.' }
          else { continue }   # chat có tin mới hơn hoặc sát mốc giờ, đã đọc lùi qua khoảng cần xem và không có tin nào
        } else { Add-Warning 'Có cuộc trò chuyện không mở được, chỉ có dòng xem trước.' }
      } catch {
        $why = $_.Exception.Data['code']; if ($why -notin 'USER_BUSY', 'NO_VEIL') { throw }
        $script:busy = $true
        if ($why -eq 'NO_VEIL') { Add-Warning 'Bi không giữ được Zalo ở chế độ ẩn nên không mở chat, chỉ đọc dòng xem trước.' } else { Add-Warning 'Bạn đang dùng máy nên Bi không mở chat, một số cuộc chỉ có dòng xem trước. Rời tay khoảng 5 giây khi hỏi thì Bi đọc đủ.' }
      }
    }
    [void]$chats.Add($c)
  }
  , $chats
}

if ($Restore) { Invoke-Restore; exit 0 }
$script:watcher = $null; $script:watchReady = $null; $mutex = $null; $script:launched = $false
$script:hwnd = [IntPtr]::Zero; $script:busy = $false; $script:woke = $null; $script:extraSec = 0; $script:listState = 'rows'
$scan = [ordered]@{ rows = 0; in_range = 0; list_end = $false; empty_label = $false }
$wasMin = $false; $origLabel = ''; $origTab = ''; $origKey = $null; $touched = $false; $result = $null
try {
  $now = Get-Date; $to = $now.Date.AddDays(1)
  switch -Regex ($Day) {
    '^today$' { $from = $now.Date; break }
    '^yesterday$' { $from = $now.Date.AddDays(-1); $to = $now.Date; break }
    '^\d{1,2}$' { $from = $now.Date.AddDays(1 - [Math]::Max(1, [int]$Day)); break }
    default { Stop-With 'INTERNAL' 'Giá trị -Day không hợp lệ.' }
  }
  Initialize-Native
  $mutex = New-Object Threading.Mutex $false, 'BiZaloVeil'
  try { if (!$mutex.WaitOne(8000)) { $mutex = $null; Stop-With 'USER_BUSY' 'Một lượt đọc khác chưa xong.' } } catch [Threading.AbandonedMutexException] { }
  [BiWin]::Unveil()   # lượt trước bị dừng ngang mà chưa ai trả cửa sổ
  if (!(Wait-Idle 2000)) { Stop-With 'USER_BUSY' 'Người dùng đang thao tác.' }
  [BiWin]::StartGuard([int[]]@(Get-Process -Name Zalo -ErrorAction SilentlyContinue | ForEach-Object Id))
  if ($OpenChats -and !$PreviewOnly) { Start-Watcher }
  $script:hwnd = Wait-Window; $wasMin = [BiWin]::IsIconic($script:hwnd)
  $procs = @(Get-Process -Name Zalo)   # Zalo vừa mở thì các tiến trình con hiện sau
  # Chromium chỉ dựng cây trợ năng sau lần hỏi đầu tiên.
  Wait-Ready $procs
  if ($script:launched) { Start-Sleep -Seconds 5; Wait-Ready $procs; [BiWin]::StopCloak() }   # vừa bật thì chờ tin mới về
  $s = Get-Snap; $touched = $true
  $o = Get-Rows $s | Where-Object selected | Select-Object -First 1; if ($o) { $origKey = $o.key }
  $before = Get-ListState $s; $f = Get-Filter $s
  # Tab Chưa đọc giấu các chat đã xem: chuyển sang Tất cả, cuối lượt trả lại.
  $tab = Get-Tabs $s | Where-Object on | Select-Object -First 1
  if (!$tab) { Stop-With 'UNKNOWN_LAYOUT' 'Không nhận ra tab Tất cả hay Chưa đọc.' }
  if ($tab.name -ne 'tat ca') { $origTab = $tab.name; if (!(Set-Tab 'tat ca')) { Stop-With 'UNKNOWN_LAYOUT' 'Không chuyển được sang tab Tất cả.' } }
  if ($f.on) { $origLabel = Get-Text $s $f.node; if (!(Clear-Filter)) { Stop-With 'UNKNOWN_LAYOUT' 'Không bỏ được bộ lọc đang có.' } }
  if ($origTab -or $origLabel) { $script:listState = Wait-List $before }
  if ($Label.Trim()) { Set-Label $Label }
  $chats = New-Object Collections.ArrayList
  if ($script:listState -eq 'empty') {
    $scan.list_end = $true
    if ($Label.Trim()) { $scan.empty_label = $true; Add-Warning "Trong Zalo, nhãn này chưa gắn cho cuộc trò chuyện nào. Tin của người chưa được gắn nhãn không nằm trong kết quả." }
  } elseif ($script:listState -eq 'unknown') { Add-Warning 'Danh sách trong Zalo chưa hiện xong nên Bi chưa đọc được.' }
  else { Reset-ListTop; $chats = Read-Chats $from $to }
  $result = [ordered]@{ ok = $true; label = $Label; day = $Day; read_at = $now.ToString('yyyy-MM-ddTHH:mm:sszzz', [Globalization.CultureInfo]::InvariantCulture); warnings = $null; scan = $scan; chats = $chats.ToArray() }
  if ($script:woke) { $scan.woke = $script:woke }
} catch {
  $code = $_.Exception.Data['code']; $msg = $_.Exception.Message
  if (!$code) { $code = 'INTERNAL'; $msg = "$($_.Exception.GetType().Name) ở dòng $($_.InvocationInfo.ScriptLineNumber)" }
  $result = [ordered]@{ ok = $false; error = $code; message = $msg }
} finally {
  if ($touched) {
    try {
      if (!(Clear-Filter -Cleanup)) { Add-Warning 'Chưa bỏ được bộ lọc Phân loại trong Zalo.' }
      if ($origLabel) { try { Set-Label $origLabel -Cleanup } catch { Add-Warning 'Chưa đặt lại được bộ lọc bạn đang dùng trong Zalo.' } }
      if ($origTab -and !(Set-Tab $origTab -Cleanup)) { Add-Warning 'Chưa trả Zalo về tab bạn đang xem.' }
      if (!(Close-Menu)) { Add-Warning 'Menu Phân loại trong Zalo còn mở.' }
      Reset-ListTop
      # Mở lại chat lúc đầu nếu còn thấy và không có tin chưa đọc.
      $back = Get-Rows (Get-Snap) | Where-Object { $_.key -eq $origKey } | Select-Object -First 1
      if ($OpenChats -and $back -and !$back.selected -and !$back.unread -and [BiWin]::Idle() -ge 5000) { Invoke-Safe $back.node 'row' -Cleanup }
    } catch { Add-Warning 'Chưa trả Zalo về đúng trạng thái ban đầu.' }
    Start-Sleep -Milliseconds 300   # luồng canh bắt nốt lần nhảy lên trễ của lượt bấm cuối
    if (![BiWin]::Returned()) { Add-Warning 'Zalo đang ở phía trước. Bấm lại vào cửa sổ của bạn trước khi gõ tiếp.' }
    if ($wasMin -and ![BiWin]::Taken -and ![BiWin]::Veiled($script:hwnd) -and ![BiWin]::ZaloFront() -and ![BiWin]::IsIconic($script:hwnd)) { [void][BiWin]::ShowWindow($script:hwnd, 7) }
  }
}
if ($mutex) { try { [BiWin]::Unveil() } finally { $mutex.ReleaseMutex() } }
if ($script:watcher) { try { $script:watcher.Kill() } catch { } }
if ($result.ok) { $result.warnings = [string[]]@($warnings) }
Write-Result $result
exit 0
