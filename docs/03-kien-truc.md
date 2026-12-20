# 03. Kiến trúc hệ thống công ty AI Solutions

Cập nhật: 2026-12-20. Trạng thái: **chờ Chủ tịch duyệt một lần**. Sau khi duyệt, các thread triển khai liên tục theo mục 3 đến khi QA đạt.

Tài liệu này dựa trên `01-nghien-cuu-repo.md` và `02-tuong-thich-windows.md`, không nghiên cứu lại. Chỗ nào còn là giả định sẽ được ghi **[xác minh ở L0]**: bài thử local đầu tiên (mục 3.3) sẽ kiểm tra.

---

## 1. Kiến trúc chốt

### 1.1. Nguyên tắc
1. **Claude Code là bộ máy duy nhất.** Mỗi lượt làm việc của một nhân sự AI là một lần chạy `claude -p --agent <tên>` bằng đăng nhập thuê bao. Không API key, không `--bare`, không Codex, không AI chạy cục bộ.
2. **Một tiến trình Node.js duy nhất ghi trạng thái** (sửa điểm yếu #4 của ai-ceo-framework). Agent không bao giờ được ghi trực tiếp vào `data/`.
3. **Phê duyệt là cơ chế chặn thật, không phải lời dặn** (sửa điểm yếu #1): hook `PreToolUse` từ chối hành động rủi ro cho đến khi Chủ tịch bấm duyệt.
4. **Không phụ thuộc npm.** Chỉ dùng Node 24 và thư viện chuẩn; dữ liệu lưu bằng file JSON và JSONL ghi nguyên tử. Không có gì phải cài thêm trên Windows.
5. **Chỉ nghe `127.0.0.1`**, mọi API cần token, kiểm tra `Host` và `Origin` (sửa điểm yếu #9).

### 1.2. Sơ đồ

```
 Chủ tịch (trình duyệt, http://127.0.0.1:4317)
    │  giao mục tiêu, duyệt/từ chối, xem văn phòng 3D
    ▼
┌──────────────────────── app.mjs (một tiến trình Node 24) ─────────────────────────┐
│  backend/   HTTP + SSE, kho dữ liệu (task, approval, event, memory), token        │
│  orchestrator/  CEO lập kế hoạch → hàng đợi phụ thuộc → chạy claude -p → QA       │
│  integration/hook-mapper  chuyển payload hook Claude Code → AgentStatusEvent      │
│  office/ (tệp tĩnh)  văn phòng 3D three.js, nhận sự kiện qua SSE                   │
└──────────────┬───────────────────────────────────────────────▲────────────────────┘
               │ spawn: claude -p --agent sales --session-id <uuid>   │ POST /hook (http hook)
               ▼                                                      │
        Claude Code (thuê bao) ── PreToolUse ──► integration/guard.mjs (command hook)
               │                                  hỏi GET /api/approvals, lỗi thì CHẶN
               ▼
        workspace/<goal-id>/   sản phẩm của từng việc
```

### 1.3. Luồng một mục tiêu
1. Chủ tịch nhập mục tiêu. Backend tạo `Goal`.
2. Orchestrator chạy agent **CEO** một lần. CEO trả về kế hoạch JSON theo `contracts/plan.schema.json`: tối đa 8 việc, mỗi việc gán một phòng ban, có `depends_on` và `done_when`. Kế hoạch sai schema thì yêu cầu CEO làm lại một lần, sau đó báo lỗi.
3. Dispatcher chỉ giao việc khi mọi việc phụ thuộc đã `done`, chạy song song tối đa `MAX_PARALLEL` (mặc định 1, tối đa 2).
4. Mỗi việc: `claude -p --agent <dept> --model <model> --max-turns <n> --output-format stream-json --session-id <uuid>`, thư mục làm việc `workspace/<goal-id>/`, công cụ theo hồ sơ phòng ban. Quá `max_minutes` thì `taskkill /T /F` (sửa điểm yếu #7 và rủi ro dừng tiến trình trên Windows trong `02`).
5. Xong thì chuyển sang `qa_review`. Agent QA chỉ đọc, không thấy hội thoại của người làm, chấm theo `done_when`. Không đạt: trả lại một lần, lần hai thì `failed`. QA không trả kết quả thì việc **vẫn ở `qa_review`**, không tính là đạt (sửa điểm yếu #3).
6. Hành động rủi ro bị `guard.mjs` chặn sẽ tạo `Approval`, việc chuyển sang `waiting_approval`. Chủ tịch duyệt thì Orchestrator chạy tiếp bằng `--resume`, và guard cho phép **đúng một lần** đúng hành động đó (so dấu vân tay `sha256(tool_name + input đã chuẩn hóa)`).
7. Gặp giới hạn hạn mức gói: việc chuyển `rate_limited`, hàng đợi tạm dừng đến giờ reset, **không** tính là thất bại **[xác minh ở L0 cách nhận biết trong stream-json]**.

### 1.4. Tái sử dụng repo nguồn

| Nguồn | Lấy gì | Ai lấy | Cách lấy |
|---|---|---|---|
| ai-ceo-framework (MIT) | `office/server.mjs`, `office/index.html`, `office/claude-settings-hooks.json` | 3D Dev, Integration | Chép rồi sửa: bàn theo agent, thêm trạng thái, three.js lưu cục bộ, bỏ phần máy chủ sang `backend/` |
| ai-ceo-framework | Định dạng phòng ban (agent, model, tools, deny, max_minutes, quality_gate), QA độc lập, `(after: #n)` | Agent Designer, Orchestrator | Giữ ý tưởng, đổi YAML sang JSON (không cần thư viện), viết lại bằng Node.js |
| ai-ceo-framework | `agents/cto, cfo, cmo, cs, cso, hr, legal-agent.md` | Agent Designer | Bản gốc cho hồ sơ phòng ban, dịch và chỉnh |
| agency-agents (MIT) | Các file ở bảng ánh xạ trong `01` §2, `handoff-templates.md` | Agent Designer | Rút gọn thành **skill** trong `.claude/skills/`, chỉ nạp khi cần. Không dùng `install.sh` |
| Paperclip (MIT) | **Chỉ thiết kế**: vòng đời task, bước review rồi approval, trạng thái agent, đánh thức khi có việc | Architect (đã đưa vào `contracts/`) | Không chép mã, không chạy máy chủ |
| my-virtual-office (AGPL) | Không lấy gì | | Loại bỏ |

Mọi phần chép về phải ghi vào `THIRD_PARTY_NOTICES.md` kèm thông báo bản quyền MIT và commit nguồn.

### 1.5. Mười phòng ban (đề xuất, Agent Designer chốt)

| # | Phòng ban | Agent chính | Model chạy | Nguồn hồ sơ |
|---|---|---|---|---|
| 1 | Ban điều hành | `ceo` (+ thư ký) | sonnet | Tự viết, tham khảo `agents-orchestrator.md`, `chief-of-staff.md` |
| 2 | Kinh doanh | `sales` | sonnet | `cso-agent.md` + `sales-*` |
| 3 | Marketing | `marketing` | haiku | `cmo-agent.md` + `marketing-content-creator.md` |
| 4 | Giải pháp AI (BA + kiến trúc giải pháp) | `solutions` | sonnet | `product-manager.md`, `engineering-software-architect.md` |
| 5 | Kỹ thuật (CTO, AI, full-stack, UI/UX, DevOps, automation) | `engineering` | sonnet | `cto-agent.md` + skill kỹ thuật |
| 6 | R&D | `rnd` | sonnet | `research-synthesist.md` |
| 7 | QA và Bảo mật | `qa` (chỉ đọc) | sonnet | `testing-reality-checker.md`, `security-ai-generated-code-auditor.md` |
| 8 | Chăm sóc khách hàng | `customer-success` | haiku | `cs-agent.md` + `customer-success-manager.md` |
| 9 | Tài chính | `finance` | haiku | `cfo-agent.md` + `support-finance-tracker.md` |
| 10 | Nhân sự | `hr` | haiku | Tự viết (file gốc không phù hợp, xem `01`) |

Mặc định không dùng Opus khi chạy để tiết kiệm hạn mức. Chủ tịch có thể đổi model trong file phòng ban.

---

## 2. Bảy vai trò xây dựng

| Vai trò | Model | Giao nộp |
|---|---|---|
| 1. System Architect | Opus | Tài liệu này, `contracts/`, khung repo, thu gọn repo |
| 2. Agent Designer | Sonnet | 10 hồ sơ phòng ban, agent, skill, quyền công cụ từng phòng |
| 3. Agent Orchestrator | Opus | CEO lập kế hoạch, dispatcher theo phụ thuộc, runner `claude -p`, cổng QA, xử lý hạn mức |
| 4. Backend Developer | Sonnet | Máy chủ HTTP/SSE, kho dữ liệu, token, API task/approval/event/memory |
| 5. 3D Developer | Sonnet | Văn phòng 3D: bàn theo từng agent, 9 trạng thái, bảng duyệt, chế độ demo |
| 6. Integration | Sonnet | Hook mapper, guard phê duyệt, `.claude/settings.json`, script khởi động Windows |
| 7. QA & Security | Opus | Kiểm thử E2E trên Windows, rà bảo mật, sửa lỗi, đo và tối ưu hạn mức |

---

## 3. Phase, phụ thuộc và thread

Tối đa **3 cloud thread chạy cùng lúc**. Thread local không tính vào giới hạn này nhưng cần máy Windows của Chủ tịch bật và kết nối.

| Phase | Thread (song song) | Phụ thuộc | Kết thúc khi |
|---|---|---|---|
| **P0** Khung | Cloud: Architect | Chủ tịch duyệt tài liệu này | Đã gộp: `contracts/*.json`, thư mục và `package.json` gốc, `CLAUDE.md`, thu gọn repo (mục 6) |
| | Local L0: chạy thử T1 của `02` §5 | Duyệt | Xác nhận các mục **[xác minh ở L0]**, ghi vào `02` |
| **P1** Nền tảng | Cloud: Backend · Agent Designer · 3D Dev | P0 | Mỗi vai một PR đã gộp, kiểm thử riêng đạt |
| **P2** Ghép nối | Cloud: Orchestrator · Integration | P1 (Backend + Agent Designer) | Chạy được trọn luồng với `claude` giả lập trên cloud |
| | Local L1: Integration thử hooks và guard thật trên Windows | Integration cloud xong | Guard chặn và cho phép đúng; trạng thái hiện trên văn phòng |
| **P3** Kiểm thử | Cloud: QA & Security | P2 | Kiểm thử tự động đạt, rà bảo mật xong |
| | Local L2: QA chạy E2E thật trên Windows | QA cloud xong | Đạt tiêu chí MVP ở mục 5 |

Ghi chú:
- 3D Dev làm P1 bằng luồng sự kiện giả (chế độ `--demo`), nên không phải chờ ai ngoài `contracts/`.
- Mọi kiểm thử trên cloud dùng `claude` **giả lập** (script Node in ra stream-json mẫu), không tiêu hạn mức gói. Chỉ L0, L1, L2 chạy `claude` thật.
- P3: các thread chủ sở hữu đã xong, nên QA được quyền sửa toàn repo, **lần lượt từng PR**, để không có hai bên cùng sửa một file.

---

## 4. Sở hữu file và hợp đồng chung

### 4.1. Bảng sở hữu (không chồng lấn)

| Đường dẫn | Chủ sở hữu | Ghi chú |
|---|---|---|
| `docs/`, `contracts/`, `CLAUDE.md`, `README.md`, `package.json`, `app.mjs`, `.gitignore`, `THIRD_PARTY_NOTICES.md`, `scripts/` | Architect | `package.json` gốc khai sẵn lệnh test cho mọi thư mục, không ai khác sửa |
| `company/` (`departments/*.json`, `roster.json`, `policy/`) | Agent Designer | |
| `.claude/agents/`, `.claude/skills/` | Agent Designer | |
| `orchestrator/` | Orchestrator | Gồm `orchestrator/test/` và `claude` giả lập |
| `backend/` | Backend | Gồm `backend/test/` |
| `office/` | 3D Dev | Chỉ tệp tĩnh: HTML, JS, three.js lưu cục bộ |
| `integration/`, `.claude/settings.json` | Integration | Gồm `integration/windows/start.ps1` và danh sách hành động cần duyệt |
| `tests/` (E2E, bảo mật, báo cáo) | QA & Security | P3 được sửa toàn repo, xem mục 3 |
| `data/`, `workspace/`, `research/` | Không ai commit | Bị `.gitignore`. `data/` chỉ backend ghi lúc chạy |

Quy tắc: thread chỉ sửa thư mục của mình. Cần đổi file của người khác thì nhắn thread đó. Cần đổi `contracts/` thì Architect sửa, và mọi thread bị ảnh hưởng cập nhật theo.

### 4.2. Hợp đồng chung trong `contracts/`

JSON Schema draft 2020-12, kiểm tra bằng một hàm nhỏ tự viết (không thư viện). Architect tạo ở P0.

**`task.schema.json`**
```json
{ "id": "T-20261220-001", "goal_id": "G-20261220-01", "title": "Soạn đề xuất giải pháp chatbot",
  "department": "solutions", "agent": "solutions", "depends_on": ["T-20261220-000"],
  "done_when": "Có file proposal.md đủ 5 mục", "status": "queued",
  "attempts": 0, "session_id": null, "deliverables": ["workspace/G-20261220-01/proposal.md"],
  "qa": { "verdict": null, "notes": null }, "approval_ids": [],
  "created_at": "2026-12-20T10:00:00+07:00", "updated_at": "2026-12-20T10:00:00+07:00" }
```
`status`: `queued`, `blocked`, `running`, `qa_review`, `needs_rework`, `waiting_approval`, `rate_limited`, `done`, `failed`, `cancelled`.

**`agent-status-event.schema.json`**
```json
{ "v": 1, "ts": "2026-12-20T10:01:02+07:00", "agent_id": "sales", "department": "sales",
  "status": "working", "task_id": "T-20261220-001", "session_id": "…",
  "detail": "Đang soạn báo giá", "source": "hook",
  "link": { "kind": "handoff", "from": "ceo", "to": "sales" } }
```
`status` (9 trạng thái văn phòng): `idle`, `working`, `waiting_approval`, `blocked`, `qa_review`, `rate_limited`, `error`, `done`, `offline`. `source`: `hook`, `orchestrator`, `demo`. `link` không bắt buộc, dùng cho hoạt cảnh phong bì.

**`approval.schema.json`**
```json
{ "id": "A-20261220-001", "task_id": "T-20261220-001", "agent_id": "engineering",
  "action": { "tool_name": "Bash", "summary": "git push origin main", "fingerprint": "sha256:…" },
  "reason": "Đẩy mã lên GitHub", "status": "pending", "single_use": true,
  "requested_at": "…", "decided_at": null, "decided_by": null, "consumed_at": null }
```
`status`: `pending`, `approved`, `rejected`, `consumed`, `expired`.

Thêm: `plan.schema.json` (kế hoạch CEO trả về), `department.schema.json` (file phòng ban), `interfaces.md` (chữ ký hàm giữa các module, ví dụ `mapHook(payload, sessionIndex) → AgentStatusEvent[]` của Integration, `store.createApproval()` của Backend, các route HTTP).

---

## 5. MVP

**Đạt MVP khi, trên máy Windows của Chủ tịch tại `E:\AI_AGENT`:**
1. Chạy `integration\windows\start.ps1` (hoặc `npm start`) mở văn phòng 3D tại `http://127.0.0.1:4317`, thấy bàn của 10 phòng ban.
2. Nhập một mục tiêu mẫu, ví dụ "Lập đề xuất và báo giá chatbot CSKH cho một công ty bán lẻ". CEO chia thành 3 đến 6 việc cho ít nhất 3 phòng, có phụ thuộc.
3. Các việc chạy đúng thứ tự phụ thuộc, sản phẩm nằm trong `workspace\<goal-id>\`, mỗi việc có kết luận QA.
4. Ít nhất một hành động rủi ro bị chặn, hiện trong bảng duyệt; chỉ chạy tiếp sau khi Chủ tịch bấm duyệt; bấm từ chối thì không chạy.
5. Văn phòng đổi trạng thái theo đúng agent đang làm, có phong bì khi giao việc.
6. Tắt máy chủ giữa chừng rồi mở lại: hàng đợi tiếp tục, không mất việc.
7. Toàn bộ trên thuê bao, không có lần gọi nào dùng API key.

**Ngoài MVP:** chạy theo lịch, gửi email hoặc kết nối dịch vụ thật bên ngoài, nhiều công ty, đồ họa 3D cầu kỳ, Paperclip, cho người khác dùng hệ thống.

---

## 6. Ràng buộc và chiến lược hạn mức

### 6.1. Ràng buộc cứng
- 100% Claude Code; không API trả phí, không Codex, không AI cục bộ, không mua thêm credit. Đề nghị Chủ tịch **tắt usage credits / extra usage** trong tài khoản để không thể phát sinh phí.
- `claude -p` bằng thuê bao vẫn trừ vào hạn mức gói ([nguồn](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)). Hạn mức gói dành cho dùng cá nhân thông thường: hệ thống này chỉ phục vụ Chủ tịch. Nếu sau này bán hoặc mở cho người khác dùng thì phải chuyển sang API key ([nguồn](https://code.claude.com/docs/en/legal-and-compliance)), nằm ngoài phạm vi.
- Không dùng `--bare`, không dùng `dangerouslySkipPermissions`. Windows không có sandbox, nên quyền công cụ theo danh sách cho phép từng phòng cộng với guard.

### 6.2. Hai nguồn hạn mức và cách dùng
| Nguồn | Dùng cho | Cách tiết kiệm |
|---|---|---|
| Ưu đãi cloud $100 | Thread xây dựng trên cloud (P0 đến P3) | Sonnet cho 4 vai; Opus chỉ cho Architect, Orchestrator, QA. Mỗi thread đọc `CLAUDE.md` và `contracts/` thay vì đọc lại nghiên cứu. Không dùng subagent. Kiểm thử bằng `claude` giả lập, chỉ chạy lại bài lỗi. Mỗi vai một PR gọn |
| Hạn mức gói thuê bao | Thread local L0 đến L2 và hệ thống khi chạy thật | Haiku/Sonnet cho phòng ban, `--max-turns` và `max_minutes` cho từng phòng, `MAX_PARALLEL=1` mặc định, chỉ gọi Claude khi có việc, tạm dừng khi chạm giới hạn |

Nếu ưu đãi hết giữa chừng: mọi việc đã nằm trên GitHub, các phase còn lại chạy tiếp bằng thread local trên thuê bao, không mua thêm. Tôi không đọc được số dư ưu đãi; Chủ tịch xem trong trang cài đặt tài khoản.

---

## 7. Thu gọn repo

Hiện trạng: `research/` khoảng 380 MB (Paperclip 314 MB, my-virtual-office 59 MB), lịch sử git nén 121 MB, chỉ có 1 commit. Xóa thư mục bằng commit thường **không** làm repo nhẹ đi vì dữ liệu vẫn nằm trong lịch sử.

Kế hoạch (Architect làm ở P0, **bước 4 cần Chủ tịch đồng ý riêng** vì không hoàn tác được):
1. Viết `docs/nguon-tham-khao.md` ghi 4 repo và commit đã ghim (bảng đầu `01`), cùng `scripts/fetch-research.ps1` (và bản `.sh` cho cloud) để tải lại đúng commit đó vào `research/` khi cần. Cả 4 repo đều công khai nên không mất gì.
2. Thêm `research/` vào `.gitignore`. Phần nào cần dùng thì chủ sở hữu chép vào thư mục của mình kèm ghi chú bản quyền.
3. Tạo commit gốc mới chỉ có `docs/` và khung dự án, trên nhánh tạm, kiểm tra trước.
4. Đẩy đè `main` bằng commit gốc mới (`git push --force-with-lease`). Repo còn dưới 1 MB.
5. **Trên máy `E:\AI_AGENT` trước khi đồng bộ:** đổi tên `E:\AI_AGENT\research` thành `E:\AI_AGENT_research_backup` (hoặc chấp nhận tải lại bằng script), vì `git reset --hard origin/main` sẽ xóa các file `research\` từng được theo dõi. Sau đó `git fetch` rồi `git reset --hard origin/main`, chép lại `research\` vào chỗ cũ (đã bị bỏ qua nên git không đụng tới).

Nếu Chủ tịch không muốn đẩy đè lịch sử: chỉ làm bước 1 đến 2. Repo vẫn chạy bình thường, chỉ có lần clone đầu nặng 121 MB.

---

## 8. Việc Chủ tịch cần duyệt
1. Kiến trúc mục 1 và danh sách 10 phòng ban (Agent Designer có thể chỉnh tên và cách gộp).
2. Phase và thread ở mục 3, gồm 3 thread local cần máy Windows bật.
3. Tiêu chí MVP ở mục 5.
4. Thu gọn repo: có đẩy đè lịch sử (bước 4 mục 7) hay chỉ bỏ theo dõi `research/`.
