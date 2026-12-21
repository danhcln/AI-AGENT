// Xem kết quả (file đầu ra) của các mục tiêu ngay trên văn phòng web. Chủ sở hữu: Backend.
// CHỈ ĐỌC, chỉ token Chủ tịch (server.mjs chặn token agent), và chỉ trong <root>/workspace/<goal_id>/:
// - goal_id phải đúng mẫu G-YYYYMMDD-NN và có trong store (không đoán thư mục tùy ý);
// - đường dẫn tương đối dạng a/b/c.md: không tuyệt đối, không '\', không ':', không '..',
//   không đoạn bắt đầu bằng '.' (chặn .git, .claude, .orchestrator, .env...);
// - không đi qua symlink/junction ở bất kỳ đoạn nào, và realpath phải nằm trong workspace thật;
// - chỉ đuôi văn bản trong danh sách, tối đa MAX_FILE_BYTES, phải là UTF-8 và không có byte 0.
// data/ (token, approvals...) nằm ngoài workspace nên không bao giờ tới được.
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { extname, join, sep } from 'node:path';

export const GOAL_ID_RE = /^G-[0-9]{8}-[0-9]{2,}$/;
export const MAX_FILE_BYTES = 512 * 1024;
export const MAX_LIST_FILES = 300;
const MAX_DEPTH = 8;
const MAX_PATH_LEN = 400;
export const TEXT_EXTS = new Set([
  '.md', '.markdown', '.txt', '.csv', '.tsv', '.json', '.html', '.htm', '.css', '.js', '.mjs', '.cjs', '.ts',
  '.py', '.sql', '.xml', '.yaml', '.yml', '.log', '.ps1', '.sh', '.bat', '.cmd', '.toml', '.ini',
]);
// Tên file nhạy cảm dù đuôi là văn bản.
const SECRET_NAME_RE = /(^|[-_.])(token|secret|secrets|credential|credentials|password|passwd)([-_.]|$)/i;

export class ResultError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const isViewable = (name) => TEXT_EXTS.has(extname(name).toLowerCase()) && !SECRET_NAME_RE.test(name);

function realOrNull(p) { try { return realpathSync(p); } catch { return null; } }

// Kiểm tra đường dẫn tương đối; trả mảng đoạn, hoặc ném 400/403.
export function checkRelPath(rel) {
  if (typeof rel !== 'string' || !rel || rel.length > MAX_PATH_LEN) throw new ResultError(400, 'Thiếu hoặc sai path');
  if (rel.includes('\0') || rel.includes('\\') || rel.includes(':') || rel.startsWith('/')) throw new ResultError(403, 'Đường dẫn bị chặn');
  const parts = rel.split('/');
  for (const p of parts) {
    if (!p || p === '.' || p === '..' || p.startsWith('.') || /[\s.]$/.test(p)) throw new ResultError(403, 'Đường dẫn bị chặn');
  }
  if (!isViewable(parts.at(-1))) throw new ResultError(415, 'Chỉ xem được file văn bản (md, txt, json, csv...)');
  return parts;
}

// Liệt kê file trong một thư mục mục tiêu: bỏ đoạn bắt đầu bằng '.', bỏ symlink, giới hạn số file và độ sâu.
function listGoalFiles(dir) {
  const out = [];
  let truncated = false;
  const walk = (d, rel, depth) => {
    if (depth > MAX_DEPTH || truncated) return;
    let names;
    try { names = readdirSync(d).sort(); } catch { return; }
    for (const n of names) {
      if (n.startsWith('.') || n === 'node_modules') continue;
      const p = join(d, n);
      let st;
      try { st = lstatSync(p); } catch { continue; }
      if (st.isSymbolicLink()) continue;
      const r = rel ? `${rel}/${n}` : n;
      if (st.isDirectory()) { walk(p, r, depth + 1); continue; }
      if (!st.isFile()) continue;
      if (out.length >= MAX_LIST_FILES) { truncated = true; return; }
      out.push({ path: r, size: st.size, mtime: new Date(st.mtimeMs).toISOString(), viewable: isViewable(n) && st.size <= MAX_FILE_BYTES });
    }
  };
  walk(dir, '', 0);
  return { files: out, truncated };
}

export function createResults({ workspaceDir, store }) {
  const wsReal = () => realOrNull(workspaceDir);

  // Thư mục thật của mục tiêu, hoặc null nếu chưa có / không hợp lệ.
  function goalDir(goalId) {
    const ws = wsReal();
    if (!ws) return null;
    const p = join(ws, goalId);
    let st;
    try { st = lstatSync(p); } catch { return null; }
    if (st.isSymbolicLink() || !st.isDirectory()) return null;
    const real = realOrNull(p);
    return real && real.startsWith(ws + sep) ? real : null;
  }

  function checkGoal(goalId) {
    if (typeof goalId !== 'string' || !GOAL_ID_RE.test(goalId)) throw new ResultError(400, 'goal_id không hợp lệ');
    const goal = store.listGoals().find((g) => g.id === goalId);
    if (!goal) throw new ResultError(404, `Không có mục tiêu ${goalId}`);
    return goal;
  }

  // Danh sách mục tiêu (mới nhất trước) kèm việc và file đầu ra.
  function list() {
    const tasks = store.listTasks();
    const goals = store.listGoals().filter((g) => GOAL_ID_RE.test(g.id))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return {
      max_file_bytes: MAX_FILE_BYTES,
      goals: goals.map((g) => {
        const dir = goalDir(g.id);
        const { files, truncated } = dir ? listGoalFiles(dir) : { files: [], truncated: false };
        return {
          goal_id: g.id, text: g.text, status: g.status, summary: g.summary ?? null, created_at: g.created_at, updated_at: g.updated_at,
          tasks: tasks.filter((t) => t.goal_id === g.id).map((t) => ({
            id: t.id, title: t.title, department: t.department, status: t.status, qa_verdict: t.qa?.verdict ?? null,
            deliverables: (t.deliverables ?? []).filter((f) => typeof f === 'string'),
          })),
          files, truncated,
        };
      }),
    };
  }

  // Nội dung một file văn bản trong workspace/<goal_id>/.
  function read(goalId, rel) {
    checkGoal(goalId);
    const parts = checkRelPath(rel);
    const base = goalDir(goalId);
    if (!base) throw new ResultError(404, 'Mục tiêu chưa có thư mục kết quả');
    let cur = base;
    for (const p of parts) { // không đi qua symlink/junction ở bất kỳ đoạn nào
      cur = join(cur, p);
      let st;
      try { st = lstatSync(cur); } catch { throw new ResultError(404, 'Không tìm thấy file'); }
      if (st.isSymbolicLink()) throw new ResultError(403, 'Đường dẫn bị chặn');
    }
    const real = realOrNull(cur);
    if (!real || !real.startsWith(base + sep)) throw new ResultError(403, 'Đường dẫn bị chặn');
    const st = lstatSync(real);
    if (!st.isFile()) throw new ResultError(404, 'Không tìm thấy file');
    if (st.size > MAX_FILE_BYTES) throw new ResultError(413, `File quá lớn để xem (tối đa ${MAX_FILE_BYTES / 1024} KB)`);
    const buf = readFileSync(real);
    if (buf.length > MAX_FILE_BYTES) throw new ResultError(413, `File quá lớn để xem (tối đa ${MAX_FILE_BYTES / 1024} KB)`);
    if (buf.includes(0)) throw new ResultError(415, 'File không phải văn bản');
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { throw new ResultError(415, 'File không phải văn bản UTF-8'); }
    return { goal_id: goalId, path: parts.join('/'), size: buf.length, mtime: new Date(st.mtimeMs).toISOString(), text };
  }

  return { list, read };
}
