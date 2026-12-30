import { blocks } from '/format.mjs';

const $ = (id) => document.getElementById(id);
// Token đến từ dấu # một lần, giữ trong sessionStorage để tải lại trang vẫn dùng được.
const token = location.hash.slice(1) || sessionStorage.getItem('bi-token') || '';
sessionStorage.setItem('bi-token', token);
history.replaceState(null, '', '/');
const auth = { authorization: `Bearer ${token}` };

const LABELS = [['Khách hàng', '#d91b1b'], ['Đồng nghiệp', '#0068ff'], ['Công việc', '#ff6905'], ['Gia đình', '#f31bc8'], ['Bạn bè', '#fac000'], ['Học tập', '#4bc377']];
const log = $('log');
let messages = [];
let busy = false;
let online = true;
let mode = 'summary';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const dayKey = (at) => new Date(at).toDateString();
function dayName(at) {
  const d = new Date(at);
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (d.toDateString() === new Date().toDateString()) return 'Hôm nay';
  if (d.toDateString() === y.toDateString()) return 'Hôm qua';
  return d.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' });
}
const clock = (at) => new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

function fill(bubble, text) {
  const add = (parent, parts) => { for (const p of parts) parent.append(p.bold ? el('strong', '', p.text) : p.text); };
  bubble.replaceChildren(...blocks(text).map((b) => {
    const n = el(b.type);
    if (b.type === 'p') add(n, b.parts);
    else for (const it of b.items) { const li = el('li'); add(li, it); n.append(li); }
    return n;
  }));
}
function row(m) {
  const r = el('article', `msg ${m.role === 'user' ? 'user' : 'bi'}${m.error ? ' fail' : ''}`);
  if (m.id) r.id = `m-${m.id}`;
  if (m.role !== 'user') { const i = el('img'); i.src = '/bi.svg'; i.alt = 'Bi'; i.width = 30; i.height = 30; r.append(i); }
  const box = el('div');
  const bubble = el('div', 'bubble');
  if (m.role === 'user') bubble.textContent = m.text; else fill(bubble, m.text);
  box.append(bubble);
  if (m.role !== 'user' && m.at) box.append(el('div', 'meta', m.source ? `${clock(m.at)}, đã đọc ${m.source}` : clock(m.at)));
  r.append(box);
  return r;
}
function hello() {
  const h = el('div', 'hello');
  const i = el('img'); i.src = '/bi.svg'; i.alt = '';
  h.append(i, el('h2', '', 'Chào bạn, Bi đây'), el('p', '', 'Bấm một nhãn bên dưới hoặc gõ câu hỏi. Bi sẽ đọc Zalo rồi tóm tắt cho bạn.'));
  return h;
}
function push(m) {
  if (!messages.length) log.replaceChildren();
  if (!messages.length || dayKey(messages.at(-1).at) !== dayKey(m.at)) log.append(el('div', 'day', dayName(m.at)));
  messages.push(m);
  log.append(row(m));
}
const bottom = () => { log.scrollTop = log.scrollHeight; };

function past() {
  const words = $('find').value.trim().toLowerCase();
  const list = messages.filter((m) => m.role === 'user' && m.text.toLowerCase().includes(words)).reverse();
  const nav = $('past');
  nav.replaceChildren();
  let day = '';
  for (const m of list) {
    if (dayName(m.at) !== day) { day = dayName(m.at); nav.append(el('h2', '', day)); }
    const b = el('button', '', m.text);
    b.type = 'button'; b.title = m.text;
    b.onclick = () => {
      const t = document.getElementById(`m-${m.id}`);
      t.scrollIntoView({ block: 'start' });
      t.classList.add('flash');
      setTimeout(() => t.classList.remove('flash'), 1500);
    };
    nav.append(b);
  }
  if (!list.length) nav.append(el('p', 'none', words ? 'Không có câu hỏi nào khớp.' : 'Câu bạn hỏi Bi sẽ nằm ở đây.'));
}
function setBusy(on) {
  busy = on;
  document.body.classList.toggle('busy', on);
  $('state').textContent = on ? 'Đang làm việc' : online ? 'Sẵn sàng' : 'Mất kết nối, đang nối lại';
  $('send').disabled = on || !online;
  for (const b of $('quick').children) b.disabled = on;
}

async function ask(question) {
  if (busy || !question.trim()) return false;
  setBusy(true);
  let live = null;
  let text = '';
  let done = false;
  const wait = (t) => { live ??= log.appendChild(row({ role: 'bi', text: '' })); fill(live.querySelector('.bubble'), t); bottom(); };
  try {
    const res = await fetch('/api/ask', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ question }) });
    if (!res.ok) throw new Error((await res.json()).error);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      buf += value;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const ev = JSON.parse(line);
        if (ev.type === 'question') { push(ev.message); past(); bottom(); }
        else if (ev.type === 'status') wait(ev.text);
        else if (ev.type === 'delta') { text += ev.text; wait(text); }
        else if (ev.type === 'done') { live?.remove(); live = null; push(ev.message); done = true; bottom(); }
      }
    }
    if (!done) throw new Error('Bi bị ngắt giữa chừng. Bạn hỏi lại nhé.');
  } catch (e) {
    live?.remove();
    log.append(row({ role: 'bi', text: e instanceof TypeError ? 'Mất kết nối với Bi. Bạn đóng cửa sổ này rồi bấm lại biểu tượng Bi nhé.' : e.message, error: true }));
    bottom();
  } finally { setBusy(false); $('q').focus(); }
  return true;
}

const q = $('q');
const grow = () => { q.style.height = 'auto'; q.style.height = `${q.scrollHeight}px`; };
q.addEventListener('input', grow);
q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); } });
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = q.value;
  if (busy || !online || !text.trim()) return;
  q.value = ''; grow();
  ask(text);
});
$('find').addEventListener('input', past);
for (const [name, color] of LABELS) {
  const b = el('button', '', '');
  b.type = 'button';
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 15 11'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M2 0h8l5 5.5L10 11H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z'); p.setAttribute('fill', color);
  s.append(p); b.append(s, name);
  b.onclick = () => ask(mode === 'todo' ? `Nhắc việc từ ${name.toLowerCase()}: ai chờ mình trả lời, ai nhờ gì, hẹn lúc nào?` : `Hôm nay ${name.toLowerCase()} có nhắn gì không?`);
  $('quick').append(b);
}

for (const b of $('mode').children) {
  b.onclick = () => {
    mode = b.dataset.mode;
    for (const x of $('mode').children) x.setAttribute('aria-pressed', String(x === b));
    q.placeholder = mode === 'todo' ? 'Khách hàng nào đang chờ mình trả lời?' : 'Hôm nay ai nhắn gì?';
  };
}

const system = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (document.documentElement.dataset.theme ?? (system.matches ? 'dark' : 'light')) === 'dark';
function paintTheme() {
  document.body.classList.toggle('dark', isDark());
  const label = isDark() ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
  $('theme').title = label;
  $('theme').setAttribute('aria-label', label);
}
$('theme').onclick = () => {
  const theme = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  paintTheme();
  fetch('/api/theme', { method: 'PUT', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ theme }) }).catch(() => {});
};
system.addEventListener('change', paintTheme);
paintTheme();

// Giữ kết nối với chương trình Bi. Mất kết nối (máy ngủ, mạng tạm dừng) thì thử lại mãi, nối được là dùng tiếp.
function setOnline(on) {
  if (online === on) return;
  online = on;
  $('send').disabled = !on || busy;
  $('state').textContent = !on ? 'Mất kết nối, đang nối lại' : busy ? 'Đang làm việc' : 'Sẵn sàng';
}
async function keepAlive() {
  for (let miss = 0; ;) {
    try {
      const r = await fetch('/api/alive', { headers: auth });
      if (r.ok) {
        miss = 0;
        setOnline(true);
        const rd = r.body.getReader();
        while (!(await rd.read()).done);
      }
    } catch { /* thử lại bên dưới */ }
    miss += 1;
    if (miss > 3) setOnline(false);
    await new Promise((ok) => setTimeout(ok, miss > 10 ? 5000 : 1000));
  }
}

const first = await fetch('/api/history', { headers: auth }).catch(() => null);
if (first?.ok) {
  const h = await first.json();
  log.replaceChildren(...(h.messages.length ? [] : [hello()]));
  for (const m of h.messages) push(m);
  past(); bottom(); q.focus();
  keepAlive();
} else {
  log.append(row({ role: 'bi', text: 'Không mở được Bi từ đường dẫn này. Bạn bấm biểu tượng Bi trên dock nhé.', error: true }));
  $('send').disabled = true;
}
