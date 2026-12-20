# Công ty AI Solutions

Một "công ty" gồm các nhân sự AI chạy bằng Claude Code (thuê bao, không API key), có văn phòng 3D hiển thị trạng thái thật và cơ chế Chủ tịch duyệt hành động rủi ro.

Trạng thái: **phase P0** (khung và hợp đồng). Xem `docs/PROGRESS.md`.

## Chạy (sau phase P1)
```powershell
cd E:\AI_AGENT
npm start          # mở http://127.0.0.1:4317/?token=...
npm run demo       # văn phòng với dữ liệu giả, không gọi Claude
npm test
```
Yêu cầu: Node 22 trở lên (khuyến nghị 24), Claude Code đã đăng nhập bằng thuê bao.

## Tài liệu
- `docs/03-kien-truc.md`: kiến trúc đã duyệt
- `contracts/interfaces.md`: giao diện giữa các module
- `docs/nguon-tham-khao.md`: các repo nguồn mở tham khảo
- `docs/BUILDERS.md`: quy tắc cho các thread xây dựng (`CLAUDE.md` gốc chỉ trỏ tới đây, để agent của công ty không tốn hạn mức đọc nó)
