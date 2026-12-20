# Tiến độ

Cập nhật: 2026-12-20. Trạng thái: **P0 xong, chờ bắt đầu P1** (Backend, Agent Designer, 3D Dev song song).

## Đã xong
- 2026-12-19: nghiên cứu 4 repo (`01`), phân tích tương thích Windows (`02`, chỉ phân tích tĩnh).
- 2026-12-20: kiến trúc `03-kien-truc.md` được Chủ tịch duyệt (PR #1). Chọn không viết lại lịch sử git.
- 2026-12-20 P0: bỏ theo dõi `research/` (tải lại bằng `scripts/fetch-research.*`), khung repo (`package.json`, `app.mjs`, `scripts/run-tests.mjs`), hợp đồng `contracts/` (7 schema, mẫu, bộ kiểm tra, fingerprint, `interfaces.md`), `CLAUDE.md`, `THIRD_PARTY_NOTICES.md`.

## Kết luận cần giữ lại
- Hướng kiến trúc và lý do loại Paperclip, my-virtual-office: xem `01` và `03`.
- `claude -p` bằng thuê bao trừ vào hạn mức gói: https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- Hạn mức gói cho dùng cá nhân; phục vụ người khác phải dùng API key: https://code.claude.com/docs/en/legal-and-compliance
- Không dùng `claude --bare`: https://code.claude.com/docs/en/headless
- Không đặt `HEARTBEAT_SCHEDULER_ENABLED=false` nếu sau này thử Paperclip.

## Việc kế tiếp
1. P1 (cloud, song song): Backend, Agent Designer, 3D Dev.
2. L0 (local, Windows): chạy thử T1 của `02` §5, xác minh các mục **[xác minh ở L0]** trong `03`.
3. P2: Orchestrator, Integration; L1 thử hooks và guard trên Windows.
4. P3: QA & Security; L2 kiểm thử E2E trên Windows.

## Câu hỏi mở
- Chủ tịch dùng gói nào (Pro, Max)? Ảnh hưởng `MAX_PARALLEL` và model mặc định.
