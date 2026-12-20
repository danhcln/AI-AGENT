// Nhận biết lỗi chạm giới hạn hạn mức gói Claude. Mẫu chuỗi gom ở đây để sửa sau khi L0 xác minh.
// Chủ sở hữu: Orchestrator.

export const DEFAULT_PAUSE_MS = 30 * 60 * 1000;

// Mẫu đã biết (chưa xác minh hết ở L0): "Claude AI usage limit reached|<epoch>",
// "5-hour limit reached ∙ resets 3pm", "You've hit your limit · resets 3pm (Asia/Ho_Chi_Minh)",
// "rate_limit_error", HTTP 429.
const PATTERNS = [
  /(?:usage|hour|weekly|session|opus|sonnet) limit reached/i,
  /hit your (?:usage )?limit/i,
  /rate[_ ]limit(?:_error|ed)?/i,
  /\b429\b.*(?:too many|rate)/i,
  /too many requests/i,
  /quota exceeded/i,
];

// stream-json: {"type":"rate_limit_event","rate_limit_info":{"status","resetsAt","rateLimitType"}}.
// L0 chỉ thấy "allowed"; giá trị khi bị giới hạn chưa thấy, nên coi mọi status khác "allowed" là bị giới hạn.
// Ngoại lệ: "allowed_warning" (cảnh báo sắp chạm, vẫn chạy được) không tạm dừng hàng đợi.
const ALLOWED = new Set(['allowed', 'allowed_warning']);
export function isAllowed(info) {
  const st = String(info?.status ?? '').toLowerCase();
  return !st || ALLOWED.has(st);
}

// isRateLimit(text, info?): true nếu sự kiện rate_limit_info báo bị giới hạn hoặc chữ lỗi khớp mẫu.
export function isRateLimit(text, info = null) {
  if (info && typeof info === 'object' && !isAllowed(info)) return true;
  if (!text) return false;
  return PATTERNS.some((re) => re.test(text));
}

// Đọc giờ reset từ chuỗi; không đọc được thì null.
export function parseResetAt(text, now = Date.now()) {
  if (!text) return null;
  const epoch = text.match(/limit reached\|(\d{10,13})/i);
  if (epoch) {
    const n = Number(epoch[1]);
    return new Date(epoch[1].length === 13 ? n : n * 1000);
  }
  const m = text.match(/resets?(?: at)?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  // Giờ theo máy đang chạy (máy Chủ tịch); bỏ qua tên múi giờ trong ngoặc.
  const d = new Date(now);
  d.setHours(h, min, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d;
}

// event: rate_limit_info trong stream-json nếu có ({ status, resetsAt: <giây Unix>, rateLimitType }).
// Trả về { resetAt: Date, text } hoặc null.
export function detectRateLimit({ text = '', event = null, now = Date.now() } = {}) {
  let hit = false;
  let resetAt = null;
  if (event && typeof event === 'object' && !isAllowed(event)) {
    hit = true;
    const r = Number(event.resetsAt ?? event.resets_at);
    if (Number.isFinite(r) && r > 0) resetAt = new Date(r < 1e12 ? r * 1000 : r);
  }
  if (!hit && isRateLimit(text)) hit = true;
  if (!hit) return null;
  resetAt ??= parseResetAt(text, now);
  if (!resetAt || Number.isNaN(resetAt.getTime()) || resetAt.getTime() <= now) {
    resetAt = new Date(now + DEFAULT_PAUSE_MS);
  }
  return { resetAt, text: String(text).trim().slice(0, 300) };
}
