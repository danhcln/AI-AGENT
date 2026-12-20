// Cửa vào chung cho hợp đồng: nạp schema và kiểm tra dữ liệu. Chủ sở hữu: Architect.
//   import { check, assertValid, SCHEMAS } from '../contracts/index.mjs';
//   check('task', obj)        -> mảng lỗi (rỗng là hợp lệ)
//   assertValid('task', obj)  -> ném Error nếu sai
import { readFileSync } from 'node:fs';
import { validate } from './validate.mjs';

const NAMES = ['task', 'goal', 'approval', 'agent-status-event', 'plan', 'department', 'roster', 'log-entry', 'usage'];

export const SCHEMAS = Object.freeze(Object.fromEntries(
  NAMES.map((n) => [n, JSON.parse(readFileSync(new URL(`./${n}.schema.json`, import.meta.url), 'utf8'))]),
));

export function check(name, value) {
  const schema = SCHEMAS[name];
  if (!schema) throw new Error(`Không có schema "${name}"`);
  return validate(schema, value);
}

export function assertValid(name, value) {
  const errors = check(name, value);
  if (errors.length) throw new Error(`Dữ liệu ${name} không hợp lệ:\n- ${errors.join('\n- ')}`);
  return value;
}

export const TASK_STATUSES = SCHEMAS.task.properties.status.enum;
export const AGENT_STATUSES = SCHEMAS['agent-status-event'].properties.status.enum;
export const APPROVAL_STATUSES = SCHEMAS.approval.properties.status.enum;

export { validate } from './validate.mjs';
export { fingerprint, normalizeAction } from './fingerprint.mjs';
