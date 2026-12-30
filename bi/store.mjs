// Một cuộc trò chuyện liên tục, lưu ở data/bi/conversation.jsonl (chỉ câu hỏi và câu trả lời, không lưu tin nhắn Zalo gốc).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

export function createStore(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'conversation.jsonl');
  const messages = [];
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { messages.push(JSON.parse(line)); } catch { /* dòng ghi dở khi tắt máy: bỏ qua */ }
    }
  }
  return {
    all: () => messages,
    recent: (n) => messages.slice(-n),
    add(role, text, extra = {}) {
      const m = { id: randomUUID(), role, text, at: new Date().toISOString(), ...extra };
      messages.push(m);
      appendFileSync(file, `${JSON.stringify(m)}\n`, 'utf8');
      return m;
    },
  };
}
