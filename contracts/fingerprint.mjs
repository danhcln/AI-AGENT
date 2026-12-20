// Dấu vân tay của một hành động, dùng để gắn phê duyệt với ĐÚNG hành động đó. Chủ sở hữu: Architect.
// guard (Integration) và backend phải cùng dùng hàm này.
import { createHash } from 'node:crypto';

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

const PATH_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

// Chỉ giữ phần quyết định "hành động là gì", bỏ phần hay đổi giữa hai lần chạy (mô tả, timeout, nội dung).
export function normalizeAction(toolName, toolInput = {}) {
  if (toolName === 'Bash' || toolName === 'PowerShell') {
    return { command: String(toolInput.command ?? '').trim().replace(/\s+/g, ' ') };
  }
  if (PATH_TOOLS.has(toolName)) {
    return { file_path: String(toolInput.file_path ?? toolInput.notebook_path ?? '').replace(/\\/g, '/').toLowerCase() };
  }
  if (toolName === 'WebFetch') return { url: String(toolInput.url ?? '') };
  return toolInput;
}

export function fingerprint(toolName, toolInput) {
  const body = `${toolName}\n${stable(normalizeAction(toolName, toolInput))}`;
  return `sha256:${createHash('sha256').update(body).digest('hex')}`;
}
