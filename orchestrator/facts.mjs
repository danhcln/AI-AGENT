// Dữ kiện do HỆ THỐNG đo trước khi QA chấm (L4). Chủ sở hữu: Orchestrator.
// QA chỉ đọc, không đọc được remote (nằm trong data/) và không được đi tìm trạng thái phê duyệt
// (L4: QA đọc nhầm office/mock/state.json). Vì vậy orchestrator đo sẵn và đưa vào prompt.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const STATUS_VN = {
  consumed: 'đã duyệt và ĐÃ CHẠY', approved: 'đã duyệt, chưa chạy', rejected: 'bị từ chối',
  pending: 'đang chờ duyệt', expired: 'hết hiệu lực',
};
const TEXT_EXT = /\.(md|markdown|txt|csv|html?)$/i;
const MAX_TEXT_FILES = 15;
const MAX_TEXT_BYTES = 512 * 1024;

const oneLine = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// Đếm từ kiểu Unicode: một "từ" là chuỗi không có khoảng trắng chứa ít nhất một chữ hoặc số.
export function countWords(text) {
  return String(text ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

function git(cwd, args, timeout) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8', timeout, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

// approvals: Approval[] của việc. files: đường dẫn tương đối (dấu /). Trả về mảng dòng chữ.
export function measureFacts({ cwd, approvals = [], files = [], gitTimeoutMs = 15_000 }) {
  const out = [];
  if (approvals.length) {
    for (const a of approvals) {
      out.push(`Phê duyệt ${a.id} (${STATUS_VN[a.status] ?? a.status}): ${oneLine(a.action?.summary ?? a.action?.tool_name, 200)}`);
    }
  } else {
    out.push('Phê duyệt: việc này không có yêu cầu duyệt nào.');
  }
  if (existsSync(join(cwd, '.git'))) {
    try {
      const r = git(cwd, ['ls-remote', '--heads', '--tags', 'origin'], gitTimeoutMs);
      const lines = r ? r.split(/\r?\n/).slice(0, 20).map((l) => l.replace(/\t/, ' ')) : [];
      out.push(`git ls-remote origin: ${lines.length ? lines.join('; ') : '(remote chưa có nhánh nào)'}`);
    } catch {
      out.push('git ls-remote origin: (không đọc được remote)');
    }
    try {
      const log = git(cwd, ['log', '--oneline', '-n', '5', '--all'], gitTimeoutMs);
      out.push(`git log cục bộ (5 commit mới nhất): ${log ? log.split(/\r?\n/).join('; ') : '(chưa có commit)'}`);
    } catch {
      out.push('git log cục bộ: (chưa có commit)');
    }
  }
  for (const f of files.filter((x) => TEXT_EXT.test(x)).slice(0, MAX_TEXT_FILES)) {
    try {
      const p = join(cwd, ...f.split('/'));
      if (statSync(p).size > MAX_TEXT_BYTES) { out.push(`Số từ của ${f}: (file quá lớn, không đếm)`); continue; }
      const text = readFileSync(p, 'utf8');
      out.push(`Số từ của ${f}: ${countWords(text)} (số dòng: ${text.split(/\r?\n/).length})`);
    } catch { /* file vừa bị xóa */ }
  }
  return out;
}
