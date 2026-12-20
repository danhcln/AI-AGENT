# Thông báo bên thứ ba

Các phần chép hoặc chỉnh sửa từ dự án nguồn mở được liệt kê ở đây, kèm thông báo bản quyền gốc. Danh sách được cập nhật mỗi khi một vai chép mã vào repo.

| Phần trong repo | Nguồn | Commit | Giấy phép |
|---|---|---|---|
| `.claude/skills/handoff/SKILL.md` | agency-agents `strategy/coordination/handoff-templates.md` (rút gọn, dịch, viết lại) | `dca2ec4dfad654e7e0b355786aa79566ecdeb7d1` | MIT |
| `office/vendor/three.core.js`, `office/vendor/three.module.js` | three.js (gói npm `three`), không chỉnh sửa | phiên bản 0.187.0 | MIT |
| `integration/hook-mapper.mjs`, `.claude/settings.json` (danh sách sự kiện hook) | ai-ceo-framework `office/server.mjs` (hàm `onHook`), `office/claude-settings-hooks.json`: tham khảo cách ánh xạ, viết lại | `f8c32d3601e44741ab8a1e5d2c7585c3d2496042` | MIT |
| `.claude/skills/evidence-check/SKILL.md` | agency-agents `testing/testing-reality-checker.md` (tham khảo ý, viết lại) | `dca2ec4dfad654e7e0b355786aa79566ecdeb7d1` | MIT |
| `office/js/engine/*.js` (P4, sinh bằng `scripts/port-engine.mjs`; `layout.js`, `build.js`, `scene.js`, `avatar.js`, `materials.js` đã sửa cho AI Solutions: 10 phòng ban, phòng Chủ tịch, CEO, phòng họp) | Hermes Virtual Office `src/lib/office/*.ts` (bỏ kiểu TypeScript, đổi import) | `1d23350d7df734b551bea52167d02aeaf23158e2` | MIT |
| `office/vendor/addons/` (`OrbitControls.js`, `CSS2DRenderer.js`, `RoundedBoxGeometry.js`) | three.js `examples/jsm`, chỉ đổi đường import `three` | phiên bản 0.187.0 | MIT |
| Giao diện giao việc, xem lượt chạy, quản lý đội trong `office/` (P4) | Agent Office `src/components/NewTask.tsx`, `ExecutionInspector.tsx`, `src/views/Team.tsx`, `src/index.css`: tham khảo luồng và bố cục, viết lại bằng JS thuần | `228080bc0a8786b19e3eceebf416e2ceb02b3a16` | MIT |

## Văn bản giấy phép

### ai-ceo-framework (MIT)
Copyright (c) JoinClass LLC. Văn bản đầy đủ: https://github.com/JOINCLASS/ai-ceo-framework/blob/f8c32d3601e44741ab8a1e5d2c7585c3d2496042/LICENSE

### agency-agents (MIT)
Văn bản đầy đủ: https://github.com/msitarzewski/agency-agents/blob/dca2ec4dfad654e7e0b355786aa79566ecdeb7d1/LICENSE

### three.js (MIT)
Copyright © 2010-2026 three.js authors. Văn bản đầy đủ: `office/vendor/LICENSE-three`.

### Hermes Virtual Office (MIT)
Copyright (c) 2026 Hermes Virtual Office Contributors. Văn bản đầy đủ: https://github.com/JuniorXcoder/hermes-virtual-office/blob/1d23350d7df734b551bea52167d02aeaf23158e2/LICENSE

### Agent Office (MIT)
Copyright (c) 2026 Agent Office contributors. Văn bản đầy đủ: https://github.com/Munizada/agent-office/blob/228080bc0a8786b19e3eceebf416e2ceb02b3a16/LICENSE
