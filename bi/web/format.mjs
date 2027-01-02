// Chuyển câu trả lời của Bi (đoạn văn, "- ", **đậm**) thành cấu trúc; giao diện vẽ bằng textContent, không bao giờ innerHTML.
export function inline(text) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((t) => (/^\*\*[^*]+\*\*$/.test(t) ? { bold: true, text: t.slice(2, -2) } : { bold: false, text: t }));
}
export function blocks(text) {
  const out = [];
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) { out.push(null); continue; }
    const li = line.match(/^[-*•]\s+(.*)$/);
    const prev = out.at(-1);
    if (li) { if (prev?.type === 'ul') prev.items.push(inline(li[1])); else out.push({ type: 'ul', items: [inline(li[1])] }); }
    else out.push({ type: 'p', parts: inline(line) });
  }
  return out.filter(Boolean);
}
