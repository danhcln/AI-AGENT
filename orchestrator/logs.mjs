// Đổi dòng stream-json thành LogEntry (contracts/log-entry.schema.json) cho nhật ký realtime (P4).
// Che token 64 ký tự hex và mọi đường dẫn chứa data/; không ghi nội dung file. Chủ sở hữu: Orchestrator.

// Che mọi dãy hex >= 32 ký tự, kể cả dính chữ hoặc `_` (không dùng \b; F-15).
const HEX64 = /[0-9a-f]{32,}/gi;
const DATA_PATH = /[^\s"'`<>|]*\bdata[\\/][^\s"'`<>|]*/gi;

export function redact(s) {
  return String(s ?? '').replace(HEX64, '[đã che]').replace(DATA_PATH, '[đường dẫn data đã che]');
}

export function clip(s, n = 500) {
  const t = redact(s).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

// Tóm tắt input công cụ: đường dẫn nếu có, không thì 120 ký tự đầu của lệnh. Không bao giờ ghi nội dung file.
export function toolSummary(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  const target = i.file_path ?? i.path ?? i.notebook_path ?? i.pattern ?? i.url ?? null;
  const cmd = i.command ?? null;
  // Che trước rồi mới cắt, để token nằm ở chỗ cắt không lộ một phần (F-15).
  const detail = target ?? (cmd ? redact(cmd).slice(0, 120) : '');
  return clip(detail ? `${name}: ${detail}` : String(name ?? 'tool'));
}

// ctx: { agent_id, task_id, session_id }. Trả mảng LogEntry (có thể rỗng).
export function eventToEntries(ev, ctx, now = () => new Date().toISOString()) {
  const base = () => ({ v: 1, ts: now(), agent_id: ctx.agent_id, task_id: ctx.task_id ?? null, session_id: ctx.session_id ?? null });
  const out = [];
  if (!ev || typeof ev !== 'object') return out;
  if (ev.type === 'system' && ev.subtype === 'init') {
    out.push({ ...base(), kind: 'start', text: clip(`Bắt đầu lượt${ev.model ? ` (${ev.model})` : ''}`) });
  } else if (ev.type === 'assistant' && Array.isArray(ev.message?.content)) {
    for (const c of ev.message.content) {
      if (c?.type === 'text' && typeof c.text === 'string' && c.text.trim()) out.push({ ...base(), kind: 'text', text: clip(c.text) });
      else if (c?.type === 'tool_use') out.push({ ...base(), kind: 'tool', text: toolSummary(c.name, c.input) });
    }
  } else if (ev.type === 'user' && Array.isArray(ev.message?.content)) {
    for (const c of ev.message.content) {
      if (c?.type === 'tool_result' && c.is_error === true) {
        const body = Array.isArray(c.content) ? c.content.map((x) => x?.text ?? '').join(' ') : c.content;
        out.push({ ...base(), kind: 'tool_result', text: clip(`Lỗi công cụ: ${body ?? ''}`) });
      }
    }
  } else if (ev.type === 'result') {
    out.push({ ...base(), kind: ev.is_error ? 'error' : 'result', text: clip(typeof ev.result === 'string' ? ev.result : (ev.subtype ?? 'xong')) });
  }
  return out;
}
