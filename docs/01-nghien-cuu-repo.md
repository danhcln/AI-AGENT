# 01. Nghiên cứu 4 repo nguồn mở

Cập nhật: 2026-12-19 (thêm ai-ceo-framework theo yêu cầu của Chủ tịch). Phương pháp: đọc mã nguồn, **chưa chạy thử**. Đường dẫn tính từ thư mục gốc của từng repo trong `research\`. Issue GitHub là báo cáo của người dùng, chưa được tái hiện ở đây.

| Repo | Commit đã xem | Giấy phép | Kết luận |
|---|---|---|---|
| **ai-ceo-framework** | `f8c32d3601e44741ab8a1e5d2c7585c3d2496042` | MIT | **Lấy làm khung khởi đầu**, sửa các điểm yếu ở mục 4 |
| paperclip | `d5be71cd47ba12480da84d60c89a0e211f85868f` | MIT | **Không lấy làm nền lúc này.** Mượn mô hình dữ liệu, xem lại sau |
| agency-agents | `dca2ec4dfad654e7e0b355786aa79566ecdeb7d1` | MIT | **Dùng có chọn lọc**, rút gọn trước khi dùng |
| my-virtual-office | `247e6b8d2efcb058c01211f453fb5285f8cdce66` | AGPL-3.0-or-later | **Không dùng.** Văn phòng của ai-ceo-framework phù hợp hơn |

---

## 1. Paperclip

### Kiến trúc
- Máy chủ Node.js/TypeScript, giao diện React, PostgreSQL nhúng tự tạo, cổng 3100 (`README.md:436-438`).
- Yêu cầu Node.js 24.11+. Build từ mã nguồn cần thêm pnpm 9.15+ (`README.md:438`) và Rust hoặc một bản Runner dựng sẵn (`README.md:443`).
- Quy mô: 19.491 file, 392 MB khi clone nông. Bản npm mới nhất: `paperclipai` 2026.1214.0.

### Cách gọi Claude
- Adapter `claude_local` có hai engine: ACP (mặc định) và CLI (`packages/adapters/claude-local/src/index.ts:68`).
- Engine CLI chạy `claude --print --output-format stream-json`, hỗ trợ `--resume`, `--model`, `--effort`, `--max-turns` (`packages/adapters/claude-local/src/server/execute.ts:888-904`).
- Không có `ANTHROPIC_API_KEY` thì chi phí được ghi là `subscription` (`packages/adapters/claude-local/src/server/acp-billing.ts:23-27`).
- **Mặc định bỏ qua mọi câu hỏi xin quyền**: `dangerouslySkipPermissions` mặc định `true` (`packages/adapters/claude-local/src/index.ts:76`).

### Điểm mạnh
- Có vai trò dựng sẵn như CEO, CTO, CFO, QA (`packages/shared/src/constants.ts:55-67`), trạng thái agent (`:25-33`), trạng thái công việc (`:198-206`).
- Công việc có các bước **review** và **approval** nối tiếp, người duyệt là agent hoặc con người (`docs/guides/execution-policy.md:19-40`).
- Phát sự kiện thời gian thực, gồm `agent.status` và `heartbeat.run.status` (`packages/shared/src/constants.ts:1172-1191`); có luồng SSE (`docs/api/headless.md:153`).
- Heartbeat theo giờ mặc định tắt, đánh thức khi có việc mặc định bật (`server/src/services/heartbeat/timer-policy.ts:64-66`, `server/src/services/heartbeat-policy.ts:20-32`).

> **Cảnh báo cấu hình:** không đặt `HEARTBEAT_SCHEDULER_ENABLED=false` để "tắt heartbeat". Cờ này bỏ luôn dịch vụ heartbeat và hàm đánh thức agent (`server/src/index.ts:1010-1019`). Cách đúng là để `heartbeat.enabled=false` ở từng agent.

### Vì sao không lấy làm nền
1. **Treo hàng đợi trên Windows.** Issue [#24458](https://github.com/paperclipai/paperclip/issues/24458) (đang mở): máy Windows, 13 agent `claude_local`, bị kẹt 4 lần ngày 9/12 và 6 lần ngày 10/12; không agent nào chạy tiếp cho đến khi khởi động lại máy chủ.
2. **Không dừng được tiến trình con trên Windows.** Mã nguồn không dùng nhóm tiến trình trên `win32` (`packages/adapter-utils/src/server-utils.ts:132`, `:5052`), khớp với issue [#22759](https://github.com/paperclipai/paperclip/issues/22759).
3. **Đăng nhập thuê bao trên Windows chưa trọn vẹn.** Kiểm tra file thông tin đăng nhập dựa trên quyền POSIX (`server/src/services/local-ai-credential-file.ts:10`). Bản vá dùng đăng nhập Claude có sẵn, [PR #24401](https://github.com/paperclipai/paperclip/pull/24401), chưa được gộp vào commit đã xem.
4. **Tốn ngữ cảnh.** Skill điều phối `skills/paperclip/SKILL.md` nặng 86.903 byte, ước tính trên 20.000 token mỗi lần được nạp trọn. Tần suất nạp trọn: [chưa xác minh].

### Bảo mật và dữ liệu gửi ra ngoài
- Telemetry có thể tắt bằng `PAPERCLIP_TELEMETRY_DISABLED=1` hoặc `DO_NOT_TRACK=1` (`packages/shared/src/telemetry/config.ts:71-76`, `README.md:577-578`).
- Từng có lỗ hổng phân quyền GHSA-68qg-g8mg-6pr7, đã vá (`releases/v2026.416.0.md:78`).
- Giới hạn truy cập file bằng Bubblewrap chỉ có trên Linux (`packages/adapters/claude-local/src/index.ts:82-84`). Trên Windows, agent bỏ qua quyền sẽ không có lớp chặn này.

### Bảo trì
Rất tích cực (có commit trong ngày xem), nhưng có 6.850 issue và PR đang mở. Thay đổi nhanh đồng nghĩa phải ghim phiên bản.

### Phụ thuộc trả phí
Không bắt buộc khi chạy cục bộ. Riêng lệnh `test-drive` dùng `ANTHROPIC_API_KEY` cho Claude (`doc/CLI.md:227-229`), nên **không dùng** lệnh này.

---

## 2. agency-agents

### Nội dung
- 284 hồ sơ agent dạng Markdown, không phải phần mềm chạy nền. Trung vị khoảng 13,8 KB mỗi file (ước tính 3.500 token), lớn nhất khoảng 35 KB.
- Tất cả có `name` và `description`, là hai trường bắt buộc của [subagent Claude Code](https://code.claude.com/docs/en/sub-agents). Không file nào đặt `model`, nên sẽ theo model của phiên gọi.
- 17 file khai báo `tools`; nhóm `paid-media` có cả `Bash` (`paid-media/paid-media-auditor.md:5`). Các file còn lại không giới hạn công cụ, nghĩa là **được dùng mọi công cụ**. Phải tự đặt quyền.

### Ánh xạ vào công ty

| Chức năng | File nguồn | Mức phù hợp | Cần làm |
|---|---|---|---|
| CEO | `specialized/agents-orchestrator.md` | Một phần | Viết lại: file gốc chỉ điều phối phát triển phần mềm (`:3`) |
| Thư ký/COO | `specialized/specialized-chief-of-staff.md`, `specialized/operations-manager.md` | Tốt | Gộp, rút gọn |
| HR agent | `specialized/recruitment-specialist.md` | Kém | Tự viết: file gốc tuyển người thật tại Trung Quốc (`:3`) |
| Sales | `sales/sales-discovery-coach.md`, `sales/sales-proposal-strategist.md` | Tốt | Gộp, rút gọn |
| Marketing | `marketing/marketing-content-creator.md` | Tốt | Dùng gần nguyên, siết `tools` |
| Business Analyst | `product/product-manager.md` | Một phần | Lấy phần khảo sát yêu cầu |
| Solution Architect | `engineering/engineering-software-architect.md` | Tốt | Thêm mẫu đề xuất giải pháp |
| Automation | `specialized/automation-governance-architect.md` | Tốt | File gốc ưu tiên n8n (`:3`, `:13`) |
| CTO | Không có | Không | Tự viết |
| AI Engineer | `engineering/engineering-ai-engineer.md` | Tốt | Rút gọn |
| Full-stack | `engineering/engineering-rapid-prototyper.md` | Một phần | Không dùng `engineering-senior-developer.md` vì gắn với Laravel/Livewire (`:3`) |
| UI/UX | `design/design-ui-designer.md`, `design/design-ux-architect.md` | Tốt | Chuyển thành skill |
| Data, DevOps | `engineering/engineering-data-engineer.md`, `engineering/engineering-devops-automator.md` | Tốt | Chuyển thành skill |
| R&D | `research/research-synthesist.md` | Một phần | Thêm phần thử nghiệm |
| QA | `testing/testing-reality-checker.md`, `testing/testing-evidence-collector.md` | Tốt | Gộp. Mặc định "NEEDS WORK" là điểm đáng giữ (`testing-reality-checker.md:3`) |
| Security | `security/security-ai-generated-code-auditor.md` | Tốt | Chuyển thành skill |
| Customer Success | `specialized/customer-success-manager.md`, `support/support-support-responder.md` | Tốt | Gộp, rút gọn |
| Finance | `support/support-finance-tracker.md`, `specialized/specialized-pricing-analyst.md` | Tốt | Gộp, rút gọn |

### Quy trình dùng lại được
- `strategy/coordination/handoff-templates.md`: mẫu bàn giao (`:7`), QA đạt (`:49`), QA không đạt (`:92`), báo cáo leo thang (`:148`).
- Không dùng các con số trong `strategy/EXECUTIVE-BRIEF.md`, ví dụ "73%" (`:13`) và "95%" (`:19`): file không dẫn nguồn.

### Cài đặt
`scripts/install.sh` là Bash, chép vào `~/.claude/agents/` (`:15`, `:863`). **Không dùng script này**: nó đưa agent vào mọi dự án của bạn. Chỉ cần chép file đã chọn vào `.claude\agents\` của dự án.

---

## 3. My Virtual Office

### Kiến trúc
- Máy chủ Python, giao diện JavaScript thuần, thêm một tiến trình Node.js cho lớp kết nối (`README.md:147-160`).
- Có **3D thật bằng WebGL2**, kiểu pixel-art xếp lớp, xoay được (`app/stack/stack-gl.js:1-6`, `app/stack/stack-loader.js:69`).

### Kết nối Claude có hai đường
| Đường | Xác thực | Đánh giá |
|---|---|---|
| Claude Code (mới, qua Agent SDK) | Bắt buộc API key của Anthropic Console, tính tiền theo lượng dùng (`docs/CLAUDE_CODE_PROVIDER.md:26-28`) | Vi phạm ràng buộc |
| Claude Code (Legacy CLI) | Chạy `claude -p` (`app/providers/claude_code.py:389-410`), nên về nguyên tắc dùng đăng nhập sẵn có [chưa xác minh] | Đường cũ, có lỗi trên Windows (xem `02`) |

### Vì sao không dùng làm văn phòng chính
1. **Bản miễn phí chỉ hiện tối đa 3 agent**, khóa sửa văn phòng và Agent Studio (`README.md:707-727`, `app/license.py:47`). Cần mua key để có nhiều hơn, tức là phát sinh chi phí. Tôi không đề xuất gỡ giới hạn này.
2. **AGPL-3.0**: nếu sửa đổi rồi cho người khác dùng qua mạng thì phải cung cấp mã nguồn bản sửa (`README.md:1093-1095`, `LICENSE:540`).
3. **Chỉ có 5 trạng thái**: working, idle, meeting, break, lounge (`app/update_status.py:38`). Thiếu "chờ Chủ tịch duyệt", "bị chặn", "lỗi", "hết hạn mức".
4. Máy chủ mặc định mở cho toàn mạng nội bộ `0.0.0.0` (`app/server.py:23127`).

### Ý tưởng đáng học
- Tiến trình ngoài cập nhật trạng thái qua một file JSON ghi nguyên tử (`app/update_status.py`).
- Tách hoạt cảnh trang trí khỏi trạng thái thật.

---

## 4. AI-CEO Framework (JOINCLASS)

### Vì sao phù hợp nhất
- Chạy hoàn toàn trên Claude Code: agent Markdown, skill, và `claude -p --agent` (`scripts/run-department.sh:33-35`). Không có cơ sở dữ liệu hay máy chủ bắt buộc.
- Nhỏ: 54 file, phần lõi đọc hết được, dễ sửa và bảo trì.
- **Có sẵn văn phòng 3D** dùng three.js, nhận trạng thái thật từ hooks HTTP của Claude Code (`office/claude-settings-hooks.json:3-11`, `office/server.mjs:123-170`).
- Giấy phép MIT (`LICENSE:1-3`).

### Thành phần có giá trị

| Thành phần | Bằng chứng | Đáp ứng yêu cầu |
|---|---|---|
| Văn phòng 3D, 5 trạng thái, phong bì bay khi giao việc | `office/server.mjs:133-142`, `office/index.html:116-131` | Văn phòng đồng bộ thực tế |
| Nhận trạng thái từ chương trình khác qua `POST /event` | `office/server.mjs:367-372` | Nối với bộ điều phối |
| Mỗi phòng ban một file YAML: agent, model, công cụ, giới hạn thời gian, tiêu chí chất lượng | `org/dev.yaml:1-26` | Quyền hạn, model riêng |
| Chỉ gọi Claude khi phòng ban có việc | `scripts/run-department.sh:24` | Không tốn hạn mức khi rảnh |
| Việc phụ thuộc nhau: `(after: #3)` | `scripts/lib/daily-plan.py:58-66` | Luồng liên phòng ban |
| QA độc lập, chỉ đọc, không thấy hội thoại của người làm; trả lại một lần rồi đánh dấu thất bại | `scripts/lib/quality-gate.sh:18-43`, `scripts/lib/daily-plan.py:87-99` | Phản biện, QA |
| Bảng phân quyền và hàng đợi phê duyệt | `steering/permissions.md`, `scripts/run-department.sh:38-39` | Chủ tịch phê duyệt |

### Điểm yếu phải sửa

| # | Vấn đề | Bằng chứng | Hậu quả | Cách sửa |
|---|---|---|---|---|
| 1 | Phê duyệt chỉ là lời dặn trong prompt. Agent có quyền `Write` có thể tự sửa hàng đợi | `scripts/run-department.sh:38-39`, `org/sales.yaml:8-15` | Chủ tịch có thể bị bỏ qua | Lưu phê duyệt ngoài tầm ghi của agent, dùng hook `PreToolUse` để chặn |
| 2 | Phòng dev được dùng `Bash` không giới hạn, chỉ cấm force push | `org/dev.yaml:15-20` | Có thể push hoặc deploy khi chưa duyệt | Danh sách lệnh cho phép, chặn push/deploy |
| 3 | QA không trả kết quả thì việc vẫn là "done" | `scripts/lib/quality-gate.sh:6`, `:56` | Lỗi hoặc hết hạn mức bị tính là đạt | Đổi thành "chờ QA" |
| 4 | Các phòng cùng ghi một file kế hoạch, khóa chỉ theo từng phòng | `scripts/run-department.sh:20-21`, `scripts/lib/daily-plan.py:138-139` | Mất cập nhật khi chạy song song | Một tiến trình duy nhất ghi trạng thái |
| 5 | Văn phòng có 8 bàn theo phòng ban, không theo từng agent; HR và agent lạ ngồi chung bàn điều phối | `office/server.mjs:50-67` | Không thấy từng agent; QA sẽ bị xếp nhầm | Đọc danh sách bàn từ file nhân sự |
| 6 | Hai agent cùng phòng chạy song song: một agent xong thì cả bàn báo "done" | `office/server.mjs:151-156` | Trạng thái sai | Theo dõi bằng `agent_id` |
| 7 | Script Bash, lịch chạy bằng cron/launchd | `scripts/run-department.sh:1-5` | Bất tiện trên Windows | Viết lại bằng Node.js |
| 8 | Agent không khai báo `model` và `memory` | Phần đầu các file `agents/*.md` | Mọi agent dùng model của phiên gọi, không có bộ nhớ riêng | Thêm vào hồ sơ |
| 9 | Văn phòng nhận `POST /hook`, `/event` từ cùng máy mà không xác thực hay kiểm tra nguồn | `office/server.mjs:39-40`, `:366-372` | Trang web lạ có thể gửi trạng thái giả | Kiểm tra `Host`/`Origin`, thêm token |
| 10 | Tải three.js r128 từ cdnjs, không có mã kiểm tra toàn vẹn | `office/index.html:111` | Phụ thuộc mạng và bên thứ ba | Lưu bản cục bộ |

Còn thiếu so với yêu cầu: bước AI Solutions và Finance trong luồng bán hàng, hai hình thức bán, R&D, KPI đo được.

### Độ tin cậy của dự án
- Trẻ và nhỏ: tạo tháng 4/2026, 67 sao, GitHub chỉ liệt kê 1 người đóng góp, không có kiểm thử tự động (CI). Văn phòng 3D và bộ chạy tự động mới có từ bản 1.1.0 ngày 3/12/2026 (`CHANGELOG.md`). Nên **sao chép về tự bảo trì**, không phụ thuộc bản cập nhật.
- Từng phát hành skill không hề được nạp từ bản đầu đến khi sửa, theo chính CHANGELOG của họ. Cần tự kiểm thử mọi phần lấy về.
- README đã rút lại các tuyên bố chưa kiểm chứng (`README.md:32`). Các số liệu vận hành còn lại là do tác giả tự công bố.
- README nói chạy headless tốn thêm phí theo lượng dùng (`README.md:28`). Điều này khác với [tài liệu hiện hành của Anthropic](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan): `claude -p` đăng nhập bằng gói thuê bao trừ vào hạn mức gói. Để chắc chắn không phát sinh phí, hãy **tắt usage credits** trong tài khoản.

---

## 5. Tổng hợp thành phần

| Thành phần | Nguồn | Quyết định |
|---|---|---|
| Chạy agent, phân quyền, bộ nhớ, hooks | Claude Code có sẵn | **Dùng nguyên** |
| Văn phòng 3D (`office/`) | ai-ceo-framework | **Chỉnh sửa**: bàn theo agent, thêm trạng thái, vá bảo mật |
| Định nghĩa phòng ban, QA độc lập, việc phụ thuộc nhau | ai-ceo-framework | **Chỉnh sửa**: giữ ý tưởng và định dạng, viết lại phần chạy bằng Node.js |
| Agent CTO, CFO, CSO, CMO, CS, HR, Legal | ai-ceo-framework | **Chỉnh sửa**: ngắn hơn (2,7–4,3 KB), lấy làm bản gốc |
| Mẫu bàn giao, QA đạt/không đạt, leo thang | agency-agents | **Chỉnh sửa**: dịch và rút gọn |
| Hồ sơ chuyên môn sâu | agency-agents | **Chỉnh sửa**: rút gọn thành skill, chỉ nạp khi cần |
| Mô hình công việc, bước review/approval, trạng thái | Paperclip | **Chỉ mượn thiết kế** |
| Máy chủ Paperclip | Paperclip | **Bỏ** ở giai đoạn đầu, đánh giá lại khi lỗi Windows được vá |
| Phần mềm my-virtual-office | my-virtual-office | **Bỏ**, dùng văn phòng của ai-ceo-framework |
| Script cài đặt của agency-agents | agency-agents | **Bỏ** |

## 6. Dùng cho mục đích thương mại

| Repo | Được không | Điều kiện |
|---|---|---|
| ai-ceo-framework | Được | Giữ thông báo bản quyền MIT của JoinClass LLC (`LICENSE:3`, `:12-13`) |
| paperclip | Được | Giữ thông báo bản quyền MIT khi sao chép mã (`LICENSE:1-3`) |
| agency-agents | Được | Giữ thông báo bản quyền MIT (`LICENSE:12-13`). Tạo file `THIRD_PARTY_NOTICES` |
| my-virtual-office | Được, kèm nghĩa vụ AGPL | Không chép mã vào sản phẩm của công ty nếu không muốn công khai mã nguồn |

Đây là nhận định kỹ thuật từ văn bản giấy phép, không thay cho tư vấn pháp lý.
