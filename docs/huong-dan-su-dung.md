# Hướng dẫn sử dụng Công ty AI Solutions

Dành cho Chủ tịch. Máy: Windows 11, thư mục `E:\AI_AGENT`, Node 24, Claude Code đăng nhập bằng thuê bao (không API key).

## 1. Khởi động

```powershell
cd E:\AI_AGENT
git pull
powershell -ExecutionPolicy Bypass -File integration\windows\start.ps1
```
Script kiểm Node, `claude`, cảnh báo nếu có `ANTHROPIC_API_KEY`, rồi mở văn phòng tại `http://127.0.0.1:4317/?token=...` (đường dẫn in ra cửa sổ). Giữ cửa sổ mở; Ctrl+C để tắt. Việc đang dở được chạy tiếp ở lần mở sau.

- Xem thử không tốn hạn mức: `npm run demo`.
- Kiểm tra hệ thống: `npm test`.
- Nên tắt "Extra usage" trong claude.ai > Settings > Usage để không phát sinh phí.

## 2. Văn phòng 3D

- Tầng trệt: sảnh, 6 phòng ban (Kỹ thuật, QA & Bảo mật, Giải pháp AI, Kinh doanh, Marketing, Chăm sóc khách hàng), sân trong, khu nghỉ, pantry.
- Tầng trên: phòng Chủ tịch, phòng họp, phòng CEO, R&D, Tài chính, Nhân sự.
- Kéo chuột để xoay, cuộn để phóng to. Bấm một nhân vật hoặc nhãn phòng để mở bảng Giao việc đã điền sẵn.
- Nhân vật ngồi bàn khi đang làm, đi nghỉ khi rảnh, giơ biển khi chờ duyệt. Khi CEO lập kế hoạch, CEO và trưởng phòng vào phòng họp.
- Dải thẻ dưới cùng: trạng thái từng nhân sự. Thanh trên: tổng số theo trạng thái.

## 3. Các bảng điều khiển (thanh trên cùng)

| Nút | Dùng để |
|---|---|
| **⚡ Hạn mức** | Lượt chạy hôm nay / trần 40, trạng thái giới hạn của Claude và giờ mở lại; bấm để xem token hôm nay, theo từng agent, số việc đang chạy và đang chờ |
| **Giao việc** | Giao thẳng cho một phòng (hoặc một nhân viên), không qua CEO: tiêu đề, mô tả, điều kiện hoàn thành, ưu tiên. QA vẫn chấm. Không giao trực tiếp cho QA hay Ban điều hành |
| **Kanban** | Việc theo cột trạng thái. Hủy (kể cả việc đang chạy, tiến trình bị dừng), Thử lại (việc lỗi, đã hủy, cần làm lại), đổi ưu tiên. Bấm thẻ để xem nhật ký việc đó |
| **Nhật ký** | Dòng chạy realtime của agent: bắt đầu, công cụ đã dùng, kết quả, lỗi. Lọc theo việc hoặc agent. Token và đường dẫn `data/` được che |
| **Nhân sự** | Thêm nhân viên vào một phòng, đổi tên, chức danh, màu, model (haiku/sonnet/opus); cho nghỉ hoặc đi làm lại. Việc của người nghỉ chuyển cho trưởng phòng |
| **KPI** | 7 hoặc 30 ngày: việc xong, lỗi, làm lại, tỷ lệ đạt QA, thời gian trung bình, theo phòng và theo agent |
| **Bộ nhớ** | Ghi nhớ của từng agent (tối đa 8 KB). Mỗi việc xong tự thêm một dòng; lượt sau agent đọc lại. Sửa hoặc xóa được |
| **Kết quả** | Xem ngay trên web file đầu ra của từng mục tiêu (thư mục `workspace\<mã mục tiêu>\`): chọn mục tiêu bên trái, bấm file để đọc; file `.md` hiện thành văn bản dễ đọc, file văn bản khác hiện nguyên dạng. Chỉ đọc, tối đa 512 KB mỗi file |
| **Mục tiêu** | Giao mục tiêu lớn cho CEO; CEO chia 3 đến 5 việc cho các phòng, có thứ tự phụ thuộc |
| **Chờ duyệt** | Hành động rủi ro (push, xóa hàng loạt, gửi dữ liệu ra ngoài...) chờ Chủ tịch bấm Duyệt hoặc Từ chối. Mỗi lần push chỉ hỏi một lần |

## 4. Tiết kiệm hạn mức
- Mặc định các phòng chạy Sonnet hoặc Haiku; chỉ đổi sang Opus cho nhân viên cần xử lý việc khó (bảng Nhân sự).
- Trần 40 lượt/ngày; chạm trần thì việc mới chờ, tự chạy sau 0 giờ nếu máy chủ còn mở.
- Khi Claude báo giới hạn, việc chuyển "Hết lượt" và tự chạy lại sau giờ mở lại.

## 5. Dữ liệu và an toàn
- Dữ liệu chạy ở `data\` (không commit): mục tiêu, việc, phê duyệt, nhật ký, ghi nhớ, nhân sự, token.
- Sản phẩm của agent ở `workspace\<mã mục tiêu>\`. Agent không ghi được ngoài thư mục này và không đọc được `data\`.
- Máy chủ chỉ nghe `127.0.0.1`; mọi API cần token của Chủ tịch. Agent có token riêng, chỉ gửi trạng thái và hỏi duyệt.
- Nguồn mở đã dùng và giấy phép: `THIRD_PARTY_NOTICES.md`.
