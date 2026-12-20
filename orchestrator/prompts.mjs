// Lời nhắc gửi agent. Tiếng Việt, gọn. Chủ sở hữu: Orchestrator.
// Đường dẫn trong prompt là tuyệt đối (interfaces.md mục 2), vì agent có thể không chắc cwd của mình.
import { join } from 'node:path';

const abs = (cwd, rel) => join(cwd, ...String(rel).split('/'));

export const CANNOT_FINISH = 'KHONG_THE_HOAN_THANH';
const cut = (s, n) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n)}…(đã cắt)` : t;
};

export function ceoPrompt(goal, departments) {
  const list = departments.map((d) => `- ${d.id}: ${d.name}. ${d.role}`).join('\n');
  return [
    `Mục tiêu của Chủ tịch (${goal.id}):`,
    cut(goal.text, 4000),
    '',
    'Các phòng ban hiện có (chỉ được giao cho các id này):',
    list,
    '',
    'Hãy trả về CHỈ một đối tượng JSON đúng plan.schema.json:',
    '{"goal_summary": "...", "tasks": [{"key": "...", "title": "...", "department": "<id>", "brief": "...", "done_when": "...", "depends_on": ["<key>"]}]}',
    'Tối đa 8 việc, key chữ thường/số/gạch ngang, depends_on không tạo vòng. Không kèm lời dẫn.',
  ].join('\n');
}

export function ceoFixPrompt(errors) {
  return [
    'Kế hoạch vừa rồi không hợp lệ:',
    ...errors.slice(0, 20).map((e) => `- ${cut(e, 300)}`),
    'Hãy sửa và trả về lại CHỈ đối tượng JSON kế hoạch đầy đủ.',
  ].join('\n');
}

// deps: [{ task, excerpt }]
export function workerPrompt({ task, dept, deps, memory, cwd }) {
  const parts = [
    `Việc ${task.id}: ${task.title}`,
    `Phòng: ${dept.name} (${dept.id})`,
    '',
    'Mô tả:',
    cut(task.brief || task.title, 4000),
    '',
    `Điều kiện hoàn thành (QA sẽ kiểm theo đúng điều này): ${task.done_when}`,
    `Tiêu chuẩn chất lượng của phòng: ${dept.quality_gate.join('; ')}`,
    `Thư mục làm việc (chỉ được ghi trong đây): ${cwd}`,
    'Ghi mọi sản phẩm vào thư mục làm việc này.',
  ];
  if (deps.length) {
    parts.push('', 'Sản phẩm của các việc làm trước:');
    for (const { task: d, excerpt } of deps) {
      parts.push(`- ${d.id} ${d.title} (${d.department}): file ${d.deliverables.length ? d.deliverables.map((f) => abs(cwd, f)).join(', ') : '(không có)'}`);
      if (excerpt) parts.push(`  Tóm tắt: ${cut(excerpt, 1500).replace(/\n/g, ' ')}`);
    }
  }
  if (task.qa?.verdict === 'fail' && task.qa.notes) {
    parts.push('', 'QA lần trước KHÔNG ĐẠT. Sửa theo nhận xét sau:', cut(task.qa.notes, 3000));
  }
  if (memory && memory.trim()) {
    parts.push('', 'Ghi chú tích lũy của bạn từ các việc trước:', cut(memory, 8192));
  }
  parts.push('', 'Khi xong, trả lời ngắn: đã làm gì, file nào (đường dẫn tuyệt đối).');
  return parts.join('\n');
}

export function resumePrompt(approval) {
  const what = approval.action?.summary ?? approval.action?.tool_name ?? '';
  if (approval.status === 'rejected') {
    return [
      `Chủ tịch đã TỪ CHỐI hành động (${approval.id}): ${cut(what, 300)}`,
      'Hành động đó bị từ chối, hãy hoàn thành việc mà không làm hành động đó.',
      `Nếu không thể hoàn thành khi thiếu hành động đó, trả lời bắt đầu bằng ${CANNOT_FINISH} kèm lý do.`,
    ].join('\n');
  }
  return [
    `Chủ tịch đã DUYỆT hành động (${approval.id}): ${cut(what, 300)}`,
    'Hành động đã được duyệt, hãy thực hiện lại đúng hành động đó (đúng lệnh, đúng tham số) rồi hoàn thành việc.',
  ].join('\n');
}

export function qaPrompt({ task, dept, files, cwd }) {
  return [
    `Kiểm tra độc lập việc ${task.id}: ${task.title} (phòng ${dept.name}).`,
    '',
    `Điều kiện hoàn thành: ${task.done_when}`,
    `Tiêu chuẩn chất lượng của phòng: ${dept.quality_gate.join('; ')}`,
    `Mô tả việc: ${cut(task.brief || task.title, 2000)}`,
    '',
    `Thư mục làm việc: ${cwd}`,
    'File trong thư mục làm việc:',
    files.length ? files.slice(0, 200).map((f) => `- ${abs(cwd, f)}`).join('\n') : '(không có file nào)',
    '',
    'Đọc file để tìm bằng chứng. Thiếu bằng chứng thì không đạt. Không sửa file nào.',
    'Trả về CHỈ JSON: {"verdict": "pass" hoặc "fail", "notes": "nhận xét ngắn, nêu chỗ cần sửa nếu fail"}',
  ].join('\n');
}
