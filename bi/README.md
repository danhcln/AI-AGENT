# Bi, trợ lý cá nhân đọc Zalo

Cửa sổ riêng trên máy Windows: hỏi "Bi ơi, hôm nay khách hàng có nhắn gì không", Bi đọc app Zalo đã cài (chỉ đọc) rồi tóm tắt.
Chạy: `node bi/app.mjs` (mở cửa sổ riêng). Kiểm thử: `npm run test:bi`. Dữ liệu trò chuyện: `data/bi/` (không vào git).

## Luồng
1. `intent.mjs` hiểu câu hỏi (nhãn, ngày, tên người) bằng quy tắc, không tốn hạn mức. Chỉ đọc nhãn hoặc người được gọi tên; câu hỏi không nêu nhãn thì Bi hỏi lại, không đọc hết.
2. `zalo-reader.ps1` đọc cửa sổ Zalo bằng Windows UI Automation và in JSON.
3. `brain.mjs` gọi `claude -p` (gói thuê bao, không API key) với **không công cụ nào**: tin nhắn là dữ liệu, không thể khiến Bi làm gì.
4. `server.mjs` phục vụ giao diện, chỉ nghe `127.0.0.1`, cần token. Đóng hết cửa sổ khoảng 3 phút thì tự thoát; máy ngủ dậy thì cửa sổ tự nối lại.

## Hợp đồng của `zalo-reader.ps1`
Gọi: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File bi/zalo-reader.ps1 -Label "Khách hàng" -Day today -Person "" -MaxChats 12 [-PreviewOnly] [-SkipUnread]`

- `-Label`: tên nhãn đúng như trong bộ lọc "Phân loại"; rỗng là mọi cuộc trò chuyện.
- `-Day`: `today`, `yesterday` hoặc số ngày gần đây (`3`, `7`).
- `-Person`: chỉ mở cuộc trò chuyện có tên chứa chuỗi này (không phân biệt hoa thường, dấu).
- `-PreviewOnly`: chỉ đọc danh sách, không mở chat. `-SkipUnread`: không mở chat đang chưa đọc (tránh "Đã xem").

Stdout là đúng một đối tượng JSON UTF-8 (không BOM), mã thoát 0 cả khi `ok:false`:

```json
{"ok":true,"label":"Khách hàng","day":"today","read_at":"2026-12-30T11:20:00+07:00","warnings":[],
 "scan":{"rows":5,"in_range":1,"list_end":true,"empty_label":false},
 "chats":[{"name":"A","is_group":false,"time_text":"3 giờ","preview":"...","unread":0,"opened":true,"truncated":false,
   "messages":[{"from":"me","day":"Hôm nay","time":"08:29","kind":"text","text":"..."}]}]}
```

- `scan`: số hàng đã thấy, số hàng có nhãn giờ trong khoảng, đã xem tới hết phần cần xem chưa, nhãn có đang chưa gắn cho chat nào không (`empty_label`). `chats` rỗng mà `scan` không xác nhận thì Bi báo đọc hụt, không nói là không có tin.
- `from`: `me` hoặc tên người gửi. `kind`: `text|image|sticker|file|link|call|other`. `time` có thể `null`.
- Lỗi: `{"ok":false,"error":"<mã>","message":"..."}` với mã `ZALO_NOT_RUNNING|ZALO_HIDDEN|ZALO_OPEN|ZALO_LOADING|ZALO_LOCKED|NOT_IN_CHATS|LABEL_NOT_FOUND|USER_BUSY|UNKNOWN_LAYOUT|INTERNAL`. `message` chỉ mô tả kỹ thuật, không chứa tên người hay nội dung.
- Zalo vừa mở thì bộ đọc chờ tối đa 25 giây (`ZALO_LOADING` nếu quá hạn). `ZALO_HIDDEN`: có tiến trình nhưng không có cửa sổ. `NOT_IN_CHATS`: đang ở mục khác nên không có danh sách chat, hoặc ô tìm kiếm không đóng được. Ô tìm kiếm đang mở thì bộ đọc bấm nút Đóng của nó (mất chữ đang tìm).

Quy tắc: chỉ đọc. Không gõ vào ô chat, không gửi, không thả cảm xúc, không gọi, không đổi nhãn, không bấm link. Xong thì bỏ lọc, trả cửa sổ trước đó và trạng thái thu nhỏ về như cũ.

Chạy nền: bộ đọc chỉ mở chat khi máy đã rảnh 5 giây (không phím, không chuột); không rảnh thì chỉ lấy dòng xem trước và có cảnh báo. Nút lọc cần nghỉ tay 1 giây, quá 10 giây không có thì trả `USER_BUSY`. Zalo tự nhảy lên trước thì cửa sổ của người dùng được trả lại.

Không hiện Zalo: hiện `$OpenChats = $false`, bộ đọc không mở chat mà chỉ lấy dòng xem trước. Zalo đang mở phía sau thì cả nút lọc cũng làm nó nhảy lên, nên bộ đọc thu nhỏ Zalo trước khi bấm và để thu nhỏ luôn; không thu nhỏ được thì trả `ZALO_OPEN`.

Model mặc định là `haiku` (đỡ tốn hạn mức nhất); đổi bằng biến môi trường `BI_MODEL`.
