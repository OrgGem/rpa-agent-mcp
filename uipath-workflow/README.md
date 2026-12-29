# UiPath Workflow MCP 3.2.2

**Chrome và UiPath 2023.10** — Từ thư mục `uipath-workflow/` trên Windows, dùng `node mcp/selector.mjs --chrome23-body` để Robot thử tìm một phần tử đối chứng rồi đọc tag của BODY ngay trong Open Browser trên trang mẫu cục bộ. Xem [cách đọc kết quả và thử Inject JS riêng](INJECT-JS.md). Để dò tab Chrome đã duyệt, đặt `$env:SELECTORPROBE_PROFILE = 'chrome23'` trước khi mở MCP và thêm `"browser": "Chrome"` cho đúng scope. Các scope cũ mặc định dùng Edge.

**Khi không thấy selector hoặc gặp `UninitializedNodeException`**, xem [kiểm tra scope và Target của Inject JS](INJECT-JS.md). Từ thư mục này, `node mcp/selector.mjs orders-qa BUTTON --check` kiểm tra quyền dò mà chưa chạy Robot. Thay `orders-qa` bằng scope đã đăng ký.

Dùng Codex để đọc, sửa và kiểm thử workflow UiPath trên **bản sao** của project. Ví dụ đầu tiên dùng `ref-demo/Process.xaml` với dữ liệu giả. Bạn có thể kiểm tra kết nối và lập kế hoạch trên máy chỉ có Node.js. Để chạy activity thật, mở Codex trực tiếp trên máy Windows có Studio và Robot đúng phiên bản.

| Thành phần | Vai trò |
|---|---|
| [Skill `$uipath-selectorprobe`](.agents/skills/uipath-selectorprobe/SKILL.md) và [AGENTS.md](AGENTS.md) | Hướng dẫn agent chọn activity, giữ đúng phiên bản, đọc kết quả và xử lý lỗi |
| [MCP `uipath_selectorprobe`](MCP.md) | Cung cấp 17 công cụ qua stdio để kiểm tra project, tạo revision, build và chạy thử |
| [CLI UiPath](AUTHORING.md) | `uip` lấy cấu trúc activity khi có hỗ trợ. Studio CLI quản lý dependency, phân tích và đóng gói cục bộ |
| [UiPath Robot](BUSINESS.md) | Chạy gói kiểm thử một lần. MCP đối chiếu kết quả với kỳ vọng đã đặt trước |
| [SelectorProbe](SELECTORPROBE.md) | Dùng activity UiPath lấy và kiểm tra selector Chrome trên 2023.10 hoặc Edge trên 2023.10 và 2024.10 |

**Dùng Studio 2024.10** — Nếu đã có nhánh này, kiểm tra `git status` rồi cập nhật bằng `git pull --ff-only` khi bản làm việc sạch. Xem [hướng dẫn 2024.10](UIPATH-2024.md) để chọn đúng project nghiệp vụ và phiên bản lab. Khi clone mới, làm bước 1 trước.

## 1. Clone đúng nhánh

Cài [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/en/download) và [Codex CLI](https://developers.openai.com/codex/cli/). Dùng Node.js **22 trở lên** cho cả bộ có `uip`. Riêng MCP đóng gói sẵn yêu cầu Node.js từ 20.19. Ví dụ dùng PowerShell. Nếu thiếu Codex, chạy `npm install -g @openai/codex`.

```powershell
git clone --branch feature/uipath-workflow-authoring --single-branch https://github.com/OrgGem/rpa-agent-mcp.git
Set-Location .\rpa-agent-mcp\uipath-workflow
node --version
codex --version
Test-Path .\.agents\skills\uipath-selectorprobe\SKILL.md
```

Kết quả cuối cần là `True`. Nếu đã clone, kiểm tra `git status`, lưu riêng thay đổi đang làm và chuyển sang nhánh trên trước khi vào `uipath-workflow/`. **Chạy mọi lệnh tiếp theo từ thư mục này.** Bộ MCP đã có `mcp/server.mjs`. Bỏ qua `npm install` và `Setup.ps1` ở thư mục cha vì chúng phục vụ cầu nối Chrome riêng.

## 2. Thử ngoại tuyến trước khi cấu hình Codex

```powershell
node mcp/smoke.mjs
node mcp/compat.mjs ref-demo 2023.10
node mcp/verify.mjs examples/ref-order.json --plan
```

- `MCP_OK` xác nhận client thử nghiệm kết nối được với server và nhận 17 công cụ.
- `COMPATIBILITY_REPORT` cho biết phiên bản và dependency. Đọc `warnings` khi gặp `REVIEW`. Dừng nếu `status=BLOCKED`.
- `TEST_PLAN_READY` kèm `planHash`, `verified=false` và `robotRun=false` là kết quả đúng ở bước này. Plan tạo bản thử cục bộ, chưa gọi Studio hoặc Robot.

| Studio và project VB mẫu | Kiểm tra phiên bản | Ca thử cùng phiên bản |
|---|---|---|
| [2021.10 Legacy](studio-work/ref-2021/README.vi.md) | `node mcp/compat.mjs ref-2021 2021.10` | `node mcp/verify.mjs examples/ref-order-2021.json --plan` |
| [2022.10 Windows](studio-work/ref-2022/README.vi.md) | `node mcp/compat.mjs ref-2022 2022.10` | `node mcp/verify.mjs examples/ref-order-2022.json --plan` |
| [2023.10 Windows](studio-work/ref-demo/README.vi.md) | `node mcp/compat.mjs ref-demo 2023.10` | `node mcp/verify.mjs examples/ref-order.json --plan` |
| [2024.10 Windows](studio-work/ref-2024/README.vi.md) | `node mcp/compat.mjs ref-2024 2024.10` | `node mcp/verify.mjs examples/ref-order-2024.json --plan` |

MCP nhận project Process VisualBasic 2021.10 và 2022.10 dạng Windows-Legacy hoặc Windows, riêng Windows 2021.10 cần từ bản vá 6. Hai dòng 2023.10 và 2024.10 dùng Windows. Bốn mẫu tự đăng ký với danh sách đích Robot trống. Giữ nguyên `project.json` và chọn mẫu khớp máy.

## 3. Bật skill và kết nối MCP

[Codex nhận skill theo thư mục](https://developers.openai.com/codex/skills/) khi khởi động từ `uipath-workflow/`. Skill nằm sẵn trong `.agents/skills/uipath-selectorprobe/`, gồm `SKILL.md`, hướng dẫn cho giao diện và 6 tài liệu tham chiếu. Không cần cài một bản toàn cục. Nếu đã có skill cùng tên, chọn bản trong repo.

```powershell
node mcp/config.mjs --toml
node mcp/setup-codex.mjs --install
codex
```

1. Lệnh đầu in cấu hình để xem trước. Lệnh thứ hai chỉ tạo `uipath-workflow/.codex/config.toml` trên máy hiện tại. `CONFIG_CREATED` hoặc `CONFIG_UNCHANGED` là thành công. Nếu gặp `CONFIG_EXISTS`, giữ cấu hình cũ và ghép thủ công duy nhất một khối `[mcp_servers.uipath_selectorprobe]` từ lệnh đầu. Tránh khai báo trùng với cấu hình người dùng.
2. Đăng nhập Codex nếu cần. Kiểm tra repo trước khi xác nhận tin cậy project. [Cấu hình MCP theo project](https://developers.openai.com/codex/mcp/) chỉ có hiệu lực khi project được tin cậy. Mở lại phiên sau khi đổi cấu hình.
3. Trong Codex, gõ `/mcp` để xem kết nối rồi gõ `$` và chọn `uipath-selectorprobe`. Trong PowerShell ở cùng thư mục, `codex mcp list` cho biết server nào đã được cấu hình. Với stdio cục bộ, cột xác thực có thể hiện `Unsupported`.
4. Dán yêu cầu sau vào **Codex**, không dán vào PowerShell. Đối chiếu lời gọi công cụ và kết quả thực tế.

> $uipath-selectorprobe Dùng trực tiếp MCP uipath_selectorprobe. Gọi project_inspect và liệt kê bí danh project. Kiểm tra ref-demo 2023.10, mở và phân tích Process.xaml. Dùng examples/ref-order.json để gọi workflow_verify ở chế độ Plan. Báo code, planHash, robotRun và verified rồi dừng. Nếu thiếu MCP, báo lỗi kết nối và không chạy lệnh thay thế.

Cần thấy `PROFILE_OK` trên bản clone sạch, các bí danh `probe`, `ref-demo`, `ref-2021`, `ref-2022`, `ref-2024` và cuối cùng `TEST_PLAN_READY`. Server do Codex tự khởi động. Với client JSON, chạy `node mcp/config.mjs` và ghép mục `mcpServers` theo [MCP.md](MCP.md).

## 4. Chuẩn bị Studio, Robot và CLI trên Windows

Dùng Windows PowerShell 5.1, desktop đang mở khóa, Studio và Robot đã kích hoạt cùng dòng với project, cùng tài khoản và thư mục tạm. Cấu hình nguồn NuGet có đúng package đã ghim. Ví dụ `ref-demo` dùng `UiPath.System.Activities` 23.10.6. Không cần Edge cho ca `Process.xaml`.

### Chọn Studio 2024.10

Để khởi chạy Codex với cả REFramework và SelectorProbe 2024.10, chạy đoạn lệnh này khi đã cấu hình MCP ở bước 3. Với cấu hình đã tạo bằng 3.1, chạy `node mcp/config.mjs --toml` rồi bổ sung `SELECTORPROBE_PROFILE` và `UIPATH_STUDIO_DIR_2024_10` vào `env_vars` của server. Giữ nguyên các mục khác. Mở phiên mới từ cùng cửa sổ PowerShell.

```powershell
$env:SELECTORPROBE_PROFILE = 'web24'
$env:UIPATH_STUDIO_DIR_2024_10 = 'C:\Program Files\UiPath\Studio'
node mcp/smoke.mjs --static
node mcp/compat.mjs ref-2024 2024.10
node mcp/verify.mjs examples/ref-order-2024.json --plan
codex
```

Thay đường dẫn Studio theo máy. Kết quả mong đợi là `MCP_OK` kèm `web24`, `STATIC_OK` và `TEST_PLAN_READY`. Để chạy thử bằng Robot, dùng [hướng dẫn 2024.10](UIPATH-2024.md) và [cấu hình chỉ cho phép Process.xaml](mcp/projects.2024.json). Bỏ qua các lệnh dành riêng cho 2023.10 bên dưới.

### Kiểm tra Studio 2023.10

Trong PowerShell, thay đường dẫn bên dưới bằng thư mục cài thực tế. Các biến `$env:` chỉ có hiệu lực cho phiên hiện tại và tiến trình con. Sau khi đặt biến, **khởi động lại Codex từ cửa sổ này**. Nếu dùng vị trí mặc định, bộ chạy cũng có thể tự tìm Studio.

```powershell
$studio = 'C:\Program Files\UiPath\Studio'
foreach ($app in 'UiPath.Studio.exe', 'UiPath.Studio.CommandLine.exe', 'UiRobot.exe') {
    (Get-Item -LiteralPath (Join-Path $studio $app) -ErrorAction Stop).VersionInfo |
        Select-Object FileName, ProductVersion
}
$env:UIPATH_STUDIO_DIR_2023_10 = $studio
$env:SELECTORPROBE_STUDIO_DIR = $studio
node mcp/smoke.mjs --static
```

Kiểm tra đủ ba tệp và đúng phiên bản. `STATIC_OK` chỉ kiểm tra lab qua PowerShell. Với project 2021 hoặc 2022, đặt `UIPATH_STUDIO_DIR_2021_10` hoặc `UIPATH_STUDIO_DIR_2022_10` trỏ đến bộ cài tương ứng. `SELECTORPROBE_STUDIO_DIR` là đường dẫn dự phòng khi lab hoặc project nghiệp vụ chưa được đặt đường dẫn theo phiên bản. Nếu chạy qua ứng dụng khác, đặt đường dẫn trong mục `[mcp_servers.uipath_selectorprobe.env]` của TOML cục bộ, theo [hướng dẫn cấu hình](MCP.md).

### Lấy cấu trúc activity từ CLI chính thức

Cần bước này khi muốn agent lấy mẫu cho **activity mới** qua `activity_schema`. Ca thử có sẵn ở bước 5 chạy được với Studio và Robot mà không cần `uip`. Theo [hướng dẫn cài UiPath CLI](https://docs.uipath.com/uipath-cli/standalone/latest/user-guide/installing-uipath-cli), dùng Node.js 22+ và cài gói từ nguồn đã duyệt nếu máy chưa có. CLI có thể tải plugin và cần runtime bổ sung khi dùng lần đầu.

```powershell
npm install -g @uipath/cli
uip --version
uip rpa activities get-default-xaml --help
uip rpa-legacy find-activities --help
```

Chỉ cần kiểm tra nhánh lệnh phù hợp target. Với bản npm, lấy đúng tệp khởi động từ manifest thay vì trỏ MCP đến lối tắt `uip.cmd`.

```powershell
$pkg = Join-Path (npm root -g) '@uipath\cli'
$bin = (Get-Content -LiteralPath (Join-Path $pkg 'package.json') -Raw | ConvertFrom-Json).bin
$entry = if ($bin -is [string]) { $bin } else { $bin.uip }
if (-not $entry) { throw 'Không tìm thấy bin.uip trong package.json' }
$exe = (Resolve-Path -LiteralPath (Join-Path $pkg $entry) -ErrorAction Stop).Path
if ($exe -notmatch '\.(exe|js|mjs|cjs)$') { throw 'MCP không hỗ trợ kiểu tệp này' }
$env:UIPATH_UIP_PATH = $exe
codex
```

Nếu có bản thực thi chính thức, đặt `UIPATH_UIP_PATH` trực tiếp đến `uip.exe`. Không dùng `uipcli.exe` hoặc `UiPath.Studio.CommandLine.exe` cho biến này. `uipcli.exe` 23.10 cho web23 và chrome23 hoặc 24.10 cho web24 là tùy chọn đóng gói lab qua `SELECTORPROBE_CLI`.

Thử [yêu cầu lấy schema ở mục 2](PROMPTS.md) sau khi khởi động lại. `SCHEMA_PLAN_READY` cho biết lệnh dự kiến. `CLI_SNIPPET_READY` chứng minh đã lấy được mẫu. Agent cần kiểm tra lại trên Studio đích, đặc biệt với 2021–2022. Nếu CLI không trả đủ metadata, ưu tiên mẫu lưu từ Studio cùng project. Chỉ dùng XML thủ công khi đã xác định cả hai cách đều không phù hợp. Xem [quy tắc tạo XAML](AUTHORING.md).

## 5. Chạy một ca thật bằng Robot

Ví dụ này chỉ áp dụng cho **ref-demo 2023.10**. Xem trước [Process.xaml](studio-work/ref-demo/Process.xaml), [dữ liệu thử](examples/ref-order.json) và [quyền tối thiểu](mcp/projects.first-run.json). Đầu vào là `in_Code="OK"` và `in_Attempt=1`. Kỳ vọng độc lập là `out_Status="SUCCESS"`.

Để kiểm tra riêng đường chạy Studio, dùng `node mcp/verify.mjs examples/ref-order.json --build`. Kết quả `TEST_BUILT` kèm `packageHash` cho biết đã phân tích và đóng gói cục bộ. Có thể bỏ qua bước build riêng vì lần chạy bên dưới tự build.

**Chỉ sau khi duyệt ca mẫu**, người vận hành cho phép đích `Process.xaml`. Lệnh sau tạo tệp mới và từ chối ghi đè.

```powershell
[IO.File]::Copy((Resolve-Path .\mcp\projects.first-run.json).Path, (Join-Path $PWD.Path 'mcp\projects.json'), $false)
node mcp/verify.mjs examples/ref-order.json --plan
```

Nếu `mcp/projects.json` đã tồn tại, ghép hoặc sửa riêng mục `ref-demo` trong mảng và giữ các project khác. Với 2021 hoặc 2022, chọn đúng mục từ [projects.versions.json](mcp/projects.versions.json), thu hẹp `robotTargets` còn `["Process.xaml"]` và dùng đúng ca có hậu tố năm. Kiểm tra lại `robotEnabled=true` trong Plan. Việc cấp quyền theo tên file không cô lập mã con hoặc tác động ra hệ thống khác.

**Chọn một cách chạy** để tránh thực hiện hai lần.

- **Qua agent** dùng yêu cầu bên dưới trong phiên Codex có MCP.
- **Qua terminal** chạy `node mcp/verify.mjs examples/ref-order.json --run`. Lệnh tạo Plan và Build mới rồi gọi Robot một lần.

> $uipath-selectorprobe Tôi đã duyệt ca ref-demo/Process.xaml trong examples/ref-order.json trên máy QA 2023.10. Giữ nguyên mã và cấu hình quyền. Trong cùng phiên MCP, mở workflow, lập Plan, kiểm tra robotEnabled, Build với planHash vừa nhận rồi gọi workflow_run đúng một lần bằng buildJob và packageHash mới. Đối chiếu out_Status với SUCCESS. Báo jobId, buildJob, từng checks[].passed và đường dẫn bằng chứng. Nếu không rõ kết quả, dừng.

Chỉ công nhận ca này khi có **`ACTIVITY_VERIFIED`, `verified=true`, `robotRun=true` và mọi `checks[].passed=true`**. Xem `studio.json`, `robot.json` và `actual.json` tại `%LOCALAPPDATA%\SelectorProbe\mcp-jobs\<buildJob>\`. Dùng `job_status` với `jobId` trong cùng phiên. Không triển khai gói thử có `McpVerify.xaml`. Đặt lại `robotTargets` thành `[]` sau khi thử nếu muốn thu hồi quyền.

## 6. Chuyển sang quy trình của bạn

- **Project nghiệp vụ** — Lưu và đóng project, đưa bản sao sạch vào `studio-work/orders-qa/`. Khai báo bí danh, phiên bản package trực tiếp và quyền chia sẻ trong `mcp/projects.json` theo [mẫu](mcp/projects.example.json). Bắt đầu với `robotTargets: []`. Dùng `node mcp/compat.mjs orders-qa 2023.10` nếu đúng phiên bản. Làm theo [quy trình tạo revision, sửa và thử lại](BUSINESS.md).
- **REFramework** — Kiểm tra [State Machine](REFramework-UiPath-2023.10.md), [dependency theo phiên bản](REFRAMEWORK-DEPENDENCIES.md) và [activity, namespace, import](ACTIVITIES.md). Thử tạo bản sao workflow bằng `node mcp/verify.mjs examples/ref-template-2021.json --plan`. Xem [các prompt nghiệp vụ](PROMPTS.md) để chạy từng bước.
- **Selector web** — Trên máy có extension UiPath cho Chrome 2023.10 (`chrome23`) hoặc Edge 2023.10 và 2024.10 (`web23`, `web24`), đóng tab lab cũ, để trống cổng `127.0.0.1:18763`. Với quyền chạy thử trên trang mẫu, dùng `node mcp/smoke.mjs --full` một lần. Bộ chạy tự mở lab, nhập và bấm trên dữ liệu giả. Cần cả `FULL_PASS 7/7 + 9/9` và `LAB_OK`. Không chạy đồng thời `Start-Lab.cmd` hay `Verify-Full.cmd`. Tab ngoài lab chỉ cho đọc theo [scope đã duyệt](mcp/scopes.example.json). Xem [cách lấy, chọn và xác minh selector](SELECTORPROBE.md).

## 7. Khi gặp lỗi

| Hiện tượng | Cách xử lý |
|---|---|
| Không thấy skill | Mở Codex ngay tại `uipath-workflow/`, kiểm tra thư mục ẩn `.agents/skills`, chọn đúng bản trong repo rồi mở lại phiên |
| Thiếu MCP hoặc server không khởi động | Kiểm tra tin cậy project, `codex mcp list` và `node mcp/smoke.mjs`. Sau khi đổi đường dẫn repo hoặc Node, tạo lại bản xem trước TOML rồi cập nhật đường dẫn cũ |
| `PROFILE_MISMATCH`, `PACKAGE_DENIED`, `VERSION_MISMATCH` | Đối chiếu manifest, bản Studio, nguồn package và phiên bản được duyệt. Giữ nguyên target và các pin |
| `CLI_UNAVAILABLE` hoặc `CLI_FAILED` | Kiểm tra Node, `UIPATH_UIP_PATH`, plugin, runtime và cú pháp `--help`. Xem lại biến môi trường của tiến trình Codex |
| `ROBOT_NOT_ENABLED` hoặc `windows_required` | Kiểm tra đích được người vận hành cho phép và môi trường chạy Windows. Agent không tự mở quyền |
| `STALE_FILE` hoặc `STALE_PLAN` | Mở lại nguồn, lấy `baseHash` và lập kế hoạch mới. Giữ cùng phiên MCP |
| `ASSERTION_FAILED` | So sánh output, kiểu dữ liệu, đối số và logic. Sửa bản sao, giữ kỳ vọng độc lập |
| `TIMEOUT`, `INCONCLUSIVE`, mất kết nối | Tra `job_status`, UiPath Assistant và bằng chứng tại máy. Xác định kết quả trước khi thử lại, tránh thao tác trùng |

[Biên bản kiểm thử](KIEM_THU.md) phân biệt kiểm tra ngoại tuyến và nghiệm thu Windows. Để gỡ cấu hình, bỏ riêng mục MCP đã thêm hoặc xóa file cấu hình do lệnh tạo nếu không chứa thiết lập khác. Giữ cấu hình máy, dữ liệu QA và báo cáo Robot ngoài Git.
