# Tiến độ

Cập nhật: 2026-12-20. Trạng thái: **P2 xong trên cloud, đang chạy L1 trên Windows**, sau đó P3 (QA & Security).

## Đã xong
- 2026-12-19: nghiên cứu 4 repo (`01`), phân tích tương thích Windows (`02`, chỉ phân tích tĩnh).
- 2026-12-20: kiến trúc `03-kien-truc.md` được Chủ tịch duyệt (PR #1). Chọn không viết lại lịch sử git.
- 2026-12-20 P0: bỏ theo dõi `research/` (tải lại bằng `scripts/fetch-research.*`), khung repo (`package.json`, `app.mjs`, `scripts/run-tests.mjs`), hợp đồng `contracts/` (7 schema, mẫu, bộ kiểm tra, fingerprint, `interfaces.md`), `CLAUDE.md`, `THIRD_PARTY_NOTICES.md`.

- 2026-12-20 P1: Agent Designer (#3: 10 phòng ban, roster, agent, skill), Backend (#4: kho dữ liệu, HTTP/SSE, guard/check, demo), 3D Dev (#6: văn phòng, bảng duyệt, giao mục tiêu, three.js 0.187.0 cục bộ). Architect đã chạy thử `npm run demo` với backend thật: 10 bàn hiện đúng, SSE đổi trạng thái, giao mục tiêu từ giao diện tạo Goal, bấm Duyệt đổi Approval sang `approved`, không lỗi console.
- 2026-12-20 L0 (Windows, gói Pro): tìm thấy guard cho qua nhầm khi agent chạy trong `workspace/` (settings gốc không được nạp). Đã sửa: nạp settings tuyệt đối, lệnh guard chặn khi không chạy được (#12, #13, #14). `taskkill /T /F` chạy được; stream-json có `rate_limit_event`.
- 2026-12-20 P2: Integration (#8, #11, #12), Orchestrator (#16), Agent Designer bỏ `memory` ở ceo/qa (#10), sửa nhãn 3D (#15). `npm test` 81/81; `npm start` khởi động đủ backend và orchestrator.

## Kết luận cần giữ lại
- Hướng kiến trúc và lý do loại Paperclip, my-virtual-office: xem `01` và `03`.
- `claude -p` bằng thuê bao trừ vào hạn mức gói: https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- Hạn mức gói cho dùng cá nhân; phục vụ người khác phải dùng API key: https://code.claude.com/docs/en/legal-and-compliance
- Không dùng `claude --bare`: https://code.claude.com/docs/en/headless
- Không đặt `HEARTBEAT_SCHEDULER_ENABLED=false` nếu sau này thử Paperclip.

## Việc kế tiếp
1. L1 thử hooks và guard trên Windows.
2. P3: QA & Security; L2 kiểm thử E2E trên Windows.

## Ghi chú vận hành
- Gói Pro: giữ `maxParallel: 1`, phòng ban dùng haiku/sonnet.
