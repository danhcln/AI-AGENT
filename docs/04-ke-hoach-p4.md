# 04. Kế hoạch P4: văn phòng 3D v2 và công cụ quản lý

Ngày: 2026-12-20. Chủ sở hữu: Architect. Hợp đồng: `contracts/interfaces.md` mục 6. Quy tắc chung vẫn là `docs/BUILDERS.md` và bảng sở hữu ở `03` §4.1.

## 1. Kết quả kiểm tra nguồn

| Nguồn | Commit | Giấy phép | Lấy gì | Không lấy |
|---|---|---|---|---|
| Hermes Virtual Office | `1d23350d` | MIT | Toàn bộ máy dựng `src/lib/office/*.ts` (three.js thuần, không React): tòa nhà, nội thất, vật liệu, ánh sáng, nhân vật, 60+ hoạt động animation, tìm đường, ghế ngồi, phòng họp, bảng Kanban 3D. Chuyển máy móc sang JS bằng `scripts/port-engine.mjs` | `db.ts` (node:sqlite), phần máy chủ Next.js, giao diện React, mọi thứ gọi `hermes` CLI |
| Agent Office | `228080bc` | MIT | Ý tưởng và văn bản giao diện: luồng giao việc (`NewTask`), xem lượt chạy (`ExecutionInspector`), quản lý đội (`Team`), thanh bên, CSS. Viết lại bằng JS thuần | Mã React Three Fiber (cần React và bước build), máy chủ Express, gói npm |

Đã thử: chuyển 14 file Hermes, chép 3 addon three.js 0.187.0 (`OrbitControls`, `CSS2DRenderer`, `RoundedBoxGeometry`), dựng cảnh trong Chromium không lỗi, không sửa tay dòng nào (ảnh: `/mnt/project-files/office/hermes-port-probe.png`).

Lý do lấy Hermes làm máy dựng thay vì Agent Office: Agent Office vẽ bằng React Three Fiber, muốn dùng phải thêm React và bước build, trái quy tắc "không npm, không build". Phần giá trị của Agent Office (giao việc, theo dõi lượt chạy, quản lý đội) là giao diện, nên viết lại theo đúng luồng của nó.

## 2. Phase P4

Tối đa 3 cloud thread cùng lúc. Sonnet mặc định; Opus chỉ cho 3D bố cục và QA bảo mật.

| Đợt | Thread | Model | Sở hữu | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| **W1** | Backend P4 | Sonnet | `backend/` | hợp đồng §6 (đã gộp) | Route và store §6.2 đến 6.4, kiểm thử đạt, `npm test` xanh |
| | Orchestrator P4 | Sonnet | `orchestrator/` | §6; gộp **sau** Backend P4 | §6.5, kiểm thử bằng `claude` giả lập, `npm test` xanh |
| | 3D thế giới | Opus | `office/` | §6.6 | Engine chuyển vào `office/js/engine/`, bố cục 10 phòng + Chủ tịch + CEO + phòng họp + sảnh, pantry, nghỉ; nhân vật đi theo trạng thái thật qua SSE như bản cũ; chế độ `--demo` chạy; ảnh chụp 3 cỡ màn hình |
| **W2** | 3D bảng điều khiển | Sonnet | `office/` | W1 đã gộp cả ba | 8 bảng ở §6.6 gọi API thật, kiểm thử `office/test/` |
| | Agent Designer P4 | Sonnet | `company/`, `.claude/` | Backend P4 | `roster.json` có `role: lead`; hồ sơ agent biết dùng "Ghi nhớ của bạn"; kiểm thử đạt |
| | QA & Bảo mật P4 | Opus | `tests/`, `docs/security-review.md` | Backend + Orchestrator P4 | Rà route mới (phân quyền token, path traversal, kích thước body, che token trong log), đo hiệu năng 3D, sửa qua PR riêng từng phần |
| **L6** | Local Windows 11 | Sonnet | không sửa mã, chỉ báo cáo | W2 xong | Kịch bản nghiệm thu §3 trên máy thật với `claude` thật (Haiku) |
| **W3** | Architect | Opus | `docs/`, `README.md` | L6 | Hướng dẫn sử dụng, báo cáo bàn giao |

Thứ tự gộp trong W1: Backend → Orchestrator (rebase lên main) → 3D. Mỗi PR chỉ chạm thư mục của mình. Architect gộp khi `npm test` xanh.

## 3. Tiêu chí nghiệm thu P4

1. `npm test` xanh trên cloud và Windows; mọi kiểm thử cũ vẫn đạt (không phá backend, guard, phê duyệt).
2. Văn phòng hiện 10 phòng ban có nhãn tiếng Việt, phòng Chủ tịch, phòng CEO, phòng họp, sảnh, pantry, khu nghỉ. Mỗi agent ngồi bàn phòng mình khi `working`, đi nghỉ khi `idle`, CEO và trưởng phòng vào phòng họp khi goal `planning`.
3. Giao việc trực tiếp cho một phòng → việc chạy, có nhật ký realtime, QA chấm, Kanban chuyển cột, KPI cập nhật.
4. Kanban: hủy, thử lại, đổi ưu tiên hoạt động và bị chặn đúng quy tắc.
5. Nhân sự: thêm nhân viên vào một phòng, đổi model, cho nghỉ; bàn mới hiện trong 3D.
6. Bộ nhớ agent: xem, sửa; việc xong tự thêm một dòng; lượt sau có trong prompt.
7. Hạn mức: hiện lượt/ngày, token hôm nay, trạng thái rate limit và giờ mở lại.
8. Bảo mật: route mới 403 với agentToken, 401 không token; log không lộ token; không tải gì từ mạng ngoài.
9. Hiệu năng: Windows 11 trình duyệt Edge/Chrome ≥ 30 khung hình/giây ở 1080p với 12 agent; dừng vẽ khi tab ẩn; RAM tab < 500 MB.

## 4. Chi phí
Mọi kiểm thử cloud dùng `claude` giả lập. Chỉ L6 dùng `claude` thật, model Haiku, tối đa 10 lượt chạy. Không mua thêm credit, không API key.
