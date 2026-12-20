// Xếp bàn từ roster: bàn số `desk` (0..29) nằm ở lưới, tâm lưới là gốc tọa độ.
export const DESK_COLS = 6;
export const DESK_GAP_X = 3.6;
export const DESK_GAP_Z = 3.8;

export function deskPosition(desk, cols = DESK_COLS, maxDesk = 29) {
  const col = desk % cols;
  const row = Math.floor(desk / cols);
  const rows = Math.floor(maxDesk / cols) + 1;
  return {
    x: (col - (cols - 1) / 2) * DESK_GAP_X,
    z: (row - (rows - 1) / 2) * DESK_GAP_Z,
  };
}

// Trả về danh sách { agent_id, department, display_name, title, color, desk, x, z }.
// Bỏ qua bàn ngoài 0..29; nếu hai agent trùng bàn, agent sau chuyển sang bàn trống đầu tiên.
export function layoutDesks(roster) {
  const used = new Set();
  const out = [];
  const agents = roster?.agents ?? [];
  for (const a of agents) {
    let desk = Number.isInteger(a.desk) && a.desk >= 0 && a.desk <= 29 ? a.desk : -1;
    if (desk < 0 || used.has(desk)) {
      desk = -1;
      for (let i = 0; i < 30; i++) if (!used.has(i)) { desk = i; break; }
      if (desk < 0) continue;
    }
    used.add(desk);
    // Chỉ dùng số hàng cần thiết để văn phòng gọn khi ít bàn.
    out.push({ ...a, color: a.color ?? '#64748b', desk });
  }
  const maxDesk = Math.max(0, ...out.map((a) => a.desk));
  const cols = out.length <= 12 ? 5 : DESK_COLS;
  return out.map((a) => ({ ...a, ...deskPosition(a.desk, cols, maxDesk) }));
}

// Kích thước sàn vừa đủ ôm các bàn.
export function floorSize(desks) {
  if (!desks.length) return { w: 12, d: 10 };
  const xs = desks.map((d) => d.x), zs = desks.map((d) => d.z);
  return {
    w: Math.max(...xs) - Math.min(...xs) + DESK_GAP_X * 2,
    d: Math.max(...zs) - Math.min(...zs) + DESK_GAP_Z * 2,
  };
}
