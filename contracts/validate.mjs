// Bộ kiểm tra JSON Schema rút gọn, không cần thư viện. Chủ sở hữu: Architect.
// Hỗ trợ: type (kể cả mảng kiểu), enum, const, required, properties, additionalProperties:false,
// items, minItems, maxItems, minLength, maxLength, pattern, minimum, maximum, format: date-time.
// Trả về mảng lỗi; mảng rỗng nghĩa là hợp lệ.

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}

function typeMatches(v, t) {
  const actual = typeOf(v);
  if (t === 'number') return actual === 'number' || actual === 'integer';
  return actual === t;
}

export function validate(schema, value, path = '$') {
  const errors = [];
  const err = (msg) => errors.push(`${path}: ${msg}`);

  if ('const' in schema && value !== schema.const) err(`phải bằng ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) err(`phải là một trong ${JSON.stringify(schema.enum)}`);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeMatches(value, t))) {
      err(`sai kiểu: cần ${types.join('|')}, nhận ${typeOf(value)}`);
      return errors;
    }
  }

  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) err(`ngắn hơn ${schema.minLength} ký tự`);
    if (schema.maxLength != null && value.length > schema.maxLength) err(`dài hơn ${schema.maxLength} ký tự`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) err(`không khớp ${schema.pattern}`);
    if (schema.format === 'date-time' && (!DATE_TIME.test(value) || Number.isNaN(Date.parse(value)))) err('không phải date-time ISO 8601');
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) err(`nhỏ hơn ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) err(`lớn hơn ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) err(`ít hơn ${schema.minItems} phần tử`);
    if (schema.maxItems != null && value.length > schema.maxItems) err(`nhiều hơn ${schema.maxItems} phần tử`);
    if (schema.items) value.forEach((item, i) => errors.push(...validate(schema.items, item, `${path}[${i}]`)));
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required ?? []) if (!(key in value)) err(`thiếu trường bắt buộc "${key}"`);
    const props = schema.properties ?? {};
    for (const [key, v] of Object.entries(value)) {
      if (props[key]) errors.push(...validate(props[key], v, `${path}.${key}`));
      else if (schema.additionalProperties === false) err(`trường không được phép "${key}"`);
    }
  }
  return errors;
}
