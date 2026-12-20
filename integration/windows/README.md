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
