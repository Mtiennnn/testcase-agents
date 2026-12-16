# Test-case generation agents (Claude Code)

Bộ subagent giúp Claude **sinh test case có Steps + Expected rõ ràng, ít "linh tinh", có kiểm chứng và có người duyệt**.
A Claude Code project: 4 subagents + 1 orchestrating skill + a deterministic validator.

## Vì sao prompt đơn lẻ hay ra nhiều rác? / Why a single prompt gives noise
Claude được yêu cầu "viết test case" ngay từ spec → nó viết thừa, lặp, bịa expected result. Bộ này tách việc:

| Bước | Agent | Làm gì | Người duyệt (HIL) |
|---|---|---|---|
| 1 | `requirement-analyst` | Tách spec thành REQ nhỏ, rà 8 góc nhìn, chấm rủi ro, liệt kê **câu hỏi còn thiếu** (không tự bịa) | ✅ Gate 1: trả lời câu hỏi, duyệt REQ |
| 2 | `test-designer` | Chọn *cần test gì* (EP/BVA/bảng quyết định…) và **số lượng TC tối thiểu** theo mức rủi ro, ghi rõ phần không test | ✅ Gate 2: duyệt phạm vi/số lượng |
| 3 | `testcase-writer` | Viết TC theo format cố định, phân loại Smoke/Regression và Auto/Manual/Later (song song nếu spec lớn) | |
| 4 | `testcase-reviewer` | Người kiểm tra **độc lập**: chạy validator + soi trùng lặp, expected mơ hồ/bịa, thiếu coverage → PASS/FAIL, loop ≤ 3 vòng | |
| 5 | (orchestrator) | Xuất `testcases.csv` | ✅ Gate 3: chốt cuối |
| 6 | `playwright-writer` (`/gen-playwright`, tuỳ chọn) | Sinh Playwright TypeScript cho TC `Auto` + kiểm tra truy vết | |

Kiểm chứng 2 lớp: **script** `scripts/validate_testcases.ts` (đủ trường, trace REQ→COND→TC, trùng lặp, expected mơ hồ, coverage) + **reviewer agent** (ngữ nghĩa).

## Cài đặt / Setup
1. Cài [Claude Code](https://docs.claude.com/en/docs/claude-code), cần Node.js 20+; chạy `npm install` một lần ở thư mục gốc (cài `tsx`, `typescript` để chạy script TypeScript).
2. Copy cả thư mục này (hoặc chỉ `.claude/`, `templates/`, `scripts/`, `CLAUDE.md`, `package.json`, `tsconfig.json`) vào repo của bạn, rồi `cd` vào đó và chạy `claude`.

## Dùng / Usage
```
/gen-testcases docs/login-spec.md
/gen-testcases docs/big-spec.md --parallel     # nhiều writer chạy song song
```
Hoặc dán thẳng spec / user story sau lệnh. Claude sẽ dừng ở 3 gate để hỏi bạn. Kết quả: `runs/<slug>/` gồm
`01-requirements.md`, `02-test-design.md`, `03-testcases.md`, `04-review-round*.md`, `testcases.csv`, `rtm.csv` (mở bằng Excel / import Jira, TestRail).

Bạn có thể **tự sửa file** `01`/`02` giữa các gate rồi bảo "tiếp tục".

## Mẹo để kết quả tốt / Tips
- Đưa spec càng cụ thể càng tốt (message lỗi, giới hạn, role). Cái gì thiếu, agent sẽ hỏi — hãy trả lời thay vì để nó đoán.
- Muốn đổi cột/format: sửa `templates/testcase-format.md` **và** `scripts/validate_testcases.ts` (hai nơi phải khớp).
- Muốn ít/nhiều TC hơn: nói ở Gate 2 ("giảm còn ~20 TC", "thêm negative cho thanh toán").
- Ngôn ngữ đầu ra: dòng `OUTPUT_LANGUAGE` trong `CLAUDE.md` (mặc định Vietnamese). Tên trường, mã ID, giá trị enum giữ tiếng Anh; câu trích spec và text giao diện trong "ngoặc kép" giữ nguyên văn.

## Thử nhanh validator
```
cd examples/sample-run
npx tsx ../../scripts/validate_testcases.ts --input 00-input.md --reqs 01-requirements.md --design 02-test-design.md --tc 03-testcases.md
```

Ví dụ mẫu còn câu hỏi mở (`[TBD]`) nên có warning: đó là chủ ý.

## Chạy test cho validator
```
npm test
```

## Đọc thiết kế Figma
Dán link Figma **từng frame** (chuột phải frame → *Copy link to selection*) vào spec:
```markdown
Figma:
- Màn đăng nhập: https://www.figma.com/design/<fileKey>/...?node-id=12-34
- Màn bị khoá:   https://www.figma.com/design/<fileKey>/...?node-id=12-56
```
Cần kết nối Figma (desktop app: **Connect Figma**; terminal: `claude mcp add --transport http figma https://mcp.figma.com/mcp`
rồi `/mcp` để đăng nhập). Bước 0b của `/gen-testcases` đọc mỗi frame **một lần**, lưu `runs/<slug>/figma/<node>.md` + `.png`
(text giao diện nguyên văn, control, trạng thái) và chép phần text vào `00-input.md`, nên text trên thiết kế được
kiểm tra như text trong spec. Lần chạy sau dùng lại bản lưu (Figma giới hạn số lượt gọi, nhất là gói Starter / ghế View).
Figma chỉ cho biết giao diện; quy tắc nghiệp vụ (giới hạn, thời gian, phân quyền) vẫn phải nằm trong spec.

**Chỉ test UI:** `/gen-testcases specs/<module>/spec.md --ui-only` (spec có thể chỉ gồm link Figma). Sinh TC cho text
nguyên văn, phần tử và thứ tự, loại control, trạng thái được vẽ (lỗi, disabled, loading, trống), điều hướng, responsive.
Các nhóm khác ghi vào `## Not Tested` với lý do "UI-only run"; agent không hỏi quy tắc nghiệp vụ.

## Sinh Playwright TypeScript / Automation
Sau khi chốt test case ở Gate 3:
```
/gen-playwright <slug> D:/projects/my-playwright-app
```
Agent `playwright-writer` đọc `playwright.config.ts`, page object, fixture có sẵn của dự án, rồi sinh
`<testDir>/generated/<slug>/*.spec.ts` (mỗi REQ một file, **1 TC = 1 `test()`**, tiêu đề bắt đầu bằng `TC-xxx`, tag `@smoke/@regression/@p1`).

| TC | Sinh ra |
|---|---|
| `Auto` + `Level: UI` | `test()` dùng `page` |
| `Auto` + `Level: API` | `test()` dùng `request` (không mở trình duyệt) |
| `Later` | `test.fixme()` ghi rõ đang chờ câu hỏi nào |
| `Manual`, `Unit` | không sinh, liệt kê trong báo cáo |

Những gì spec không có (endpoint, cách seed user, test clock, selector chưa xác nhận) nằm trong `helpers.ts`
dưới dạng hàm `throw new Error('TODO: ...')`: test **fail rõ ràng** cho tới khi bạn cài đặt, không bao giờ pass giả.
Kiểm tra truy vết TC ↔ test (thiếu, thừa, trùng, `test.only`, `waitForTimeout`, `expect(true)`):
```
npx tsx scripts/check_playwright_trace.ts --tc runs/<slug>/03-testcases.md --specs <thư mục spec>
```
Ví dụ đầy đủ: `examples/sample-run/playwright/`.

## Bao phủ 6 nhóm / Coverage groups
`templates/baseline-checklist.md` liệt kê các yêu cầu ngầm định (spec hay bỏ sót): required/format, XSS, SQLi,
phân quyền, lộ dữ liệu, mất mạng, timeout, double-click, UI feedback/masking/responsive. Analyst chọn dòng nào
áp dụng (người duyệt ở Gate 1). Validator cảnh báo nếu nhóm Happy / Negative / Boundary / UI / Security / Network
không có TC và không có lý do trong `## Not Tested`. Message lỗi cụ thể vẫn là `[TBD]` cho tới khi được trả lời.

## Giới hạn
- Validator chỉ so được câu chữ: nó không biết một REQ có diễn đạt đúng ý spec hay không (việc của reviewer và người duyệt).
- Kiểm tra "rule chưa được trích" chỉ áp dụng cho dòng đánh số hoặc gạch đầu dòng trong spec.
- Coverage 100% nghĩa là mọi điều **đã viết ra** đều có TC, không phải không còn lỗi.

## Nâng cấp từ bản cũ
- Format bắt buộc `Risk` (REQ) và `Suite`, `Automation`, `Level` (TC). `Automation note` chỉ bắt buộc với Manual/Later.
- Type mới: `UI`, `Network` (`Usability` vẫn được chấp nhận). `Source: Baseline BL-xxx` cho yêu cầu ngầm định.
- Validator cảnh báo TC tham chiếu TC khác (không độc lập) và Test data không ở dạng `key=value`.
