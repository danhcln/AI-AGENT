# Công ty AI Solutions

Một "công ty" gồm các nhân sự AI chạy bằng Claude Code (thuê bao, không API key), có văn phòng 3D hiển thị trạng thái thật và cơ chế Chủ tịch duyệt hành động rủi ro.

Trạng thái: **P4** (văn phòng 3D v2, giao việc trực tiếp, Kanban, nhật ký realtime, nhân sự, KPI, bộ nhớ agent, hạn mức Claude). Hướng dẫn: `docs/huong-dan-su-dung.md`. Tiến độ: `docs/PROGRESS.md`.

## Chạy
```powershell
cd E:\AI_AGENT
powershell -ExecutionPolicy Bypass -File integration\windows\start.ps1   # cách khuyến nghị
npm start          # mở http://127.0.0.1:4317/?token=...
npm run demo       # văn phòng với dữ liệu giả, không gọi Claude
npm test
```
Yêu cầu: Node 22 trở lên (khuyến nghị 24), Claude Code đã đăng nhập bằng thuê bao.

## Tài liệu
- `docs/huong-dan-su-dung.md`: hướng dẫn sử dụng cho Chủ tịch
- `docs/bao-cao-ban-giao-p4.md`: báo cáo bàn giao P4 (kết quả đã kiểm chứng)
- `docs/04-ke-hoach-p4.md`: kế hoạch và tiêu chí nghiệm thu P4
- `docs/03-kien-truc.md`: kiến trúc đã duyệt
- `contracts/interfaces.md`: giao diện giữa các module
- `docs/nguon-tham-khao.md`: các repo nguồn mở tham khảo
- `docs/BUILDERS.md`: quy tắc cho các thread xây dựng (`CLAUDE.md` gốc chỉ trỏ tới đây, để agent của công ty không tốn hạn mức đọc nó)
