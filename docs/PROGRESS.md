# Tiến độ

Cập nhật: 2026-12-19. Trạng thái: **DỪNG, chờ Chủ tịch duyệt chạy thử** (mục 5 của `02-tuong-thich-windows.md`).

## Đã xong
- Nghiên cứu thêm ai-ceo-framework (commit `f8c32d3`) theo yêu cầu của Chủ tịch ngày 2026-12-19.
- Clone 4 repo vào `research\`, không chỉnh sửa, chưa cài hay chạy gì.
- Phân tích tĩnh 3 repo, kiểm chứng lại báo cáo của 3 subagent.
- `01-nghien-cuu-repo.md`.
- `02-tuong-thich-windows.md`, bản phân tích tĩnh.

## Kết luận cần giữ lại
- Hướng kiến trúc: Claude Code làm nền, ai-ceo-framework làm khung khởi đầu (văn phòng 3D, định nghĩa phòng ban, QA độc lập). Tự viết bộ điều phối nhỏ bằng Node.js thay cho script Bash. Mượn thiết kế phê duyệt của Paperclip, lấy chuyên môn sâu từ agency-agents làm skill.
- 10 điểm yếu của ai-ceo-framework phải sửa: xem `01`, mục 4. Quan trọng nhất: phê duyệt chỉ là lời dặn, chưa có cơ chế chặn.
- Paperclip: không làm nền vì lỗi kẹt hàng đợi trên Windows (issue #24458). Không đặt `HEARTBEAT_SCHEDULER_ENABLED=false`.
- My Virtual Office: bản miễn phí tối đa 3 agent, AGPL, đường kết nối mới cần API key.
- `claude -p` và Agent SDK đăng nhập bằng gói thuê bao vẫn trừ vào hạn mức gói: https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- Hạn mức gói giả định "ordinary, individual usage". Sản phẩm phục vụ người dùng khác phải dùng API key: https://code.claude.com/docs/en/legal-and-compliance
- `claude --bare` không dùng đăng nhập thuê bao, nên không được dùng: https://code.claude.com/docs/en/headless

## Việc kế tiếp
1. Chạy các bài thử được duyệt, cập nhật nhãn bằng chứng trong `02`.
2. Viết `03-kien-truc.md`, `04-nhan-su.md`, `05-roadmap.md`, `00-tom-tat-chu-tich.md`.
3. Rà soát tiêu chí nghiệm thu, xác nhận `research\` không bị chỉnh sửa.

## Câu hỏi mở
- Chủ tịch duyệt bài thử nào: T1, T2, T3?
- Chủ tịch đang dùng gói nào (Pro, Max, Ultra)? Cần để đặt trần số agent chạy song song.
