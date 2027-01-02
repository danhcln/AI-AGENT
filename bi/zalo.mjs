// Gọi zalo-reader.ps1 và kiểm tra JSON trả về theo hợp đồng trong README.md.
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const READER_ERRORS = {
  ZALO_NOT_RUNNING: 'Zalo chưa chạy và Bi không tự bật được. Bạn mở Zalo rồi hỏi lại nhé.',
  ZALO_LOCKED: 'Zalo đang bị khóa hoặc chưa đăng nhập. Bạn mở khóa rồi hỏi lại Bi nhé.',
  ZALO_LOADING: 'Zalo đang mở nhưng chưa tải xong. Bạn chờ khoảng nửa phút rồi hỏi lại Bi nhé.',
  ZALO_ASLEEP: 'Zalo đang chạy nhưng chưa hiện nội dung từ lúc bật máy, và Bi không tự đánh thức được. Bạn mở cửa sổ Zalo lên một lần rồi hỏi lại Bi nhé.',
  ZALO_HIDDEN: 'Zalo đang chạy ẩn và Bi không tự mở lại được. Bạn mở Zalo lên (thu nhỏ cũng được) rồi hỏi lại nhé.',
  ZALO_OPEN: 'Zalo đang mở phía sau. Nếu Bi lọc lúc này thì Zalo sẽ nhảy lên màn hình nên Bi đã dừng. Bạn thu nhỏ Zalo xuống thanh tác vụ rồi hỏi lại nhé.',
  NOT_IN_CHATS: 'Zalo đang ở mục khác hoặc ô tìm kiếm còn mở. Bạn bấm vào mục Tin nhắn trong Zalo rồi hỏi lại Bi nhé.',
  LABEL_NOT_FOUND: 'Bi không tìm thấy nhãn đó trong mục Phân loại của Zalo.',
  USER_BUSY: 'Bạn đang thao tác trên máy nên Bi chưa đọc được. Bạn rời tay vài giây rồi hỏi lại Bi nhé.',
  UNKNOWN_LAYOUT: 'Bi chưa nhận ra màn hình Zalo hiện tại nên chưa đọc được. Bạn mở mục Tin nhắn trong Zalo rồi hỏi lại nhé. Nếu vẫn vậy thì bộ đọc cần được sửa.',
  TIMEOUT: 'Bi đọc Zalo quá lâu nên đã dừng lại. Bạn thử hỏi hẹp hơn, ví dụ một nhãn trong hôm nay.',
  INTERNAL: 'Bi gặp lỗi khi đọc Zalo.',
};
export const readerMessage = (code) => READER_ERRORS[code] ?? READER_ERRORS.INTERNAL;

// Danh sách trống chỉ được hiểu là "không có tin" khi bộ đọc xác nhận đã xem hết các hàng. Ngược lại là đọc hụt.
export function emptyMessage(reads, what) {
  if (reads.some((r) => r.chats.length)) return null;
  const untagged = reads.filter((r) => r.scan?.empty_label).map((r) => r.label);
  if (untagged.length === reads.length) return { text: `Trong Zalo, nhãn ${untagged.join(', ')} chưa gắn cho cuộc trò chuyện nào nên Bi không có gì để đọc. Bạn gắn nhãn cho chat của họ trong Zalo rồi hỏi lại, hoặc hỏi Bi theo tên người.`, error: 'EMPTY_LABEL' };
  if (reads.every((r) => r.scan?.rows > 0 && r.scan.list_end && !r.warnings.length)) return { text: `Bi đã xem hết danh sách ${what} và không thấy tin nhắn nào, tính cả tin bạn đã xem.` };
  return { text: `Bi chưa đọc được danh sách ${what} trong Zalo nên chưa biết có tin nhắn hay không. Bạn hỏi lại giúp Bi nhé.`, error: 'EMPTY_READ' };
}

// Ai nói câu cuối: tính sẵn để model khỏi đoán. Chat chưa mở thì dòng xem trước của Zalo bắt đầu bằng "Bạn:" khi là tin của mình.
export function withLastFrom(read) {
  return { ...read, chats: read.chats.map((c) => {
    const m = c.messages.at(-1);
    const mine = m ? m.from === 'me' : /^Bạn\s*:/.test(String(c.preview ?? '').normalize('NFC'));
    return { ...c, last_from: mine ? 'me' : m || c.preview ? 'other' : 'unknown' };
  }) };
}

export function readerArgs({ script, label = '', day = 'today', person = '', skipUnread = false }) {
  const a = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Label', label, '-Day', String(day), '-Person', person, '-MaxChats', '12'];
  if (skipUnread) a.push('-SkipUnread');
  return a;
}

export function parseReader(stdout) {
  let v;
  try { v = JSON.parse(String(stdout).replace(/^\ufeff/, '').trim()); } catch { return { ok: false, error: 'INTERNAL' }; }
  if (v?.ok === false) return { ok: false, error: READER_ERRORS[v.error] ? v.error : 'INTERNAL', ...(v.message ? { detail: String(v.message).slice(0, 300) } : {}) };
  if (v?.ok !== true) return { ok: false, error: 'INTERNAL' };
  // ConvertTo-Json của PowerShell 5.1 có thể biến mảng một phần tử thành đối tượng.
  const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  return { ...v, warnings: arr(v.warnings), chats: arr(v.chats).map((c) => ({ ...c, messages: arr(c.messages) })) };
}

export function createReader({ root, command = 'powershell.exe', prefix = null, timeoutMs = 150_000 }) {
  const script = join(root, 'bi', 'zalo-reader.ps1');
  // Quá hạn thì chỉ dừng bộ đọc, không dừng cả cây: tiến trình canh của nó phải sống để cho cửa sổ Zalo hiện lại, rồi tự thoát.
  return (request) => new Promise((resolve) => {
    const child = spawn(command, prefix ? [...prefix, JSON.stringify(request)] : readerArgs({ script, ...request }), { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'ignore'], detached: process.platform !== 'win32' });
    let out = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => { clearTimeout(timer); resolve({ ok: false, error: 'INTERNAL' }); });
    child.on('close', () => { clearTimeout(timer); resolve(timedOut ? { ok: false, error: 'TIMEOUT' } : parseReader(out)); });
  });
}
