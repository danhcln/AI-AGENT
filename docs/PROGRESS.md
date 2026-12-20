# Tiến độ

Cập nhật: 2026-12-20. Trạng thái: **MVP đã xong phần mã, 146/146 bài kiểm thử đạt. Đang chờ L2**, tức là chạy trọn luồng MVP trên Windows bằng `claude` thật.

## Hệ thống hiện có
- `npm start` (hoặc `integration\windows\start.ps1`) chạy một tiến trình Node: backend, orchestrator, văn phòng 3D tại `http://127.0.0.1:4317`.
- 10 phòng ban (`company/`, `.claude/agents/`). CEO lập tối đa 5 việc có phụ thuộc. Mỗi việc chạy `claude -p` bằng thuê bao, rồi QA độc lập chấm, làm lại tối đa một lần.
- Phê duyệt là cơ chế chặn thật: guard `PreToolUse` dùng danh sách lệnh được phép. Hành động rủi ro tạo yêu cầu duyệt, Chủ tịch bấm Duyệt thì hành động chạy đúng một lần. Guard không chạy được thì chặn, và lượt chạy không có dấu vết guard thì thất bại.
- Hai token: token Chủ tịch (`data/token`) và token agent (chỉ trong bộ nhớ, chỉ gọi được `/hook` và `/api/guard/check`).
- Tiết kiệm hạn mức cho gói Pro: `maxParallel` 1, QA dùng haiku (sonnet cho kỹ thuật và giải pháp), tối đa 40 lượt chạy mỗi ngày, chặn agent con. Chạm giới hạn thì tạm dừng, không tính là thất bại.

## Đã xong
| Phase | PR | Nội dung |
|---|---|---|
| Kiến trúc | #1 | `03-kien-truc.md` được duyệt; không viết lại lịch sử git |
| P0 | #2 | Khung repo, `contracts/`, bỏ theo dõi `research/` |
| P1 | #3, #4, #6 (#5, #7) | Agent Designer, Backend, văn phòng 3D |
| P2 | #8 đến #17 | Integration, Orchestrator, các bản sửa sau L0 |
| P3 | #18 đến #26 | Rà soát bảo mật F-01 đến F-14, các bản sửa sau L1, tách token, guard danh sách cho phép, tiết kiệm hạn mức |
| P4 | #41 đến #51 | Văn phòng 3D v2 (máy dựng Hermes Virtual Office), giao việc trực tiếp, Kanban, nhật ký realtime, nhân sự, KPI, bộ nhớ agent, hạn mức Claude; rà soát bảo mật F-15 đến F-22 đã sửa hết |

Kiểm thử thật trên Windows: L0 tìm ra lỗi guard cho qua nhầm (đã sửa). L1 đạt phần lớn mục (`/mnt/project-files/bao-cao-L1.md`). Lỗi chính L1 tìm ra là agent tự ghi "chờ duyệt" thay vì thử hành động; đã sửa ở #21 và #25.

## Việc kế tiếp
1. **L6 (Windows):** nghiệm thu P4 theo `docs/04-ke-hoach-p4.md` §3, gồm đo hiệu năng 3D trên GPU thật. Brief: `/mnt/project-files/briefs/l6-brief.md`.
2. Sửa lỗi L6 tìm ra (nếu có), rồi bàn giao.

## Kết luận cần giữ lại
- `claude -p` bằng thuê bao trừ vào hạn mức gói: https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- Hạn mức gói dành cho dùng cá nhân; phục vụ người khác phải dùng API key: https://code.claude.com/docs/en/legal-and-compliance
- Không dùng `claude --bare`, `--dangerously-skip-permissions`. Nên tắt usage credits trong tài khoản.
- Khi `cwd` là `workspace/<goal>/`: settings gốc không tự nạp, `$CLAUDE_PROJECT_DIR` trỏ vào workspace, `permissions.deny` tương đối không có hiệu lực qua `--settings` (dùng đường dẫn tuyệt đối `//e/...`), và agent tự nạp `CLAUDE.md` của thư mục cha (vì vậy quy tắc xây dựng nằm ở `docs/BUILDERS.md`).
- stream-json có `rate_limit_event` (`resetsAt` là giây Unix). Trên Windows, `taskkill /T /F` dừng được cả cây tiến trình.
