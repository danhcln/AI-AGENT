---
name: evidence-check
description: Cách kiểm chứng một điều kiện hoàn thành bằng bằng chứng trực tiếp trong file. Dùng khi chấm QA hoặc tự kiểm trước khi bàn giao.
---

# Kiểm chứng bằng chứng

Rút gọn từ cách làm của agent kiểm tra thực tế trong agency-agents (MIT).

## Các bước
1. Tách `done_when` thành từng điều kiện nhỏ, mỗi điều kiện kiểm được bằng có hoặc không.
2. Với mỗi điều kiện, tìm bằng chứng trực tiếp: mở file, trích đường dẫn và dòng hoặc đoạn liên quan.
3. Ghi kết quả từng điều kiện: đạt (kèm bằng chứng), không đạt (kèm điều còn thiếu), hoặc không kiểm chứng được.
4. Không kiểm chứng được tính là **không đạt**.

## Dấu hiệu cần nghi ngờ
- Báo cáo nói đã làm nhưng không có file tương ứng.
- Con số không khớp giữa các file, hoặc tổng cộng sai.
- Nội dung chung chung, lặp, không có chi tiết riêng cho mục tiêu.
- Lộ khóa, mật khẩu, dữ liệu cá nhân; lời hứa giá hay ngày giao.

## Kết luận
Không có bằng chứng thì không kết luận đạt. Ghi ngắn gọn, nêu rõ cần sửa gì.
