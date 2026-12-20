# Nguồn tham khảo

Bốn repo dưới đây đã được nghiên cứu ở `01-nghien-cuu-repo.md`. Từ 2026-12-20 chúng không còn nằm trong git (thư mục `research/` bị bỏ qua) để repo gọn. Tải lại đúng commit đã nghiên cứu bằng:

- Windows: `powershell -ExecutionPolicy Bypass -File scripts\fetch-research.ps1` (thêm `-Name all` để lấy cả 4)
- Cloud/Linux: `sh scripts/fetch-research.sh` (thêm `all` để lấy cả 4)

Mặc định chỉ tải hai repo thật sự được tái sử dụng.

| Repo | URL | Commit | Giấy phép | Dùng |
|---|---|---|---|---|
| ai-ceo-framework | https://github.com/JOINCLASS/ai-ceo-framework | `f8c32d3601e44741ab8a1e5d2c7585c3d2496042` | MIT | Khung khởi đầu: văn phòng 3D, định dạng phòng ban, QA độc lập |
| agency-agents | https://github.com/msitarzewski/agency-agents | `dca2ec4dfad654e7e0b355786aa79566ecdeb7d1` | MIT | Hồ sơ chuyên môn, rút gọn thành skill |
| paperclip | https://github.com/paperclipai/paperclip | `d5be71cd47ba12480da84d60c89a0e211f85868f` | MIT | Chỉ mượn thiết kế (đã đưa vào `contracts/`) |
| my-virtual-office | https://github.com/eliautobot/my-virtual-office | `247e6b8d2efcb058c01211f453fb5285f8cdce66` | AGPL-3.0-or-later | Không dùng |

Lịch sử git vẫn chứa bản sao cũ (commit `4a4d88b4`); Chủ tịch đã chọn không viết lại lịch sử.
