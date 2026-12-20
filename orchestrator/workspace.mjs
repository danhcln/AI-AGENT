// Chuẩn bị workspace của một mục tiêu trước mỗi lượt chạy (L3). Chủ sở hữu: Orchestrator.
// - Mỗi mục tiêu có kho git RIÊNG trong workspace/<goal_id>/, để git của agent không đụng kho của công ty
//   (không đổi nhánh thư mục cài đặt, không push mã công ty).
// - Remote `origin`: config.goalRemote nếu Chủ tịch cấu hình; mặc định là kho bare cục bộ
//   <dataDir>/remotes/<goal_id>.git, nên không có gì rời khỏi máy.
// - Chép .claude/agents và .claude/skills vào workspace: Claude Code chỉ tìm agent tới gốc kho git.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const EXCLUDE = ['.claude/', '.orchestrator/'];

// goalRemote: null (kho bare cục bộ), chuỗi (có thể chứa {goal_id}) hoặc hàm (goalId) => chuỗi.
export function goalRemoteUrl(goalRemote, goalId, dataDir) {
  if (typeof goalRemote === 'function') return String(goalRemote(goalId));
  if (typeof goalRemote === 'string' && goalRemote.trim()) return goalRemote.trim().replaceAll('{goal_id}', goalId);
  return join(dataDir, 'remotes', `${goalId}.git`);
}

function git(args, opts = {}) {
  return execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, encoding: 'utf8', ...opts });
}

// Trả về { repo: bool, remote: string|null, error: string|null }. Lỗi git không chặn lượt chạy (chỉ báo).
export function prepareWorkspace({ root, dir, goalId, dataDir, goalRemote = null, gitIdentity }) {
  mkdirSync(dir, { recursive: true });
  for (const d of ['agents', 'skills']) {
    const src = join(root, '.claude', d);
    if (existsSync(src)) cpSync(src, join(dir, '.claude', d), { recursive: true, force: true });
  }
  const out = { repo: existsSync(join(dir, '.git')), remote: null, error: null };
  try {
    if (!out.repo) {
      git(['init', '-q', dir]);
      git(['-C', dir, 'symbolic-ref', 'HEAD', 'refs/heads/main']); // nhánh mặc định main, cả với git cũ
      out.repo = true;
    }
    const excl = join(dir, '.git', 'info', 'exclude');
    mkdirSync(join(dir, '.git', 'info'), { recursive: true });
    const cur = existsSync(excl) ? readFileSync(excl, 'utf8') : '';
    const missing = EXCLUDE.filter((l) => !cur.split(/\r?\n/).includes(l));
    if (missing.length) writeFileSync(excl, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
    if (gitIdentity) {
      git(['-C', dir, 'config', 'user.name', gitIdentity.name]);
      git(['-C', dir, 'config', 'user.email', gitIdentity.email]);
    }
    const url = goalRemoteUrl(goalRemote, goalId, dataDir);
    if (!goalRemote && !existsSync(url)) {
      mkdirSync(url, { recursive: true });
      git(['init', '-q', '--bare', url]);
    }
    let current = null;
    try { current = git(['-C', dir, 'remote', 'get-url', 'origin']).trim(); } catch { /* chưa có origin */ }
    if (current === null) git(['-C', dir, 'remote', 'add', 'origin', url]);
    else if (current !== url) git(['-C', dir, 'remote', 'set-url', 'origin', url]);
    out.remote = url;
  } catch (e) {
    out.error = String(e.stderr || e.message).trim().slice(0, 300);
  }
  return out;
}
