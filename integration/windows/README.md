# Chạy Công ty AI trên Windows 11

## Chuẩn bị
1. Node 22 trở lên (máy Chủ tịch: Node 24).
2. Claude Code đã cài và đăng nhập bằng tài khoản thuê bao (`claude` chạy được trong PowerShell).
3. Vào claude.ai > Settings > Usage, **tắt usage credits / Extra usage**. Không đặt `ANTHROPIC_API_KEY`.

## Khởi động
```powershell
cd E:\AI_AGENT
powershell -ExecutionPolicy Bypass -File integration\windows\start.ps1
```
Script kiểm tra Node và `claude`, chạy `node app.mjs`, rồi mở trình duyệt vào văn phòng với token. Đóng cửa sổ hoặc Ctrl+C để dừng.

## Hook và guard
- `.claude/settings.json` gửi hook tới `http://127.0.0.1:4317/hook` (cổng 4317 viết cứng trong file này; đổi `COMPANY_PORT` thì phải sửa cả file). Token lấy từ biến môi trường `COMPANY_TOKEN`, do orchestrator đặt cho từng phiên agent.
- `integration/guard.mjs` chặn ghi vào `data/`, `.claude/`, `company/`, `integration/` và ngoài thư mục dự án; hành động rủi ro (danh sách ở `integration/risky-actions.json`) phải được duyệt trong văn phòng, sau đó được chạy lại đúng một lần.
- Phiên Claude Code bạn tự mở (không có `COMPANY_TOKEN`) **không** bị guard can thiệp.
- Hook chạy lệnh qua shell của Claude Code (Git Bash trên Windows); cần Git for Windows.
- `permissions.deny` tương đối trong `.claude/settings.json` không có hiệu lực khi settings nạp bằng `--settings`, nên đã bỏ. Chặn đọc/ghi `data/` do orchestrator truyền `--disallowedTools` với đường dẫn tuyệt đối, và do guard.
- Với agent công ty (có `COMPANY_TASK_ID`), lệnh shell theo **danh sách cho phép** (`scoped_allow` trong `risky-actions.json`: `node --test`, `npm test`, `git status|diff|add|commit|log|init`, `ls`, `cat`…); lệnh khác phải được Chủ tịch duyệt. Đổi thư mục, `node -e`, `python -c`, `powershell -c`, `bash -c`, `cmd /c`, tạo liên kết luôn bị chặn. Agent không đọc ngoài thư mục dự án hay trong `data/`, không dùng `Agent`/`Task`.
- Guard tạo file rỗng `data/guard-seen/<session_id>` mỗi lần chạy để orchestrator biết guard có chạy.
- `start.ps1` xóa file log tạm (có token) khi thoát và che token khi in log.

## Rủi ro còn lại của agent công ty (QA & Security cần biết)
- `node <file>.mjs`, `node --test`, `npm run <script>`, `python <file>.py` chạy **mã do chính agent viết** trong workspace; mã đó có thể gọi chương trình khác hoặc mạng mà guard không thấy (guard chỉ xét lệnh shell và công cụ, không xét hành vi bên trong chương trình). Đây là giới hạn của cách tiếp cận danh sách cho phép; chỉ khắc phục triệt để bằng sandbox ở cấp hệ điều hành (ví dụ chạy `node --permission` của Node, tài khoản Windows riêng). Guard đã bớt đường vòng: agent không ghi được vào `.git/` và `.claude/` của workspace (hook git, cấu hình, settings dự án), không dùng `git -c` (trừ `user.name`/`user.email` cho `commit`), không đổi thư mục, không chạy mã nội tuyến.
- Mẫu trong `scoped_allow` là chuỗi **phân biệt hoa thường**; thêm mẫu có cờ như `-C`/`-c` thì không được dùng cờ `i`.
