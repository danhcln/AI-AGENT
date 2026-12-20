---
name: handoff
description: Mẫu bàn giao việc giữa các phòng ban. Dùng khi kết thúc một việc hoặc giao việc cho phòng khác.
---

# Bàn giao việc

Rút gọn và dịch từ `handoff-templates.md` của agency-agents (MIT). Bàn giao thiếu ngữ cảnh là lỗi phối hợp phổ biến nhất, nên luôn điền đủ các mục dưới đây.

## Mẫu bàn giao chuẩn

```markdown
# Bàn giao

- Từ: <agent> (<phòng>)
- Đến: <agent> (<phòng>)
- Việc: <mã việc và tiêu đề>

## Bối cảnh
- Đã xong: <cụ thể, không nói chung chung>
- File liên quan: <đường dẫn> — <chứa gì>
- Phụ thuộc và ràng buộc: <nếu có>

## Yêu cầu
- Cần làm: <sản phẩm đo được>
- Tiêu chí chấp nhận:
  - [ ] <tiêu chí 1>
  - [ ] <tiêu chí 2>

## Bằng chứng hoàn thành
<người nhận sẽ kiểm bằng cách nào: file, mục, con số>

## Chưa rõ
<giả định, câu hỏi còn mở, rủi ro>
```

## Quy tắc
1. Đường dẫn file tính từ thư mục làm việc của mục tiêu.
2. Tiêu chí chấp nhận phải kiểm chứng được, không viết "tốt", "đầy đủ".
3. Điều chưa biết ghi vào "Chưa rõ", không đoán thành sự thật.
4. Bị trả lại thì ghi rõ lần thứ mấy, sửa gì; sau lần hai không đạt thì báo thất bại.
