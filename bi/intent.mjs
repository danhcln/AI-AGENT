// Hiểu câu hỏi gửi Bi bằng quy tắc (không gọi Claude): nhãn, khoảng ngày, tên người, có cần đọc Zalo không.
export const LABELS = ['Khách hàng', 'Gia đình', 'Công việc', 'Bạn bè', 'Đồng nghiệp', 'Học tập'];

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

const LABEL_WORDS = [
  ['Khách hàng', /\b(khach hang|khach|kh)\b/],
  ['Gia đình', /\b(gia dinh|nguoi nha|ca nha)\b/],
  ['Công việc', /\b(cong viec|viec lam)\b/],
  ['Bạn bè', /\b(ban be)\b/],
  ['Đồng nghiệp', /\b(dong nghiep)\b/],
  ['Học tập', /\b(hoc tap)\b/],
];
const ASKS_MESSAGES = /\b(nhan (gi|tin|cho|toi|minh|khong|ko|chua|j)|(co|ai|da|vua|moi|chua) nhan|tin nhan|tin moi|zalo|chua doc|tra loi (toi|minh|chua))\b/;
// "Oanh nhắn gì", "anh Tân có nhắn không": tên là cụm viết hoa ngay trước "nhắn".
const PERSON = /((?:\p{Lu}[\p{L}\p{M}]*)(?:\s+\p{Lu}[\p{L}\p{M}]*){0,4})\s+(?:hôm nay\s+|hôm qua\s+)?(?:(?:có|đã|vừa|mới)\s+)*nhắn/u;
const NOT_NAMES = new Set(['bi', 'ai', 'hom', 'hom nay', 'hom qua', 'co', 'khach', 'khach hang', 'dong nghiep', 'gia dinh', 'ban be', 'cong viec', 'hoc tap', 'zalo', 'nay', 'da', 'vua', 'moi']);

export function parseIntent(question) {
  const raw = String(question ?? '').normalize('NFC').trim();
  const text = raw.replace(/^\s*(?:này\s+)?bi\s*(?:ơi|oi|ơiii*)?\s*[,.!:]*\s*/iu, '');
  const f = fold(text);
  const labels = LABEL_WORDS.filter(([, re]) => re.test(f)).map(([name]) => name);

  let day = 'today';
  const n = f.match(/\b(\d{1,2})\s*ngay\b/);
  if (/\bhom qua\b/.test(f)) day = 'yesterday';
  else if (n) day = String(Math.min(30, Math.max(1, Number(n[1]))));
  else if (/\b(tuan nay|tuan qua|may ngay|gan day)\b/.test(f)) day = '7';

  let person = '';
  const m = text.match(PERSON);
  if (m && !NOT_NAMES.has(fold(m[1]))) person = m[1].trim();

  const asks = ASKS_MESSAGES.test(f);
  return { needsZalo: labels.length > 0 || asks || Boolean(person), labels, day, person, text: text || raw };
}

export function describeRead({ labels, day, person }) {
  const when = day === 'today' ? 'hôm nay' : day === 'yesterday' ? 'hôm qua' : `${day} ngày gần đây`;
  const who = person ? `của ${person}` : labels.length ? `nhãn ${labels.join(', ')}` : 'mọi nhãn';
  return `${who}, ${when}`;
}
