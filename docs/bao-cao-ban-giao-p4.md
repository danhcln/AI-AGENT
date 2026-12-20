# Báo cáo bàn giao P4: văn phòng 3D v2 và công cụ quản lý

Ngày 20/12/2026. Hướng dẫn sử dụng: `docs/huong-dan-su-dung.md`. Kế hoạch và tiêu chí: `docs/04-ke-hoach-p4.md`.

## Kết luận

**P4 đạt nghiệm thu trên Windows 11** (L6 lần 2, máy thật của Chủ tịch, gói Pro, Haiku, không API key). Đã gộp toàn bộ PR #41 đến #57. Backend và cơ chế điều phối đã chạy ổn từ MVP vẫn giữ nguyên, và mọi kiểm thử cũ vẫn đạt.

## Đã giao

| Hạng mục | Kết quả đã kiểm chứng |
|---|---|
| Văn phòng 3D | Máy dựng Hermes Virtual Office (MIT) chuyển sang JS thuần, không React, không bước build. Có 10 phòng ban gắn nhãn tiếng Việt, phòng Chủ tịch, phòng CEO, phòng họp, sảnh, pantry và khu nghỉ. Nhân vật ngồi bàn, đi nghỉ và vào họp theo trạng thái thật |
| Giao việc trực tiếp | Giao cho Marketing: việc chạy, QA chấm đạt, Kanban chuyển sang Xong, KPI tăng (L6) |
| Kanban | Hủy, thử lại, đổi ưu tiên; thao tác sai quy tắc bị chặn. Khi hủy việc đang chạy, tiến trình `claude` tắt trong 4 giây và agent về trạng thái Rảnh (L6b) |
| Nhật ký realtime | Dòng chạy của agent qua SSE. Không có token trong `logs.jsonl` (L6) |
| Nhân sự | Thêm, sửa, cho nghỉ và đi làm lại; tên thiết bị Windows (`con`, `nul`...) bị từ chối (L6) |
| KPI | Theo phòng và theo agent, 7 hoặc 30 ngày |
| Bộ nhớ agent | Việc xong tự thêm một dòng; lượt sau prompt có khối "Ghi nhớ của bạn" (L6) |
| Hạn mức Claude | Lượt/trần, token hôm nay, trạng thái rate limit, giờ mở lại (L6b) |
| Phê duyệt | Mục tiêu có push chỉ hỏi duyệt **đúng một lần**, push chạy xong sau khi duyệt (L6b) |
| Bảo mật | QA rà mã mới, tìm ra F-15 đến F-22 và cả 8 đã sửa. Route không token trả 401, token agent bị 403; không có yêu cầu mạng nào ra ngoài 127.0.0.1 (L6) |
| Hiệu năng | 12 agent, 1920x1080, RTX 3050 Laptop: **144 khung/giây** (L6 lần 1 chỉ 16,6); RAM tab tối đa 445 MB; lệnh vẽ giảm từ 4626 xuống 270 đến 679. Dừng vẽ khi tab ẩn |
| Kiểm thử | `npm test` trên Windows: 244 bài, 243 đạt, 0 lỗi, 1 bỏ qua (bài guard "fail closed" chỉ chạy được trên cloud) |

## Tái sử dụng và giấy phép

- Hermes Virtual Office (MIT, commit `1d23350d`): toàn bộ máy dựng 3D, gồm tòa nhà, nội thất, nhân vật, animation và tìm đường. Đã sửa `layout.js`, `build.js`, `scene.js`, `avatar.js`, `materials.js`.
- Agent Office (MIT, commit `228080bc`): chỉ tham khảo luồng giao diện (giao việc, xem lượt chạy, quản lý đội), viết lại bằng JS thuần, vì mã gốc cần React và bước build.
- three.js 0.187.0 (MIT): thêm 3 addon. Mọi nguồn đều ghi trong `THIRD_PARTY_NOTICES.md`.

## Chi phí

Mọi kiểm thử trên cloud dùng `claude` giả lập. Trên Windows dùng 19 lượt `claude` thật (Haiku), trừ vào thuê bao Pro. Không dùng API key, không mua thêm credit.

## Còn lại (không chặn)

- Chưa thử chạy dài (nhiều giờ) và chưa thử các phòng chạy Sonnet trên máy thật.
- Ba lỗi nhỏ L6b tìm ra (nhân viên mới hiện "Ngoại tuyến", bảng theo agent hiện mã thay vì tên, cảnh họp quá ngắn) đã sửa ở #57 (`npm test` 247 đạt trên cloud), chưa xem lại trên Windows.

Báo cáo chi tiết: `/mnt/project-files/bao-cao-L6.md`, `/mnt/project-files/bao-cao-L6b.md`.
