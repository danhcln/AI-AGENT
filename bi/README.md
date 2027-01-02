# Bi, trợ lý cá nhân đọc Zalo

Cửa sổ riêng trên máy Windows: hỏi "Bi ơi, hôm nay khách hàng có nhắn gì không", Bi đọc app Zalo đã cài (chỉ đọc) rồi tóm tắt.
Chạy: `node bi/app.mjs` (mở cửa sổ riêng). Kiểm thử: `npm run test:bi`. Dữ liệu trò chuyện: `data/bi/` (không vào git).

Hai kiểu hỏi: tóm tắt ("khách hàng có nhắn gì không", mặc định hôm nay) và nhắc việc ("khách hàng nào đang chờ mình trả lời", "đồng nghiệp nhờ gì", "công việc có hẹn gì", mặc định 3 ngày gần đây).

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
- Lỗi: `{"ok":false,"error":"<mã>","message":"..."}` với mã `ZALO_NOT_RUNNING|ZALO_HIDDEN|ZALO_OPEN|ZALO_LOADING|ZALO_ASLEEP|ZALO_LOCKED|NOT_IN_CHATS|LABEL_NOT_FOUND|USER_BUSY|UNKNOWN_LAYOUT|INTERNAL`. `message` chỉ mô tả kỹ thuật, không chứa tên người hay nội dung.
- Zalo vừa mở thì bộ đọc chờ tối đa 25 giây (`ZALO_LOADING` nếu quá hạn). Bộ đọc tự bật Zalo khi Zalo chưa chạy hoặc ẩn ở khay (chờ tối đa 60 giây); không bật được mới trả `ZALO_NOT_RUNNING` hay `ZALO_HIDDEN`. `NOT_IN_CHATS`: đang ở mục khác nên không có danh sách chat, hoặc ô tìm kiếm không đóng được. Ô tìm kiếm đang mở thì bộ đọc bấm nút Đóng của nó (mất chữ đang tìm).

Quy tắc: chỉ đọc. Không gõ vào ô chat, không gửi, không thả cảm xúc, không gọi, không đổi nhãn, không bấm link. Xong thì bỏ lọc, trả cửa sổ trước đó, và để Zalo thu nhỏ.

Chạy nền: bộ đọc chỉ mở chat khi máy đã rảnh 5 giây (không phím, không chuột); không rảnh thì chỉ lấy dòng xem trước và có cảnh báo. Nút lọc cần nghỉ tay 1 giây, quá 10 giây không có thì trả `USER_BUSY`. Zalo tự nhảy lên trước thì cửa sổ của người dùng được trả lại.

Không hiện Zalo: mở chat làm Zalo bật khỏi thu nhỏ và nhảy lên trước. Trước khi mở chat đầu tiên, bộ đọc làm cửa sổ Zalo trong suốt (`SetLayeredWindowAttributes`) và đẩy xuống dưới cùng; cuối lượt thu nhỏ lại rồi mới trả độ trong. Zalo đang mở phía sau thì được thu nhỏ trước khi bấm lọc. Không che được thì chỉ đọc dòng xem trước; đặt `$OpenChats = $false` để tắt hẳn việc mở chat.
- Trạng thái cần trả nằm trong `%TEMP%\bi-zalo-veil.txt` (chỉ có số). Bộ đọc bị dừng ngang thì tiến trình canh của nó trả cửa sổ rồi tự thoát, vì vậy không được dừng cả cây tiến trình của bộ đọc. Nếu cả hai cùng bị dừng thì lượt đọc sau trả. Trả bằng tay: `powershell -ExecutionPolicy Bypass -File bi/zalo-reader.ps1 -Restore`.
- Zalo chạy cùng Windows ở dạng thu nhỏ và chưa từng hiện thì cây giao diện chỉ có khung cửa sổ (12 phần tử), chờ bao lâu cũng vậy. Bộ đọc tự đánh thức: khôi phục cửa sổ không kích hoạt trong lúc trong suốt và nằm dưới cùng, chờ có nội dung, rồi thu nhỏ lại. `scan.woke` ghi số phần tử trước, sau và số mili giây. Không đánh thức được thì trả `ZALO_ASLEEP`; `ZALO_LOADING` chỉ dùng khi Zalo mới mở chưa quá 90 giây.
- Người dùng tự mở Zalo giữa lượt thì cửa sổ hiện lại ngay và Bi thôi mở chat.

Model mặc định là `haiku` (đỡ tốn hạn mức nhất); đổi bằng biến môi trường `BI_MODEL`.
