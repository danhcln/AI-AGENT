// Ánh xạ 9 trạng thái của agent-status-event.schema.json sang màu và nhãn tiếng Việt.
export const STATUSES = {
  idle: { label: 'Rảnh', color: '#94a3b8' },
  working: { label: 'Đang làm', color: '#22c55e' },
  waiting_approval: { label: 'Chờ duyệt', color: '#f59e0b' },
  blocked: { label: 'Bị chặn', color: '#f97316' },
  qa_review: { label: 'Đang kiểm tra', color: '#8b5cf6' },
  rate_limited: { label: 'Hết hạn mức', color: '#06b6d4' },
  error: { label: 'Lỗi', color: '#ef4444' },
  done: { label: 'Hoàn thành', color: '#3b82f6' },
  offline: { label: 'Ngoại tuyến', color: '#475569' },
};

export const STATUS_KEYS = Object.keys(STATUSES);

export function statusInfo(status) {
  return STATUSES[status] ?? STATUSES.offline;
}

export const APPROVAL_STATUS_LABELS = {
  pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', consumed: 'Đã dùng', expired: 'Hết hạn',
};
export const TASK_STATUS_LABELS = {
  queued: 'Đang chờ', blocked: 'Bị chặn', running: 'Đang chạy', qa_review: 'Đang kiểm tra', needs_rework: 'Cần làm lại',
  waiting_approval: 'Chờ duyệt', rate_limited: 'Hết hạn mức', done: 'Xong', failed: 'Lỗi', cancelled: 'Đã hủy',
};
export const GOAL_STATUS_LABELS = {
  new: 'Mới', planning: 'Đang lập kế hoạch', running: 'Đang chạy', done: 'Xong', failed: 'Lỗi', cancelled: 'Đã hủy',
};
