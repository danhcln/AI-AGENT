// Đọc và kiểm tra kế hoạch CEO, đọc kết quả QA. Hàm thuần. Chủ sở hữu: Orchestrator.
import { check } from '../contracts/index.mjs';

// Lấy đối tượng JSON từ chữ agent trả về: bỏ khối ```json, hoặc cắt từ '{' đầu tới '}' cuối.
export function extractJson(text) {
  if (typeof text !== 'string') return { error: 'Không có kết quả chữ' };
  const candidates = [];
  const t = text.trim();
  candidates.push(t);
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1].trim());
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) candidates.push(t.slice(a, b + 1));
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === 'object' && !Array.isArray(v)) return { value: v };
    } catch { /* thử cách khác */ }
  }
  return { error: 'Không tìm thấy đối tượng JSON hợp lệ trong kết quả' };
}

// O-1: CEO không được gắn điều kiện "chờ Chủ tịch xác nhận" vào việc; hệ thống tự hỏi khi người làm thực hiện.
const WAIT_FOR_APPROVAL = [
  /chờ\s+(?:chủ tịch\s+)?(?:duyệt|phê duyệt|xác nhận|đồng ý)/i,
  /sau khi\s+(?:được\s+)?(?:chủ tịch\s+)?(?:duyệt|phê duyệt|xác nhận|đồng ý|cho phép)/i,
  /(?:khi|nếu)\s+(?:có\s+|được\s+)?(?:chủ tịch\s+)(?:duyệt|phê duyệt|xác nhận|đồng ý|cho phép)/i,
  /(?:wait(?:ing)? for|after|once|upon)\s+(?:the\s+)?(?:chairman'?s?\s+)?(?:approv|confirm)/i,
];
// L2: mã thoát không quan sát được qua công cụ Bash khi lệnh thành công, nên không dùng làm done_when.
const EXIT_CODE = /mã thoát|exit[ _-]?code|exit status|\$\?|%errorlevel%|\$LASTEXITCODE/i;
export function mentionsExitCode(text) {
  return EXIT_CODE.test(String(text ?? ''));
}

export function waitsForApproval(text) {
  return WAIT_FOR_APPROVAL.some((re) => re.test(String(text ?? '')));
}

// Trả về { plan, order } hoặc { errors: [...] }. order: các key theo thứ tự tô-pô (phụ thuộc đứng trước).
// readOnly: id các phòng chỉ đọc (QA): không giao việc được vì không ghi được sản phẩm (L3).
// L4: việc đòi git hay chạy lệnh mà giao cho phòng không chạy được lệnh thì không thể đạt.
const NEEDS_COMMANDS = /\bgit\b|\bcommit\b|\bpush\b|ls-remote|chạy lệnh|chạy (?:kiểm thử|thử nghiệm|test)|\bnpm\s+(?:test|run)|node --test/i;
export function needsCommands(text) {
  return NEEDS_COMMANDS.test(String(text ?? ''));
}
// L4: tiêu chí không đo được bằng cách đọc file.
const UNMEASURABLE = /\bA4\b|vừa (?:một|1) trang|ngắn gọn|chuyên nghiệp|hấp dẫn|thuyết phục|dễ hiểu|đẹp mắt|chất lượng cao/i;
export function unmeasurable(text) {
  return String(text ?? '').match(UNMEASURABLE)?.[0] ?? null;
}

// L5 (G-02): done_when đòi lưu ls-remote/đầu ra push vào file buộc commit thêm rồi push lần hai (hỏi duyệt hai lần).
const PUSH_PROOF = /ls-remote|(?:đầu ra|kết quả|output|log)\s+(?:của\s+)?(?:lệnh\s+)?`?git\s+push/i;
const FILE_WORD = /\bfile\b|tệp|\blưu\b|ghi vào|\.(?:txt|log|md)\b/i;
export function pushProofFile(text) {
  const s = String(text ?? '');
  return PUSH_PROOF.test(s) && FILE_WORD.test(s);
}

// noShell: id các phòng không chạy được lệnh (không có Bash/PowerShell).
export function validatePlan(text, departmentIds, { maxTasks = 8, readOnly = [], noShell = [] } = {}) {
  const { value, error } = extractJson(text);
  if (error) return { errors: [error] };
  const errors = check('plan', value);
  if (errors.length) return { errors };
  const deps = new Set(departmentIds);
  const keys = new Set();
  if (value.tasks.length > maxTasks) errors.push(`Kế hoạch có ${value.tasks.length} việc, tối đa ${maxTasks}`);
  for (const t of value.tasks) {
    if (keys.has(t.key)) errors.push(`key "${t.key}" bị trùng`);
    keys.add(t.key);
    if (readOnly.includes(t.department)) {
      errors.push(`Việc "${t.key}": phòng "${t.department}" chỉ đọc, không ghi được sản phẩm; giao cho phòng khác (hệ thống tự cho QA chấm từng việc)`);
    } else if (!deps.has(t.department)) errors.push(`Việc "${t.key}": không có phòng ban "${t.department}"`);
    if (waitsForApproval(t.brief) || waitsForApproval(t.done_when)) {
      errors.push(`Việc "${t.key}": không được thêm điều kiện chờ Chủ tịch duyệt/xác nhận vào brief hay done_when; giao thẳng hành động, hệ thống tự hỏi Chủ tịch`);
    }
    if (noShell.includes(t.department) && (needsCommands(t.done_when) || needsCommands(t.brief))) {
      errors.push(`Việc "${t.key}": phòng "${t.department}" không chạy được lệnh nên không làm được git/commit/push/chạy lệnh; chỉ yêu cầu file, hoặc giao phần đó cho phòng có nhãn [CHẠY ĐƯỢC LỆNH]`);
    }
    const vague = unmeasurable(t.done_when);
    if (vague) {
      errors.push(`Việc "${t.key}": done_when có tiêu chí không đo được ("${vague}"); chỉ ghi điều kiểm được bằng cách đọc file hoặc kết quả git`);
    }
    if (pushProofFile(t.done_when)) {
      errors.push(`Việc "${t.key}": done_when không được đòi lưu kết quả git ls-remote hay git push vào file (phải push lại lần nữa); chỉ ghi "nhánh X có trên remote origin", hệ thống tự đo remote cho QA`);
    }
    if (mentionsExitCode(t.done_when)) {
      errors.push(`Việc "${t.key}": done_when không được dựa vào mã thoát (Bash không hiện mã thoát khi thành công); dùng bằng chứng quan sát được như nội dung file, đầu ra lệnh lưu vào file, nhánh trên remote`);
    }
  }
  for (const t of value.tasks) {
    for (const d of t.depends_on) {
      if (d === t.key) errors.push(`Việc "${t.key}" phụ thuộc chính nó`);
      else if (!keys.has(d)) errors.push(`Việc "${t.key}" phụ thuộc "${d}" không có trong kế hoạch`);
    }
  }
  if (errors.length) return { errors };
  const order = topoOrder(value.tasks);
  if (!order) return { errors: ['depends_on tạo vòng phụ thuộc'] };
  return { plan: value, order };
}

export function topoOrder(tasks) {
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const state = new Map(); // 1 đang thăm, 2 xong
  const out = [];
  const visit = (k) => {
    if (state.get(k) === 2) return true;
    if (state.get(k) === 1) return false;
    state.set(k, 1);
    for (const d of byKey.get(k).depends_on) if (!visit(d)) return false;
    state.set(k, 2);
    out.push(k);
    return true;
  };
  for (const t of tasks) if (!visit(t.key)) return null;
  return out;
}

// QA phải trả { verdict: 'pass'|'fail', notes }. Sai thì { error }.
export function parseQa(text) {
  const { value, error } = extractJson(text);
  if (error) return { error };
  if (value.verdict !== 'pass' && value.verdict !== 'fail') return { error: 'verdict phải là "pass" hoặc "fail"' };
  const notes = typeof value.notes === 'string' ? value.notes : (value.notes == null ? '' : JSON.stringify(value.notes));
  return { verdict: value.verdict, notes: notes.slice(0, 4000) };
}

// L3: agent báo không thể hoàn thành chỉ khi câu trả lời BẮT ĐẦU bằng mã (bỏ qua ký tự markdown đầu dòng).
// Nhắc tới mã ở giữa câu ("tôi không dùng mã KHONG_THE_HOAN_THANH") không tính.
export const CANNOT_FINISH = 'KHONG_THE_HOAN_THANH';
export function cannotFinish(text) {
  return String(text ?? '').trimStart().replace(/^[*`_#>\s-]+/, '').startsWith(CANNOT_FINISH);
}
