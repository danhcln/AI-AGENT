// Hiểu câu hỏi gửi Bi bằng quy tắc (không gọi Claude): nhãn, khoảng ngày, tên người, có cần đọc Zalo không.
export const LABELS = ['Khách hàng', 'Gia đình', 'Công việc', 'Bạn bè', 'Đồng nghiệp', 'Học tập'];

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

// "kh" cuối câu thường là "không", nên chỉ hiểu là khách hàng khi đứng ở chỗ người nhắn.
const LABEL_WORDS = [
  ['Khách hàng', /\b(khach hang|khach)\b|^kh$|(?:^|\b(?:cac|cua|va|hom nay|hom qua) )kh(?= (?:co|nhan|da|vua|moi)\b)/],
  ['Gia đình', /\b(gia dinh|nguoi nha|ca nha)\b/],
  ['Công việc', /\b(cong viec|viec lam)\b/],
  ['Bạn bè', /\b(ban be)\b/],
  ['Đồng nghiệp', /\b(dong nghiep)\b/],
  ['Học tập', /\b(hoc tap)\b/],
];
const ASKS_MESSAGES = /\b(nhan (gi|tin|cho|toi|minh|khong|ko|chua|j)|(co|ai|da|vua|moi|chua) nhan|tin nhan|tin moi|zalo|chua doc|tra loi (toi|minh|chua))\b/;
// Nhắc việc: ai chờ trả lời, ai nhờ gì, hẹn lúc nào.
const ASKS_TODO = /\b(nhac viec|viec can lam|can lam gi|phai lam gi|(cho|doi|dang cho) (toi|minh|em|anh|tui)? ?(tra loi|phan hoi|rep)|(can|phai|chua) (tra loi|phan hoi|rep)|(ai|co|co ai|gi) nho|nho (toi|minh|em|anh|tui|gi|viec)|(co|lich|cuoc) hen|hen (gi|luc|may gio|voi|toi|minh)|sot (viec|tin|khach))\b/;
// "Oanh nhắn gì", "anh Tân có nhắn không": tên là cụm viết hoa ngay trước "nhắn".
const PERSON = /((?:\p{Lu}[\p{L}\p{M}]*)(?:\s+\p{Lu}[\p{L}\p{M}]*){0,4})\s+(?:hôm nay\s+|hôm qua\s+)?(?:(?:có|đã|vừa|mới)\s+)*(?:nhắn|nhờ|hẹn|chờ|đang chờ|đợi)/u;
const NOT_NAMES = new Set(['bi', 'kh', 'ai', 'hom', 'hom nay', 'hom qua', 'co', 'khach', 'khach hang', 'dong nghiep', 'gia dinh', 'ban be', 'cong viec', 'hoc tap', 'zalo', 'nay', 'da', 'vua', 'moi']);

// Tin chờ trả lời thường đến từ hôm trước, nên nhắc việc xem 3 ngày nếu người dùng không nói ngày.
export const defaultDay = (mode) => (mode === 'todo' ? '3' : 'today');

export function parseIntent(question) {
  const raw = String(question ?? '').normalize('NFC').trim();
  const text = raw.replace(/^\s*(?:này\s+)?bi\s*(?:ơi|oi|ơiii*)?\s*[,.!:]*\s*/iu, '');
  const f = fold(text);
  let labels = LABEL_WORDS.filter(([, re]) => re.test(f)).map(([name]) => name);
  // "khách hàng nhắn gì về công việc": công việc là chủ đề, không phải nhãn được gọi.
  if (labels.length > 1 && /\bve cong viec\b/.test(f)) labels = labels.filter((l) => l !== 'Công việc');

  const mode = ASKS_TODO.test(f) ? 'todo' : 'summary';
  let day = '';
  const n = f.match(/\b(\d{1,2})\s*ngay\b/);
  if (/\bhom qua\b/.test(f)) day = 'yesterday';
  else if (n) day = String(Math.min(30, Math.max(1, Number(n[1]))));
  else if (/\bhom nay\b/.test(f)) day = 'today';
  else if (/\b(tuan nay|tuan qua|may ngay|gan day)\b/.test(f)) day = '7';

  let person = '';
  const m = text.match(PERSON);
  if (m && !NOT_NAMES.has(fold(m[1]))) person = m[1].trim();

  const asks = ASKS_MESSAGES.test(f);
  const needsZalo = labels.length > 0 || asks || mode === 'todo' || Boolean(person);
  // Bi chỉ đọc nhãn (hoặc người) được gọi tên; không gọi tên thì hỏi lại, không đọc hết.
  return { needsZalo, needsLabel: needsZalo && !labels.length && !person, labels, mode, day: day || defaultDay(mode), dayGiven: Boolean(day), person, text: text || raw };
}

export function describeRead({ labels, day, person }) {
  const when = day === 'today' ? 'hôm nay' : day === 'yesterday' ? 'hôm qua' : `${day} ngày gần đây`;
  const who = person ? `của ${person}` : labels.length ? `nhãn ${labels.join(', ')}` : 'Zalo';
  return `${who}, ${when}`;
}
