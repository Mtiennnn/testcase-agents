# Test-case agents cho Claude Code

Bộ agent giúp Claude Code **sinh test case từ spec**: có Steps và Expected rõ ràng, ít trùng lặp, không bịa
message lỗi, truy vết được từ yêu cầu tới từng test case, và có người duyệt ở các bước quan trọng.
Tuỳ chọn: biến các test case tự động hoá được thành test Playwright TypeScript.

Gồm 5 subagent, 2 skill (`/gen-testcases`, `/gen-playwright`) và 2 script kiểm tra không dùng AI.

## Cách hoạt động

Hỏi thẳng "viết test case" thì thường ra nhiều case thừa, lặp, và expected bịa. Bộ này chia việc thành từng bước,
mỗi bước một agent, xen giữa là các điểm dừng để bạn duyệt (gate):

| Bước | Agent | Làm gì | Bạn duyệt |
|---|---|---|---|
| 1 | `requirement-analyst` | Tách spec thành REQ nhỏ, chấm rủi ro, liệt kê câu hỏi còn thiếu (không tự đoán) | Gate 1: trả lời câu hỏi, duyệt REQ |
| 2 | `test-designer` | Chọn cần test gì (EP, BVA, bảng quyết định...) và số TC tối thiểu theo rủi ro; ghi rõ phần không test | Gate 2: duyệt phạm vi và số lượng |
| 3 | `testcase-writer` | Viết TC theo format cố định; phân loại Smoke/Regression và Auto/Manual/Later | |
| 4 | `testcase-reviewer` | Kiểm tra độc lập: chạy validator, tìm trùng lặp, expected mơ hồ hoặc bịa, thiếu coverage. Tối đa 3 vòng sửa | |
| 5 | (skill điều phối) | Xuất `testcases.csv` và `rtm.csv` | Gate 3: chốt cuối |
| 6 | `playwright-writer` | Tuỳ chọn: sinh Playwright TypeScript cho các TC `Auto` | |

Mỗi bộ TC được kiểm tra hai lớp: script `validate_testcases.ts` kiểm phần máy kiểm được
(đủ trường, truy vết REQ → COND → TC, trùng lặp, expected mơ hồ, coverage), còn agent reviewer kiểm phần ý nghĩa.

## Cài đặt

1. Cài [Claude Code](https://docs.claude.com/en/docs/claude-code) và Node.js 20 trở lên.
2. Chạy `npm install` một lần ở thư mục gốc (cài `tsx` và `typescript` để chạy script).
3. Mở Claude Code trong thư mục này (`claude`). Muốn dùng trong repo khác thì copy `.claude/`, `templates/`,
   `scripts/`, `CLAUDE.md`, `package.json`, `tsconfig.json` sang repo đó.

## Sinh test case

```
/gen-testcases specs/login/spec.md
/gen-testcases specs/big-spec.md --parallel     # spec lớn: nhiều writer chạy song song
/gen-testcases specs/login/spec.md --ui-only    # chỉ test giao diện theo thiết kế
```

Cũng có thể dán thẳng spec hoặc user story sau lệnh. Claude dừng ở 3 gate để hỏi bạn; giữa các gate bạn có thể tự
sửa file `01`, `02` rồi bảo "tiếp tục". Muốn ít hoặc nhiều TC hơn thì nói ở Gate 2 (vd. "giảm còn ~20 TC").

Kết quả nằm trong `runs/<slug>/`:

| File | Nội dung |
|---|---|
| `00-input.md` | Bản sao spec (và text thiết kế Figma nếu có) |
| `01-requirements.md` | REQ, rủi ro, câu hỏi và câu trả lời |
| `02-test-design.md` | Điều kiện test (COND), kỹ thuật, phần không test |
| `03-testcases.md` | Test case |
| `04-review-round<N>.md` | Kết quả từng vòng review |
| `testcases.csv`, `rtm.csv` | Xuất ra để mở bằng Excel hoặc import Jira, TestRail |

Mẹo:
- Spec càng cụ thể (message lỗi, giới hạn, vai trò) thì TC càng tốt. Cái gì thiếu, agent sẽ hỏi: hãy trả lời
  thay vì để nó đoán. Message chưa biết được ghi `[TBD]` cho tới khi có câu trả lời.
- Ngôn ngữ đầu ra đặt ở dòng `OUTPUT_LANGUAGE` trong `CLAUDE.md` (mặc định Vietnamese). Tên trường, ID và giá trị
  enum luôn giữ tiếng Anh; câu trích spec và text giao diện trong "ngoặc kép" giữ nguyên văn.
- `specs/` và `runs/` bị `.gitignore` chặn để tài liệu dự án không bị đẩy lên git.

## Thiết kế Figma

Dán link Figma của **từng frame** (chuột phải frame → *Copy link to selection*) vào spec:

```markdown
Figma:
- Màn đăng nhập: https://www.figma.com/design/<fileKey>/...?node-id=12-34
```

Cần kết nối Figma: trong desktop app chọn **Connect Figma**; ở terminal chạy
`claude mcp add --transport http figma https://mcp.figma.com/mcp` rồi `/mcp` để đăng nhập.

Mỗi frame chỉ được đọc **một lần** và lưu vào `runs/<slug>/figma/<node>.md` (kèm `.png`); text trên thiết kế được
chép vào `00-input.md` nên được kiểm như text trong spec. Lần chạy sau dùng lại bản đã lưu, vì Figma giới hạn số
lượt gọi. Figma chỉ cho biết giao diện; quy tắc nghiệp vụ (giới hạn, thời gian, phân quyền) vẫn phải nằm trong spec.

Với `--ui-only`, spec có thể chỉ gồm link Figma. Chỉ sinh TC cho text, phần tử và thứ tự, loại control, các trạng
thái được vẽ (lỗi, disabled, loading, trống), điều hướng và responsive; các nhóm khác ghi vào `## Not Tested`.

## Sinh test Playwright

Sau khi chốt test case ở Gate 3:

```
/gen-playwright <slug> D:/projects/my-playwright-app
/gen-playwright <slug> D:/projects/my-playwright-app --run    # chạy luôn các test vừa sinh
```

Agent `playwright-writer` đọc `playwright.config.ts`, page object và fixture có sẵn của dự án, rồi sinh
`<testDir>/generated/<slug>/*.spec.ts`: mỗi REQ một file, **1 TC = 1 `test()`**, tiêu đề bắt đầu bằng `TC-xxx`.

| Loại TC | Sinh ra |
|---|---|
| `Auto` + `Level: UI` | `test()` dùng `page` |
| `Auto` + `Level: API` | `test()` dùng `request` (không mở trình duyệt) |
| `Later` | `test.fixme()` ghi rõ đang chờ câu hỏi nào |
| `Manual`, `Unit` | Không sinh, chỉ liệt kê trong báo cáo |

Những gì spec không có (endpoint, cách tạo dữ liệu, selector chưa xác nhận) nằm trong `helpers.ts` dưới dạng
`throw new Error('TODO: ...')`: test sẽ **fail rõ ràng** cho tới khi bạn cài đặt, không bao giờ pass giả.
Ví dụ đầy đủ: `examples/sample-run/playwright/`.

## Script kiểm tra

Agent tự chạy hai script này; bạn cũng có thể chạy tay. Mã thoát: `0` đạt, `1` có lỗi, `2` thiếu tham số
hoặc không đọc được file.

**Kiểm bộ test case:**

```
npm run validate -- --input runs/<slug>/00-input.md --reqs runs/<slug>/01-requirements.md \
  --design runs/<slug>/02-test-design.md --tc runs/<slug>/03-testcases.md
```

| Tham số | Tác dụng |
|---|---|
| `--input` | Đối chiếu REQ với spec gốc (câu trích có thật, mọi quy tắc đều được trích) |
| `--strict` | Coi cảnh báo là lỗi |
| `--export <file>` | Xuất test case ra CSV (chỉ khi đạt) |
| `--rtm <file>` | Xuất ma trận truy vết REQ → COND → TC ra CSV (chỉ khi đạt) |
| `--conds COND-001,...` | Chỉ kiểm một phần (khi nhiều writer chạy song song) |

**Kiểm test Playwright khớp với test case** (thiếu, thừa, trùng, `test.only`, `waitForTimeout`, `expect(true)`):

```
npm run check:playwright -- --tc runs/<slug>/03-testcases.md --specs <thư mục chứa *.spec.ts>
```

Thử nhanh trên ví dụ có sẵn (ví dụ cố ý còn câu hỏi `[TBD]` nên có cảnh báo):

```
npm run validate -- --input examples/sample-run/00-input.md --reqs examples/sample-run/01-requirements.md \
  --design examples/sample-run/02-test-design.md --tc examples/sample-run/03-testcases.md
```

## Coverage

`templates/baseline-checklist.md` liệt kê các yêu cầu ngầm định mà spec hay bỏ sót: bắt buộc nhập, định dạng,
XSS, SQL injection, phân quyền, lộ dữ liệu, mất mạng, timeout, bấm đúp, phản hồi giao diện, che mật khẩu,
responsive. Analyst chọn dòng nào áp dụng và bạn duyệt ở Gate 1.

Validator cảnh báo nếu một trong 6 nhóm Happy, Negative, Boundary, UI, Security, Network không có TC nào và cũng
không có lý do trong `## Not Tested`.

## Cấu trúc thư mục

```
.claude/agents/      5 subagent
.claude/skills/      /gen-testcases, /gen-playwright
templates/           format test case (nguồn chuẩn duy nhất) và baseline checklist
scripts/             validate_testcases.ts, check_playwright_trace.ts, lib/text.ts
tests/               test cho hai script (npm test)
examples/sample-run/ một lần chạy mẫu đầy đủ, kèm test Playwright
CLAUDE.md            quy tắc chung cho mọi agent, OUTPUT_LANGUAGE
```

Muốn đổi cột hoặc format test case: sửa `templates/testcase-format.md` **và** `scripts/validate_testcases.ts`,
vì hai nơi phải khớp nhau.

## Phát triển

```
npm test            # test cho hai script
npm run typecheck   # kiểm kiểu TypeScript
```

## Giới hạn

- Validator chỉ so được câu chữ: nó không biết một REQ có hiểu đúng ý spec hay không. Đó là việc của reviewer và
  của bạn ở các gate.
- Kiểm tra "quy tắc chưa được trích" chỉ áp dụng cho dòng đánh số hoặc gạch đầu dòng trong spec.
- Coverage đủ nghĩa là mọi điều **đã viết ra** đều có TC, không có nghĩa là hết lỗi.
