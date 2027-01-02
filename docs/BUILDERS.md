# Hướng dẫn cho các thread xây dựng (Claude Code) trong repo này

Dự án: công ty AI Solutions gồm các nhân sự AI chạy bằng Claude Code, có văn phòng 3D. Chủ tịch (chủ dự án) duyệt mọi hành động rủi ro. Máy chạy thật: Windows 11, `E:\AI_AGENT`, Node 24.

## Đọc gì trước
1. `docs/03-kien-truc.md`: kiến trúc đã duyệt, phase, sở hữu file, MVP.
   Việc thuộc P4 (văn phòng 3D v2, giao việc, Kanban, nhật ký, nhân sự, KPI, bộ nhớ, hạn mức): đọc thêm `docs/04-ke-hoach-p4.md` và `contracts/interfaces.md` mục 6.
2. `contracts/interfaces.md` và `contracts/*.schema.json`: hợp đồng giữa các module.
3. Không đọc lại hay nghiên cứu lại `docs/01`, `docs/02` trừ khi việc của bạn cần đúng một mục trong đó.

## Sở hữu file (bắt buộc)
| Đường dẫn | Vai |
|---|---|
| `docs/` (trừ `docs/security-review.md` của QA), `contracts/`, `scripts/`, `CLAUDE.md`, `README.md`, `package.json`, `app.mjs`, `.gitignore`, `THIRD_PARTY_NOTICES.md` | Architect |
| `company/`, `.claude/agents/`, `.claude/skills/` | Agent Designer |
| `orchestrator/` | Orchestrator |
| `backend/` | Backend |
| `office/` | 3D Dev |
| `integration/`, `.claude/settings.json` | Integration |
| `bi/` | Trợ lý Bi (cửa sổ riêng, đọc Zalo) |
| `tests/` | QA & Security (phase P3 được sửa toàn repo, lần lượt từng PR) |

- Chỉ sửa đường dẫn của vai mình. Cần đổi chỗ khác: báo lại trong thread, không tự sửa.
- Cần dùng mã từ repo nguồn: chép vào thư mục của mình và báo Architect thêm vào `THIRD_PARTY_NOTICES.md`.
- `research/` bị bỏ qua khỏi git. Cần xem mã nguồn gốc: `sh scripts/fetch-research.sh <tên>` (cloud) hoặc `scripts\fetch-research.ps1` (Windows).

## Quy tắc kỹ thuật
- Không phụ thuộc npm. Chỉ thư viện chuẩn Node. Không TypeScript, không bước build.
- Chạy được trên Windows: dùng `node:path`, không gọi Bash hay lệnh POSIX trong mã chạy thật.
- Máy chủ chỉ nghe `127.0.0.1`, API cần token.
- Kiểm thử: `node:test`, file `*.test.mjs` trong thư mục của mình. Chạy `npm run test:<vai>`; trước khi mở PR chạy `npm test`.
- Kiểm thử trên cloud không gọi `claude` thật; dùng `claude` giả lập.

## Ràng buộc chi phí
- 100% Claude Code bằng thuê bao. Không API key, không `--bare`, không `--dangerously-skip-permissions`, không Codex, không AI cục bộ, không dịch vụ trả phí.
- Tiết kiệm hạn mức: không dùng subagent, không đọc lại tài liệu dài khi không cần, chỉ chạy lại bài kiểm thử bị lỗi, mỗi vai một PR gọn.

## Ngôn ngữ
Tài liệu và giao diện: tiếng Việt. Tên biến, hàm, trường JSON: tiếng Anh.
