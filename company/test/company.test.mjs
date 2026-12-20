import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { check } from '../../contracts/index.mjs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const deptFiles = readdirSync(new URL('company/departments/', root)).filter((f) => f.endsWith('.json'));
const depts = deptFiles.map((f) => ({ f, d: JSON.parse(read(`company/departments/${f}`)) }));
const roster = JSON.parse(read('company/roster.json'));

function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  assert.ok(m, 'thiếu frontmatter');
  return Object.fromEntries(m[1].split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
}

test('có đúng 10 phòng ban, tên file khớp id, đúng schema', () => {
  assert.equal(depts.length, 10);
  for (const { f, d } of depts) {
    assert.equal(f, `${d.id}.json`);
    assert.deepEqual(check('department', d), [], f);
  }
});

test('roster đúng schema, mỗi phòng có mặt, không trùng bàn hay agent', () => {
  assert.deepEqual(check('roster', roster), []);
  const ids = new Set(depts.map(({ d }) => d.id));
  const seen = new Set(roster.agents.map((a) => a.department));
  for (const id of ids) assert.ok(seen.has(id), `roster thiếu phòng ${id}`);
  for (const a of roster.agents) assert.ok(ids.has(a.department), `phòng lạ ${a.department}`);
  for (const key of ['desk', 'agent_id', 'color']) {
    const vals = roster.agents.map((a) => a[key]);
    assert.equal(new Set(vals).size, vals.length, `trùng ${key}`);
  }
  for (const { d } of depts) assert.ok(roster.agents.some((a) => a.agent_id === d.agent && a.department === d.id));
});

test('mỗi agent có file .md với frontmatter đủ trường và dưới 4 KB', () => {
  for (const { d } of depts) {
    const p = `.claude/agents/${d.agent}.md`;
    assert.ok(existsSync(new URL(p, root)), `thiếu ${p}`);
    const text = read(p);
    assert.ok(Buffer.byteLength(text) < 4096, `${p} quá 4 KB`);
    const fm = frontmatter(text);
    const readOnly = d.agent === 'ceo' || d.agent === 'qa';
    for (const k of ['name', 'description', 'model', 'tools']) assert.ok(fm[k], `${p} thiếu ${k}`);
    // memory: project ngầm cấp Write/Edit, nên ceo và qa (chỉ đọc) không được khai báo.
    if (readOnly) assert.equal(fm.memory, undefined, `${p} không được có memory`);
    else assert.equal(fm.memory, 'project');
    assert.equal(fm.name, d.agent);
    assert.equal(fm.model, d.model);
    assert.deepEqual(fm.tools.split(',').map((s) => s.trim()), d.tools);
  }
});

test('ceo và qa có mặt; qa chỉ đọc', () => {
  const ceo = depts.find(({ d }) => d.agent === 'ceo');
  const qa = depts.find(({ d }) => d.agent === 'qa');
  assert.ok(ceo && qa);
  assert.equal(qa.d.read_only, true);
  for (const t of ['Write', 'Edit', 'Bash']) assert.ok(!qa.d.tools.includes(t));
  for (const t of ['Write', 'Edit', 'Bash']) assert.ok(!ceo.d.tools.includes(t));
  assert.match(read('.claude/agents/qa.md'), /fail/);
});

test('quyền tối thiểu: chỉ Kỹ thuật có Bash; không ai có WebFetch', () => {
  for (const { d } of depts) {
    assert.equal(d.tools.includes('Bash'), d.id === 'engineering', d.id);
    assert.ok(!d.tools.includes('WebFetch'), d.id);
    assert.ok(d.deny.includes('WebFetch'), d.id);
    if (d.id !== 'engineering') assert.ok(d.deny.includes('Bash'), d.id);
  }
});

test('CEO chỉ nhắc phòng ban có thật; skill được khai báo tồn tại', () => {
  const ids = depts.map(({ d }) => d.id).filter((id) => id !== 'qa'); // QA là khâu chấm, không nhận việc
  const m = /chỉ được là một trong: ([^.]+)\./.exec(read('.claude/agents/ceo.md'));
  assert.ok(m);
  assert.deepEqual(m[1].split(',').map((s) => s.trim()).sort(), [...ids].sort());
  assert.match(read('.claude/agents/ceo.md'), /Không\*\* giao việc cho `qa`/);
  for (const { d } of depts) for (const s of d.skills ?? []) {
    assert.ok(existsSync(new URL(`.claude/skills/${s}/SKILL.md`, root)), `thiếu skill ${s}`);
  }
});

test('finance: hồ sơ và tiêu chuẩn chất lượng cùng cho phép đơn giá giả định có nhãn', () => {
  const fin = depts.find(({ d }) => d.id === 'finance').d;
  const md = read('.claude/agents/finance.md');
  assert.match(md, /đơn giá giả định/i);
  assert.doesNotMatch(md, /không tự bịa\./);
  assert.ok(fin.quality_gate.some((g) => /đơn giá/i.test(g)));
  assert.ok(fin.quality_gate.some((g) => /giả định/.test(g)));
});

test('P4: mỗi phòng có đúng một lead enabled, không đặt model trong roster', () => {
  for (const { d } of depts) {
    const leads = roster.agents.filter((a) => a.department === d.id && a.role === 'lead');
    assert.equal(leads.length, 1, `phòng ${d.id} cần đúng một lead`);
    assert.equal(leads[0].enabled, true, `lead ${d.id} phải enabled`);
    assert.equal(leads[0].agent_id, d.agent);
  }
  for (const a of roster.agents) assert.equal(a.model, undefined, `${a.agent_id} không được có model`);
});

test('P4: hồ sơ agent có mục "Ghi nhớ của bạn" và dưới 4 KB', () => {
  for (const { d } of depts) {
    const text = read(`.claude/agents/${d.agent}.md`);
    assert.match(text, /Ghi nhớ của bạn/, `${d.agent} thiếu mục ghi nhớ`);
    assert.ok(Buffer.byteLength(text) < 4096);
  }
});
