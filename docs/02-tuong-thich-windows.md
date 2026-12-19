# 02. Tương thích Windows 11

Cập nhật: 2026-12-19. Máy kiểm tra: Windows 11 build 26300, Node 24.19.0, npm 11.17.0, Python 3.14.4, Git 2.54.0, Claude Code 2.1.346. Không có Docker và pnpm.

**Trạng thái bằng chứng:** mọi kết luận dưới đây là **chỉ phân tích tĩnh**, trừ dòng ghi khác. Phần chạy thử đang chờ Chủ tịch duyệt (mục 5).

## 1. Claude Code (nền đề xuất)

| Thành phần | Kết luận | Bằng chứng |
|---|---|---|
| Claude Code trên Windows gốc | Chạy được | Đang chạy trên máy này; [tài liệu cài đặt](https://code.claude.com/docs/en/setup) hỗ trợ Windows 10 1809+ |
| `claude -p` bằng gói thuê bao | Chạy được, chỉ phân tích tĩnh | [Trừ vào hạn mức gói](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) |
| Subagent: model, quyền, bộ nhớ riêng | Chạy được, chỉ phân tích tĩnh | [Tài liệu subagents](https://code.claude.com/docs/en/sub-agents) |
| Hooks gửi sự kiện HTTP kèm tên agent | Chạy được, chỉ phân tích tĩnh | [Tài liệu hooks](https://code.claude.com/docs/en/hooks): `type: "http"`, `agent_id`, `agent_type` |
| `claude agents --json` | Chạy được, chỉ phân tích tĩnh | [Tài liệu agent view](https://code.claude.com/docs/en/agent-view), đang ở dạng research preview |
| Agent teams chia khung màn hình | Không chạy trên Windows gốc | [Cần tmux hoặc iTerm2](https://code.claude.com/docs/en/agent-teams); trên Windows phải qua WSL. Tính năng cũng đang thử nghiệm |
| Sandbox cho lệnh shell | Không chạy trên Windows gốc | [Bảng cài đặt Windows](https://code.claude.com/docs/en/setup) ghi "Not supported". Khắc phục: danh sách quyền chặt và hook chặn |

## 2. Paperclip

| Thành phần | Kết luận | Bằng chứng | Khắc phục |
|---|---|---|---|
| PostgreSQL nhúng | Có khả năng chạy, chỉ phân tích tĩnh | Có gói Windows x64 (`pnpm-lock.yaml:2347`); issue #24458 cho thấy người dùng Windows đang chạy được | Không cần |
| Máy chủ và giao diện | Có khả năng chạy, chỉ phân tích tĩnh | Người dùng báo chạy bản 2026.1207.0 trên Windows ([#24458](https://github.com/paperclipai/paperclip/issues/24458)) | Ghim phiên bản |
| Hàng đợi agent Claude | **Cần sửa** | Kẹt nhiều lần mỗi ngày với 13 agent ([#24458](https://github.com/paperclipai/paperclip/issues/24458)) | Chờ bản vá, hoặc khởi động lại thủ công |
| Dừng agent quá giờ | **Cần sửa** | Không có nhóm tiến trình trên `win32` (`packages/adapter-utils/src/server-utils.ts:132`, `:5052`; [#22759](https://github.com/paperclipai/paperclip/issues/22759)) | `taskkill /T /F` thủ công |
| Nhận diện tiến trình cũ | **Cần sửa** | Windows cấp lại PID khiến công việc bị khóa ([#22713](https://github.com/paperclipai/paperclip/issues/22713)) | Chờ bản vá |
| Đăng nhập thuê bao Claude qua giao diện | **Cần sửa** | Kiểm tra quyền kiểu POSIX (`server/src/services/local-ai-credential-file.ts:10`); [PR #24401](https://github.com/paperclipai/paperclip/pull/24401) chưa gộp | Chờ PR |
| Giới hạn truy cập file | Không chạy | Chỉ có Bubblewrap trên Linux (`packages/adapters/claude-local/src/index.ts:82-84`) | WSL2 |
| Native Runner | Có khả năng chạy, chỉ phân tích tĩnh | Có kiểm thử tự động trên `windows-2025` (`.github/workflows/runner-windows.yml:41`). Gói npm có kèm bản Windows hay không: [chưa xác minh] | Dùng engine `cli` |

Kiểm thử tự động trên Windows của repo chỉ có cho Runner, không có cho máy chủ.

## 3. My Virtual Office và agency-agents

| Thành phần | Kết luận | Bằng chứng | Khắc phục |
|---|---|---|---|
| Máy chủ Python | Có khả năng chạy, chỉ phân tích tĩnh | Không thấy import chỉ dành cho POSIX ở cấp module; có hướng dẫn chạy không Docker (`README.md:147-160`). Tài liệu dùng Python 3.12, máy này là 3.14: [chưa xác minh] | Đặt `VO_STATUS_DIR` vì mặc định là `/data` |
| Giao diện 3D | Có khả năng chạy, chỉ phân tích tĩnh | WebGL2 trong trình duyệt (`app/stack/stack-loader.js:69`) | Không cần |
| Cập nhật trạng thái từ ngoài | Có khả năng chạy, chỉ phân tích tĩnh | Ghi file JSON (`app/update_status.py:34-38`) | Không cần |
| Dừng agent Claude (Legacy CLI) | **Cần sửa** | Gọi `os.killpg` và `signal.SIGKILL` (`app/providers/cli_runner.py:118`, `:141`), hai thứ Python trên Windows không có; khối `except` không bắt lỗi này | Sửa mã, kéo theo nghĩa vụ AGPL nếu cho người ngoài dùng |
| Kết nối Claude kiểu mới | Không dùng được với ràng buộc | Cần API key trả phí (`docs/CLAUDE_CODE_PROVIDER.md:26-28`) | Không có |
| Hồ sơ agent Markdown | Chạy được, chỉ phân tích tĩnh | File văn bản, không phụ thuộc hệ điều hành | Chép thủ công |
| Script cài đặt | Cần Git Bash | `scripts/install.sh` | Không dùng |

## 4. AI-CEO Framework

| Thành phần | Kết luận | Bằng chứng | Khắc phục |
|---|---|---|---|
| Văn phòng 3D | Có khả năng chạy, chỉ phân tích tĩnh | Chỉ dùng thư viện chuẩn của Node 18+ và `path` (`office/server.mjs:5-18`); hooks HTTP không cần shell | Không cần |
| Agent, skill, `CLAUDE.md` | Chạy được, chỉ phân tích tĩnh | File văn bản | Không cần |
| Script chạy phòng ban, QA | **Cần sửa** | Bash và `python3` (`scripts/run-department.sh:1`, `:16`). Trên máy này, trong Git Bash `python3` trỏ tới lối tắt Microsoft Store và báo "Python was not found" (**đã kiểm tra**) | Viết lại bằng Node.js |
| Lịch chạy | Không chạy nguyên bản | Dùng cron/launchd (`scripts/run-department.sh:4`) | Bộ điều phối phản ứng theo việc mới, không cần lịch |
| Giới hạn thời gian mỗi lần chạy | [chưa xác minh] | Dùng lệnh `timeout` (`scripts/lib/claude-run.sh:24-26`); chưa rõ có dừng hết tiến trình con trên Windows không | Dùng `taskkill /T /F` trong bản Node.js |
| `setup.sh` | Cần Git Bash | Ghi đè `CLAUDE.md` ở thư mục đích không hỏi (`setup.sh:100`) | Không dùng, chép thủ công phần cần |

## 5. Kế hoạch chạy thử (chờ duyệt)

Mọi file thử nằm trong `E:\AI_AGENT\research\_smoke\`. Không sửa 4 repo gốc, không đặt biến môi trường hệ thống, không cài dịch vụ nền. Máy chủ thử chỉ nghe trên `127.0.0.1` khi phần mềm cho phép.

### T1. Claude Code và văn phòng 3D của ai-ceo-framework (khuyến nghị chạy)
Mục đích: xác nhận agent giao việc cho nhau và văn phòng 3D đổi trạng thái theo hoạt động thật trên máy này.

```powershell
# Chép office\ từ research\ai-ceo-framework sang research\_smoke\native\office
# Tạo .claude\settings.json (hooks của repo) và 3 agent thử: ceo, sales, finance
node office\server.mjs --demo            # T1a: xem giao diện, không tốn hạn mức
node office\server.mjs                   # T1b: http://127.0.0.1:4317
claude -p "<việc thử nhỏ>" --agent ceo --model haiku --max-turns 8 --output-format json
claude agents --json --all
```
- Mã `server.mjs` đã được đọc toàn bộ: chỉ nghe `127.0.0.1` theo mặc định, không gọi mạng ra ngoài. Trang web tải three.js từ cdnjs.
- Ghi vào đĩa: `_smoke\native` (gồm `office\.token`) và nhật ký phiên mà Claude Code tự lưu trong `~\.claude\projects\`.
- Chi phí: một ít hạn mức Haiku. Rủi ro: thấp.

### T2. My Virtual Office (tùy chọn)
```powershell
robocopy research\my-virtual-office research\_smoke\office /E /XD .git
python -m venv research\_smoke\office-venv
research\_smoke\office-venv\Scripts\python -m pip install "websockets==17.0.1"
$env:VO_HTTP_BIND_HOST='127.0.0.1'; $env:VO_UPDATE_CHECK='0'
$env:VO_STATUS_DIR='E:\AI_AGENT\research\_smoke\office-data'
research\_smoke\office-venv\Scripts\python app\server.py     # chạy trong _smoke\office
```
- Lần đầu tự chạy `npm ci` trong bản sao (`app/provider_layer_proxy.py:218`), tức là tải và chạy gói của bên thứ ba. Không tốn hạn mức Claude.
- Rủi ro: trung bình. Cổng WebSocket 8091 có thể mở ra mạng nội bộ [chưa xác minh]; nếu tường lửa Windows hỏi, hãy chọn chặn.

### T3. Paperclip (tùy chọn)
```powershell
$env:npm_config_cache='E:\AI_AGENT\research\_smoke\npm-cache'
$env:PAPERCLIP_TELEMETRY_DISABLED='1'; $env:DO_NOT_TRACK='1'
npx paperclipai@2026.1214.0 onboard --yes --no-install-service --data-dir E:\AI_AGENT\research\_smoke\paperclip-data
```
- Tải vài trăm MB gồm PostgreSQL, có chạy script cài đặt của gói. Chỉ kiểm tra máy chủ khởi động, **không tạo hay chạy agent**, nên không tốn hạn mức.
- Rủi ro: trung bình. Bài thử này không chứng minh được lỗi kẹt hàng đợi đã hết, nên không làm thay đổi khuyến nghị trong `01`.
