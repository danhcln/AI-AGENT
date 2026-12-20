// Đọc cấu hình từ URL và sessionStorage (token, chế độ mock).
export const TOKEN_KEY = 'company_token';

export function parseQuery(search) {
  const q = new URLSearchParams(search ?? '');
  return { token: q.get('token'), mock: q.get('mock') === '1' };
}

// `storage` giống sessionStorage (getItem/setItem). Có ?token= thì lưu lại; không thì lấy bản đã lưu.
export function resolveToken(search, storage) {
  const { token } = parseQuery(search);
  if (token) {
    try { storage?.setItem(TOKEN_KEY, token); } catch { /* bỏ qua */ }
    return token;
  }
  try { return storage?.getItem(TOKEN_KEY) ?? null; } catch { return null; }
}

// Thời gian chờ nối lại SSE: tăng dần, tối đa 15 giây.
export function reconnectDelay(attempt) {
  return Math.min(15000, 1000 * 2 ** Math.max(0, attempt));
}

// Trả về đường dẫn + query mới không còn `token` (giữ các tham số khác như mock, hash).
export function stripToken(search, pathname = '/', hash = '') {
  const q = new URLSearchParams(search ?? '');
  q.delete('token');
  const rest = q.toString();
  return `${pathname}${rest ? `?${rest}` : ''}${hash}`;
}
