# Giao diện giữa các module

Chủ sở hữu: Architect. Mọi thread lập trình theo đúng file này. Muốn đổi thì nhắn Architect (qua coordinator); không tự sửa.

Quy ước chung:
- Node ≥ 22 (máy Chủ tịch: Node 24), ES modules `.mjs`, **không phụ thuộc npm**. Kiểm thử: `node:test`, file `*.test.mjs` trong thư mục của mình.
- Thời gian: chuỗi ISO 8601 có múi giờ. Đường dẫn: dùng `node:path`, không ghép chuỗi `/`.
- Dữ liệu qua ranh giới module phải đúng schema trong `contracts/`. Kiểm tra bằng `check()` / `assertValid()` của `contracts/index.mjs`.
- Mẫu dữ liệu hợp lệ cho kiểm thử: `contracts/examples.json`.

## 1. Backend (`backend/index.mjs`)

```js
export async function createBackend({ root, dataDir, officeDir, host, port, demo, mapHook })
  // -> { store, bus, token, agentToken, port, start(), stop() }
```
- `token` (**token Chủ tịch**): chuỗi ngẫu nhiên 32 byte hex, tạo lần đầu và lưu `data/token` (giữ qua các lần chạy). Chỉ trình duyệt của Chủ tịch dùng.
- `agentToken` (**token agent**, quyết định 2026-12-20 sau F-02): ngẫu nhiên 32 byte hex mỗi lần khởi động, chỉ giữ trong bộ nhớ, không ghi đĩa, không in ra. Orchestrator đưa vào `COMPANY_TOKEN` của tiến trình con. Agent không bao giờ được thấy token Chủ tịch.
- `demo: true`: phát sự kiện giả định kỳ để xem văn phòng, không cần orchestrator.
- `mapHook`: hàm của Integration (mục 3), có thể là `null`.

### 1.1. `store` (một tiến trình ghi duy nhất, ghi file nguyên tử: ghi file tạm rồi `rename`)
| Hàm | Trả về | Ghi chú |
|---|---|---|
| `createGoal(text)` | Goal | status `new`, phát `goal` |
| `getGoal(id)`, `listGoals()` | Goal / Goal[] | |
| `updateGoal(id, patch)` | Goal | kiểm schema, phát `goal` |
| `createTask(fields)` | Task | tự cấp `id`, `created_at`, giá trị mặc định; phát `task` |
| `getTask(id)`, `listTasks({ goal_id?, status? })` | Task / Task[] | |
| `updateTask(id, patch)` | Task | kiểm schema, phát `task` |
| `createApproval({ task_id, agent_id, session_id, tool_name, tool_input, reason })` | Approval | tính `fingerprint`, `summary`; trùng fingerprint đang `pending` thì trả cái cũ; phát `approval` |
| `getApproval(id)`, `listApprovals({ status? })` | Approval / Approval[] | |
| `decideApproval(id, 'approve' \| 'reject', by)` | Approval | chỉ từ `pending`; phát `approval` |
| `consumeApproval({ session_id, fingerprint })` | Approval \| null | tìm `approved` khớp fingerprint (và session nếu có), đổi sang `consumed`, nguyên tử |
| `expireApproval(id)` | Approval | chỉ từ `pending` hoặc `approved` sang `expired` (phê duyệt thừa khi việc kết thúc); phát `approval` |
| `registerSession(session_id, { agent_id, department, task_id })` | void | orchestrator gọi trước khi spawn |
| `lookupSession(session_id)` | `{ agent_id, department, task_id }` \| null | |
| `getMemory(agent_id)` | string | ghi chú tích lũy của agent, tối đa 8 KB (cắt phần cũ) |
| `appendMemory(agent_id, note)` | void | |
| `getRoster()` | Roster | đọc `company/roster.json`; không có thì roster mặc định 1 agent `ceo` |
| `getDepartment(id)`, `listDepartments()` | Department / Department[] | đọc `company/departments/*.json`, kiểm schema |

Lưu trữ: `data/goals.json`, `data/tasks.json`, `data/approvals.json`, `data/sessions.json`, `data/memory/<agent_id>.md`, `data/events.jsonl` (nhật ký mọi sự kiện, chỉ ghi nối).

### 1.2. `bus`
```js
bus.publish(type, payload)   // type: 'goal' | 'task' | 'approval' | 'status'
bus.subscribe(fn)            // fn({ type, payload, ts }) ; trả về hàm hủy
```
`status` mang AgentStatusEvent và được backend kiểm schema trước khi phát. Backend giữ trạng thái mới nhất của mỗi agent để gửi lại cho trình duyệt mới kết nối.

### 1.3. HTTP (chỉ `127.0.0.1`)
Xác thực: header `Authorization: Bearer <token>` hoặc tham số `?token=` (cho EventSource). **Phân quyền theo token:** `agentToken` chỉ được gọi `POST /hook` và `POST /api/guard/check` (mọi route khác trả 403). Token Chủ tịch được gọi mọi route, gồm cả hai route trên. Thân JSON phải là object thường, nếu không trả 400. Tệp tĩnh có thêm header `Referrer-Policy: no-referrer` và `Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'`. Từ chối nếu `Host` không phải `127.0.0.1:<port>` / `localhost:<port>`, hoặc có `Origin` khác chính máy chủ.

| Route | Token | Mô tả |
|---|---|---|
| `GET /` và tệp tĩnh trong `office/` | không | văn phòng 3D |
| `GET /api/health` | không | `{ ok: true }` |
| `GET /api/roster` | có | Roster |
| `GET /api/state` | có | `{ roster, agents: {agent_id: AgentStatusEvent}, goals, tasks, approvals }` |
| `POST /api/goals` `{ text }` | có | tạo Goal |
| `GET /api/goals`, `GET /api/tasks?goal_id=` | có | |
| `GET /api/approvals?status=` | có | |
| `POST /api/approvals/:id/decision` `{ decision: "approve"\|"reject" }` | có | Chủ tịch quyết định |
| `POST /api/guard/check` `{ session_id, tool_name, tool_input, reason? }` | có | xem mục 3.2. Trả `{ decision: "allow"\|"deny", approval_id, reason }` |
| `GET /api/events` | có | SSE. Sự kiện `goal`, `task`, `approval`, `status`; `data` là JSON đúng schema |
| `POST /hook` | có | payload hook của Claude Code → `mapHook` → phát `status`. Luôn trả `200 {}` nhanh |

## 2. Orchestrator (`orchestrator/index.mjs`)

```js
export function createOrchestrator({ root, store, bus, token, port, config })
  // token ở đây là agentToken của backend (app.mjs truyền), KHÔNG phải token Chủ tịch
  // -> { start(), stop() }
```
- Nghe `bus` sự kiện `goal` (status `new`) và `approval` (đổi sang `approved`/`rejected`).
- `config` mặc định: `{ maxParallel: 1, claudeBin: process.env.CLAUDE_BIN || 'claude', ceoAgent: 'ceo', qaAgent: 'qa' }`.
- Chạy mỗi việc:
  `claude -p <prompt> --agent <dept.agent> --model <dept.model> --max-turns <dept.max_turns> --output-format stream-json --verbose --session-id <uuid> --allowedTools <dept.tools> --disallowedTools <dept.deny>`
  với `cwd = workspace/<goal_id>/`, biến môi trường thêm `COMPANY_TOKEN`, `COMPANY_PORT`, `COMPANY_TASK_ID`, `COMPANY_ROOT` (thư mục gốc dự án). Không bao giờ dùng `--bare` hay `--dangerously-skip-permissions`. Cờ chính xác được xác minh ở L0.
- **Nạp settings** (chốt sau L0 trên Windows, 2026-12-20): khi `cwd` là `workspace/<goal_id>/`, Claude Code **không** tự nạp `.claude/settings.json` ở thư mục gốc, và `$CLAUDE_PROJECT_DIR` trỏ vào workspace. Vì vậy luôn truyền `--setting-sources project --settings <đường dẫn tuyệt đối COMPANY_ROOT>/.claude/settings.json --strict-mcp-config`, cùng env `COMPANY_ROOT=<thư mục gốc tuyệt đối>`. Bỏ cờ `settingsMode`.
- **Môi trường của tiến trình con:** xóa mọi biến bắt đầu bằng `CLAUDE` hoặc `ANTHROPIC` (trừ những biến orchestrator tự đặt có tiền tố `COMPANY_`), để không lộ phiên cha hay vô tình dùng API key.
- **Đường dẫn sản phẩm:** prompt ghi đường dẫn tuyệt đối của workspace và của sản phẩm việc phụ thuộc.
- **Hạn mức:** stream-json có dòng `{"type":"rate_limit_event","rate_limit_info":{"status","resetsAt","rateLimitType"}}`; `resetsAt` là giây Unix. Coi `status` khác `"allowed"` là bị giới hạn, dùng `resetsAt` cho `resume_at`. Giá trị khi bị giới hạn chưa thấy thực tế: giữ thêm nhận biết theo chuỗi lỗi.
- **Dấu vết guard** (F-08): mỗi lần chạy, guard (Integration) tạo file rỗng `data/guard-seen/<session_id>` nếu chưa có (đồng bộ, không gọi mạng). Lượt chạy có dùng công cụ (backend nhận `PostToolUse` của session đó) mà không có file này thì task `failed` với lỗi "guard không chạy".
- **Phát hiện guard không chạy:** lượt chạy kết thúc mà backend không nhận sự kiện hook nào của `session_id` đó thì task `failed` với lỗi "hook không chạy, dừng để an toàn" (không bao giờ coi là thành công).
- Hết `max_minutes`: Windows `taskkill /PID <pid> /T /F`, nơi khác `kill` nhóm tiến trình.
- Phát `status` với `source: "orchestrator"` khi giao việc (`link.kind = "handoff"`), khi QA, khi lỗi, khi `rate_limited`.
- Khi khởi động lại: việc `running` được đưa về `queued` (chưa có kết quả thì chạy lại).
- Kiểm thử trên cloud bằng `claude` giả lập (`CLAUDE_BIN=node orchestrator/test/fake-claude.mjs`).

## 3. Integration (`integration/`)

### 3.1. `integration/hook-mapper.mjs`
```js
export function mapHook(payload, { lookupSession, getTask }) // -> AgentStatusEvent[]
```
Hàm thuần, không I/O. Dùng `payload.session_id` → `lookupSession` để biết agent và task; nếu không có thì dùng `payload.agent_type`; vẫn không có thì `agent_id: "ceo"`. Ánh xạ các sự kiện `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PermissionRequest`, `PermissionDenied`, `SubagentStart`, `SubagentStop`, `Stop`, `StopFailure` sang 9 trạng thái. Theo dõi bằng `agent_id`, không theo phòng (sửa điểm yếu #6). Task của session đang `waiting_approval` (tra bằng `getTask`) thì bỏ qua `PreToolUse`, `PostToolUse`, `Stop` để bàn giữ trạng thái chờ duyệt. Backend phải truyền `getTask: store.getTask` vào ctx.

### 3.2. `integration/guard.mjs` (hook `PreToolUse` kiểu `command`, thiết kế danh sách cho phép từ #22)
Đọc payload hook từ stdin. Quy tắc nằm trong `integration/risky-actions.json`. Kết quả là `pass` (cho qua, không in gì), `block` (chặn luôn), hoặc `ask` (hỏi `POST /api/guard/check`: khớp phê duyệt đã duyệt thì `allow` và tiêu phê duyệt; không thì tạo Approval và `deny` "Đang chờ Chủ tịch duyệt (A-…)"). Riêng `git push` (L5): nếu cùng việc đã có Approval push cùng đích (remote + nhánh) đang `pending` hoặc `approved` chưa dùng, máy chủ không tạo Approval mới mà `deny` kèm `approval_id` cũ, để mỗi lần push chỉ hỏi duyệt một lần.

**Mọi phiên có `COMPANY_TOKEN`:**
- Ghi ngoài `workspace/` của thư mục gốc dự án: `block`. Đoạn đường dẫn kết thúc bằng dấu chấm hoặc dấu cách: `block`.
- Đích Write/Edit được giải liên kết (`realpathSync.native` của thư mục cha gần nhất đang tồn tại) trước khi so vùng.
- Lần đầu chạy trong mỗi phiên: tạo `data/guard-seen/<session_id>`.
- Máy chủ không trả lời, lỗi, hết 3 giây: `block` (fail closed).

**Thêm khi có `COMPANY_TASK_ID` (agent làm việc, kể cả `plan:<goal_id>` của CEO):**
- Chỉ được ghi trong `cwd` của lượt chạy (`workspace/<goal_id>/`).
- Lệnh shell: mỗi đoạn (tách theo `&&`, `||`, `;`, `|`, `&`, xuống dòng) phải khớp `scoped_allow` (test, chạy file trong workspace, `npm test|ci|run`, `git status|diff|add|commit|log|init`, `ls`, `cat`, `mkdir`, `echo`…), nếu không thì `ask`. Luôn `block`: đổi thư mục (`cd`, `pushd`, `Set-Location`…), mã nội tuyến (`node -e`, `python -c`, `powershell -c`, `bash -c`, `cmd /c`…), tạo liên kết. Token đường dẫn có `~`, `$`, `%`, `$env:`, `${` coi là ngoài workspace. Kiểm đường dẫn với mọi lệnh.
- Các mẫu rủi ro trong `shell_patterns` (git push, xóa hàng loạt, publish, gửi dữ liệu mạng…) và công cụ `mcp__*` có từ send/post/publish/create/delete: `ask`.
- Đọc (Read/Grep/Glob) ngoài thư mục gốc dự án hoặc trong `data/`: `block`. Công cụ `Agent`, `Task`: `block`.

Phiên không có `COMPANY_TOKEN` (Chủ tịch dùng Claude Code tương tác): guard không can thiệp.
Trả kết quả theo định dạng hook của Claude Code: JSON `hookSpecificOutput.permissionDecision` (`allow`/`deny`) kèm `permissionDecisionReason`.

### 3.3. `.claude/settings.json`
Do Integration tạo: hook `http` gửi `POST /hook` (header `Authorization: Bearer $COMPANY_TOKEN`), hook `command` cho `PreToolUse`:
`[ -z "$COMPANY_TOKEN" ] && exit 0; node "$COMPANY_ROOT/integration/guard.mjs" || exit 2`
nghĩa là: phiên tương tác (không có `COMPANY_TOKEN`) không bị can thiệp; có token mà thiếu `COMPANY_ROOT` thì bị chặn; agent của công ty mà guard không chạy được (không tìm thấy file, node lỗi) thì **chặn** (exit 2). Không dùng `$CLAUDE_PROJECT_DIR` (L0: trỏ vào workspace, gây cho qua nhầm). Không có `permissions.deny` trong file (L1: mẫu tương đối không có hiệu lực khi nạp bằng `--settings`). Orchestrator truyền bản tuyệt đối qua `--disallowedTools`: `Write(//<root posix, ví dụ //e/AI_AGENT>/data/**)`, `Edit(...)`, `Read(...)`, cùng `Agent`, `Task` (L1: dạng `//e/<path>/...` có hiệu lực). Không chặn `.claude/**` để Chủ tịch và các thread xây dựng vẫn sửa được agent, skill; agent của công ty đã bị guard chặn ghi vào `.claude/`.

Cổng: cố định 4317 cho MVP. Đổi cổng thì phải đổi cả `COMPANY_PORT` và URL trong `.claude/settings.json`.

## 4. Agent Designer (`company/`, `.claude/agents/`, `.claude/skills/`)
- `company/departments/<id>.json` đúng `department.schema.json`; `company/roster.json` đúng `roster.schema.json`.
- `.claude/agents/<agent>.md`: frontmatter `name`, `description`, `model`, `tools`, `memory: project`; thân bằng tiếng Việt, gọn (dưới 4 KB).
- Agent `ceo` phải trả về **chỉ JSON** đúng `plan.schema.json`. Agent `qa` chỉ đọc, trả về JSON `{ "verdict": "pass"|"fail", "notes": "…" }`.
- Kiểm thử trong `company/test/`: mọi file JSON đúng schema, mỗi `agent` có file `.md` tương ứng, mỗi phòng có trong roster.

## 5. Office (`office/`)
- Chỉ tệp tĩnh. `office/index.html` đọc `token` từ `?token=` (lưu `sessionStorage`), gọi `GET /api/state`, rồi nghe `GET /api/events?token=…`.
- Vẽ bàn theo `roster.agents[].desk`, 9 trạng thái với màu và nhãn tiếng Việt, phong bì khi có `link`.
- Bảng duyệt: danh sách Approval `pending`, nút Duyệt / Từ chối gọi `POST /api/approvals/:id/decision`.
- Ô nhập mục tiêu gọi `POST /api/goals`; danh sách việc theo mục tiêu.
- three.js lưu cục bộ trong `office/vendor/` kèm giấy phép, không tải từ CDN.
