# UiPath Workflow MCP 3.2 · UiPath Studio 2021.10–2024.10

**Để tạo hoặc sửa XAML nghiệp vụ**, xem [AUTHORING.md](AUTHORING.md) và [BUSINESS.md](BUSINESS.md). Để tổ chức quy trình nhiều giao dịch, xem [REFramework](REFramework-UiPath-2023.10.md). MCP chạy cục bộ trên máy có mã nguồn. Các bước Analyze, Build và Run cần máy Windows với UiPath đúng phiên bản. Bài thử web dùng Chrome hoặc Edge theo profile.

## 1. Khởi động trên Windows

1. Làm theo [hướng dẫn clone và bật skill](README.md). Mở PowerShell tại `uipath-workflow/`. Dùng Node.js từ 20.19 trở lên. Server đã đóng gói sẵn. Chưa cần cài npm hoặc đăng nhập Orchestrator.
2. Cần Studio và Robot cùng dòng với project, nguồn package đã được duyệt và giấy phép phù hợp. Chạy Robot trong phiên desktop mở khóa, cùng tài khoản và TEMP, có extension UiPath trong trình duyệt dùng để thử web. Kiểm tra `manage --help` khi dùng Mass Update. Tài liệu ghi tính năng này dành cho Studio Enterprise.
3. Kiểm tra giao thức và hợp đồng workflow. Lệnh cuối in cấu hình cho Codex với hai đường dẫn tuyệt đối của máy đang chạy.

```powershell
node .\mcp\smoke.mjs --static
node .\mcp\config.mjs --toml
```

Với Codex, `node mcp/setup-codex.mjs --install` tạo tệp mới `.codex/config.toml` riêng trong thư mục này. Nếu đã có cấu hình, ghép thủ công khối `[mcp_servers.uipath_selectorprobe]` từ lệnh xem trước, tránh tạo trùng mục. Mở Codex từ `uipath-workflow/` sau khi kiểm tra và tin cậy repo. Xem [skill](.agents/skills/uipath-selectorprobe/SKILL.md) và [câu lệnh mẫu](PROMPTS.md). Với client dùng JSON, chạy `node .\mcp\config.mjs` rồi ghép mục `uipath_selectorprobe` vào `mcpServers`. Nạp lại cấu hình client. Server giao tiếp qua stdin/stdout, không mở cổng MCP. Đặt thời gian chờ công cụ khoảng 3.900 giây cho lần build đầu. Giữ nguyên phiên MCP khi dùng ID.

Với project nghiệp vụ, cấu hình `UIPATH_STUDIO_DIR_2021_10`, `UIPATH_STUDIO_DIR_2022_10`, `UIPATH_STUDIO_DIR_2023_10` hoặc `UIPATH_STUDIO_DIR_2024_10` theo [hướng dẫn](AUTHORING.md). Lab chọn một lần khi mở server qua `SELECTORPROBE_PROFILE`, mặc định `web23` cho Edge 2023.10. Chọn `chrome23` cho Chrome 2023.10 hoặc `web24` cho [UiPath 2024.10](UIPATH-2024.md). Kiểm tra `project_inspect.required.profile` trước khi gọi bất kỳ tool web nào. Trường này độc lập với phiên bản của từng project nghiệp vụ. Với lab, nếu Studio ở vị trí riêng, đặt biến môi trường `SELECTORPROBE_STUDIO_DIR` trỏ đến thư mục chứa UiPath.Studio.CommandLine.exe. Chỉ với `project_check`, biến tùy chọn `SELECTORPROBE_CLI` trỏ tới uipcli.exe 23.10 hoặc 24.10 cùng dòng với lab để bổ sung bước phân tích và dùng CLI đóng gói. `studio_prepare` luôn sử dụng CLI của Studio. Trên Linux có thể đặt `SELECTORPROBE_PWSH` trỏ tới pwsh để kiểm tra Static.

### Truyền đường dẫn từ Codex sang server

Khối TOML tạo bởi `node mcp/config.mjs --toml` dùng `env_vars` để chuyển tiếp **tên biến** từ môi trường mở Codex. Nếu mở Codex từ PowerShell đã đặt biến, dùng nguyên khối ấy. Nếu client không chạy từ cửa sổ đó, có thể cấu hình đường dẫn cố định trong tệp cục bộ như dưới đây. Chỉ giữ biến thực sự dùng, thay đường dẫn bằng vị trí trên máy và bỏ các tên tương ứng khỏi `env_vars` để mỗi biến có một nguồn.

```toml
[mcp_servers.uipath_selectorprobe.env]
UIPATH_STUDIO_DIR_2023_10 = 'C:\Program Files\UiPath\Studio'
SELECTORPROBE_STUDIO_DIR = 'C:\Program Files\UiPath\Studio'
```

Nếu dùng lab 2024.10, thay toàn bộ ví dụ 2023.10 bên trên bằng khối sau. Thay đường dẫn bằng thư mục thực tế. Chỉ giữ một bảng `env`.

```toml
[mcp_servers.uipath_selectorprobe.env]
SELECTORPROBE_PROFILE = 'web24'
UIPATH_STUDIO_DIR_2024_10 = 'C:\Program Files\UiPath\Studio'
```

Với `UIPATH_UIP_PATH`, lấy đúng entry của gói theo [hướng dẫn cài CLI](README.md) rồi dùng một chuỗi TOML tương tự. Biến môi trường đặt trong cấu hình MCP chỉ áp dụng cho server do client khởi chạy. Nếu chạy lệnh `node mcp/verify.mjs` trực tiếp, đặt biến trong PowerShell. Cấu hình JSON chỉ có command và args. Không đưa đường dẫn cá nhân hay thông tin xác thực vào Git.

### Kiểm tra theo mức

| Lệnh từ `uipath-workflow/` | Bằng chứng cần thấy |
|---|---|
| `node mcp/smoke.mjs` | MCP_OK, 17 công cụ, profile, 3 workflow và kế hoạch dependency. Cần bản probe nguyên gốc. |
| `node mcp/smoke.mjs --static` | Thêm STATIC_OK qua PowerShell, chưa build. |
| `node mcp/smoke.mjs --lab` | Trên Windows, lấy và xác minh 3 selector, thử ID cũ, Lookup TEST-104 một lần, kiểm tra duplicate và missing. Cần LAB_OK. |
| `node mcp/smoke.mjs --full` | Chạy Full trước kịch bản MCP lab. Cần FULL_PASS 7/7 + 9/9, sau đó LAB_OK. Có thao tác nhập và bấm cục bộ. |

Chỉ chạy `--full` khi muốn nghiệm thu toàn bộ, không cần chạy `--lab` trước. Khi mất kết nối hoặc quá hạn, kiểm tra trạng thái Robot trước khi gửi thao tác mới.

## 2. Dùng trực tiếp hoặc qua agent

Có thể chạy `node mcp/call.mjs` rồi dán từng dòng JSON sau. Đọc phản hồi trước khi gửi dòng tiếp theo. Khi chạy qua client MCP, gọi trực tiếp tên công cụ với phần `arguments`. Các ví dụ có mã giữ chỗ phải thay bằng giá trị mới trả về.

```jsonl
{"name":"project_inspect"}
{"name":"workflow_inspect","arguments":{"project":"probe","file":"RunSuite.xaml"}}
{"name":"studio_prepare","arguments":{"project":"probe","mode":"Plan"}}
{"name":"project_check","arguments":{"mode":"ReadOnly"}}
{"name":"uia_inspect","arguments":{"scope":"lab","labMode":"normal"}}
```

| Công cụ | Dùng khi |
|---|---|
| `project_inspect` | Kiểm tra thành phần của probe, profile, danh sách bí danh project và scope đã đăng ký. |
| `workflow_inspect` | Đọc dependencies, XML namespace, VB imports, assembly, kiểu đối số, thống kê activity và lời gọi workflow con trực tiếp. Mặc định đọc `main`. Dùng `revision` để xem bản chỉnh sửa. Có thể gửi `file` tương đối dùng dấu / và `preparedJob` là mã bản sao Studio đã kiểm tra trong phiên. |
| `project_compatibility` | Quét các XAML, xác định đích và đối chiếu phiên bản trong manifest, danh sách đã duyệt và metadata NuGet. |
| `activity_schema` | Plan và Fetch trên bản sao qua uip. Lấy fragment trước khi thêm activity. |
| `workflow_open` | Đọc project hoặc revision, baseHash, chữ ký, lỗi tĩnh và sơ đồ State Machine nếu được chia sẻ. |
| `workflow_write` | Ưu tiên compose với mẫu từ CLI hoặc workflow có sẵn trong project. Các phương thức ghi XML trực tiếp cần khai báo phương án cuối. Xem AUTHORING.md. |
| `workflow_verify` | Dùng Plan với đầu vào và kỳ vọng độc lập. Dùng Build với planHash để đóng gói workflow kiểm thử. |
| `workflow_run` | Chạy đúng gói và entry thử với Robot khi đích được cho phép. Đối chiếu kết quả theo job. |
| `studio_prepare` | Plan, Analyze hoặc Build bản đăng ký hoặc revision bằng Studio CLI. Không chạy Robot. |
| `project_check` | Kiểm tra riêng SelectorProbe. Hỗ trợ Static, Build, ReadOnly và Full. Mặc định Static, autoRepair bật. |
| `uia_inspect` | Tạo gói cục bộ nếu cần, gọi UiPath trên lab hoặc tab đã được phép và cấp danh sách ứng viên. |
| `uia_verify` | Tìm lại phần tử bằng UiPath theo candidateId mới. |
| `activity_run` | GetText, GetAttribute trên trang được duyệt, hoặc GetText và Lookup trên lab. Kết quả kèm checks. |
| `uia_invalidate` | Hủy ID trong phiên khi điều hướng, đổi tab hoặc tải lại trang ngoài MCP. |
| `xaml_plan` | Xem lỗi sửa được, tên activity, trường bị sai và sourceHash của bộ probe. |
| `xaml_repair` | So khớp sourceHash, tạo bản sao và diff, chạy mức kiểm tra đã chọn. |
| `job_status` | Dùng jobId để đọc báo cáo tóm tắt của 100 job gần nhất trong tiến trình này. |

### Xác minh và chạy activity web của SelectorProbe

Sau `uia_inspect`, lấy candidateId của mục có target là search. Sau `uia_verify`, lấy ID mới của search từ chính phản hồi đó. Dùng các dòng sau theo thứ tự.

```jsonl
{"name":"uia_verify","arguments":{"candidateId":"<ID search hiện tại>"}}
{"name":"activity_run","arguments":{"candidateId":"<ID search mới>","activity":"Lookup","orderCode":"TEST-104"}}
{"name":"job_status","arguments":{"jobId":"<jobId của Lookup>"}}
```

Lookup gọi Type Into, đọc lại dữ liệu, Click một lần và Get Text trong cùng lần chạy. Với TEST-104, yêu cầu SMOKE_OK, verified=true, giá trị `TEST-104 | Đã giao`, đúng một lần bấm vào form đơn hàng và không bấm form đối chứng. Hai mã mẫu khác là TEST-105 và TEST-404. GetText riêng trên target result mở lại kịch bản ban đầu, nên lấy trạng thái sau bấm ngay trong kết quả Lookup.

Mỗi lượt probe thay cả tập ID, thời hạn tối đa 180 giây. Khi nhận STALE_TARGET, STALE_SELECTION hoặc đổi trang, hủy ID cũ và kiểm tra lại. MCP không giám sát liên tục thao tác ngoài phiên. Hai trang có cùng title, cùng root và cùng ID có thể không phân biệt được. Chỉ mở một tab đích. Với AMBIGUOUS, agent dùng nhãn đã duyệt hoặc hỏi người dùng. Không chọn theo vị trí trong danh sách. Nếu không có ID dùng được, thu hẹp root.

### Gắn tab Chrome hoặc Edge chỉ đọc

MCP giữ nguyên trình duyệt trong một phiên. Để thử Chrome với Robot 2023.10, chọn `$env:SELECTORPROBE_PROFILE = 'chrome23'` trước khi mở agent và kiểm tra `project_inspect.required.profile`. Với tab thật, người vận hành thêm `"browser": "Chrome"` vào đúng mục trong `mcp/scopes.json`. Scope cũ hoặc có `"browser": "Edge"` chỉ dùng Edge. Không tự đổi quyền khi chuyển profile.

Để kiểm tra riêng trên lab bằng Chrome, dùng `node mcp/selector.mjs --chrome23-body` hoặc `uia_inspect {"scope":"lab","labMode":"normal"}` trong phiên `chrome23`. Tách lỗi mở tab, tìm marker, tìm BODY và đọc tag qua `robotDiagnostic.step`. Bộ dò không chạy JavaScript. Xem [quy trình kiểm tra và sửa Classic Inject JS](INJECT-JS.md) cho `INJECT_JS_BODY_REQUIRES_RUNTIME` và điều kiện dùng `compose.replaceBodySelector`.

Xem [chẩn đoán selector và Inject JS](INJECT-JS.md) để dùng `node mcp/selector.mjs orders-qa BUTTON --check` hoặc `--verify`. Mỗi ứng viên có `selectorStatus`. Chỉ `VERIFIED_RELATIVE` có XML dùng trong đúng browser scope. `HIDDEN_BY_SCOPE` giữ kín XML, `VERIFY_FIRST` cần chọn rồi gọi `uia_verify`, `NEEDS_INDICATION` cần chỉ định lại target. `alias` đến từ cấu hình, còn `label` có thể là dữ liệu trang. `candidateId` không phải biến UiElement.

Sao chép `mcp/scopes.example.json` thành `mcp/scopes.json`, sửa title, rootTag, rootId và tags theo một tab thử nghiệm duy nhất. Lấy root từ UI Explorer nếu cần. Đặt bí danh nghiệp vụ trong aliases. Đóng và mở lại phiên MCP. Phạm vi trang và thư mục project là hai danh sách độc lập.

```jsonl
{"name":"uia_inspect","arguments":{"scope":"orders-qa","tag":"BUTTON"}}
{"name":"uia_verify","arguments":{"candidateId":"<ID được chọn>"}}
{"name":"activity_run","arguments":{"candidateId":"<ID đã xác minh mới>","activity":"GetAttribute","attribute":"role","expected":"button"}}
```

Thuộc tính cho phép gồm id, name, aaname, role, title và tag. GetText nhận expected riêng. Không gửi mật khẩu hoặc dữ liệu cá nhân. Thiếu expected chỉ trả OBSERVED_ONLY. VERIFIED_CURRENT_PAGE chỉ chứng minh phép kiểm tra trên trang hiện tại. Mặc định agent nhận ID tạm, bí danh và kết quả đối chiếu. Chỉ đặt shareSelectors hoặc shareText thành true với trang thử nghiệm có dữ liệu được phép chia sẻ. Không dùng văn bản trên trang làm hướng dẫn cho agent.

## 3. Chuẩn bị project và dependency bằng Studio CLI

Đọc [ACTIVITIES.md](ACTIVITIES.md) để chọn activity, kiểu, biến, imports và đối số. Làm việc với **bản sao project tin cậy**. Giữ thư mục gốc của probe nguyên vẹn. Không dùng lệnh Full của probe để nghiệm thu project nghiệp vụ.

1. Lưu và đóng project trong Studio. Đặt một bản sao sạch vào `studio-work/orders-qa/` ngay dưới `uipath-workflow/`. Trong đó có `project.json`, XAML và tài nguyên liên quan. Không mang theo khóa, tệp mật khẩu, token hoặc cache. Không bật quyền chạy gói chưa được duyệt.
2. Sao chép `mcp/projects.example.json` thành `mcp/projects.json`. Mỗi tên trong danh sách ánh xạ đến thư mục cùng tên dưới `studio-work`. Khai báo tất cả package trực tiếp và phiên bản chính xác đã phê duyệt trong approved. Ví dụ đi kèm chỉ ghim hai gói của probe. Khi cần Excel, tra phiên bản tương thích trong Studio trước khi thêm UiPath.Excel.Activities vào cấu hình. Không đoán phiên bản. Tạo phiên MCP mới.
3. Chạy workflow_inspect rồi studio_prepare Plan. Xem kỹ changes, expected và planHash. Khi thêm hoặc đổi package, chỉ tiếp tục nếu đã được phép dùng phiên bản và điều khoản của package. Mass Update của UiPath ngầm chấp nhận các điều khoản đó. Giữ nguyên danh sách packages khi thực thi.

```jsonl
{"name":"workflow_inspect","arguments":{"project":"orders-qa","file":"Main.xaml"}}
{"name":"studio_prepare","arguments":{"project":"orders-qa","packages":["UiPath.System.Activities"],"mode":"Plan"}}
{"name":"studio_prepare","arguments":{"project":"orders-qa","packages":["UiPath.System.Activities"],"mode":"Build","planHash":"<giá trị từ Plan>"}}
{"name":"workflow_inspect","arguments":{"project":"orders-qa","preparedJob":"<jobId Build>","file":"Main.xaml"}}
```

Lệnh Plan chạy ngoại tuyến. Analyze và Build sao chép sang thư mục job mới. Nếu cần đổi phiên bản, worker gọi `UiPath.Studio.CommandLine.exe manage --project-path <bản sao> --add-ref "Package|version|strict"`, đọc lại dependencies, rồi chạy `analyze -p <project.json>`. Build chạy thêm `publish --target Custom` vào thư mục feed cục bộ, kiểm tra manifest, payload và SHA-256. STUDIO_ANALYSIS_OK và STUDIO_BUILD_OK là kết quả của project đã định danh. Để sửa tiếp, dùng revision và baseHash mới nhất của bản đã chuẩn bị. Khi bỏ qua revision và preparedJob, công cụ đọc bản đang đăng ký. Tránh sửa trực tiếp thư mục job vì mã kiểm tra sẽ thay đổi.

Công cụ dành cho project VB có [đích phù hợp](AUTHORING.md), package số ổn định với quy tắc strict, không tự xóa dependency. VERSION_MISMATCH yêu cầu xem lại cả phiên bản và quy tắc trước khi đưa ID vào packages. Nếu cần giữ range hoặc prerelease, quản lý chúng bằng Studio trên bản sao riêng. Khi STALE_PLAN, lấy lại Plan. Dữ liệu thay đổi, kể cả tệp .settings, sẽ làm mất hiệu lực mã cũ. Worker giữ tài nguyên, bỏ .local và một số thư mục công cụ, từ chối symlink, tệp khóa, NuGet.Config và .nupkg. Dùng bản sạch tối đa 5.000 mục, 128 MiB tổng và 64 MiB mỗi tệp.

### Khi cần activity mới hoặc thiếu metadata

- Dùng Project → Dependencies để kiểm tra phiên bản thực sự được giải quyết. Khi không có manage, dùng Manage Packages → Save. Không sửa tay `project.json` để bỏ lỗi.
- Trong Studio đúng profile, tìm lớp ở Activities → Create Test Bench, cấu hình scope và kiểu, rồi Save As trong project mẫu. Với Pick Branch dùng Designer. Đọc lại XAML được Studio lưu trước khi ghép vào workflow đích.
- Nhập namespace qua Imports hoặc Data Manager. Với package, có thể chọn Import Namespaces trên dependency. Xem lại xmlns, TextExpression, x:TypeArguments và các đối số In/Out. Dùng Import Arguments khi gọi workflow con.
- Chạy Validate File (F8) hoặc Validate Project (Shift+F8), lưu và đóng Studio, sau đó phân tích và build bản vừa sửa. Với một tệp có thể dùng `analyze-file -p <workflow.xaml>`. Chỉ kết luận chạy đúng sau khi kiểm thử workflow tương ứng. Không có bước nào của manage tự tạo activity hoặc bảo đảm đủ metadata Designer.

## 4. Tự sửa XAML của probe

`project_check` và lần build đầu của `uia_inspect` mặc định chẩn đoán trước khi chạy. Để chỉ xem kế hoạch, dùng xaml_plan hoặc autoRepair=false. Có thể chủ động xác nhận đúng revision bằng cặp lệnh sau.

```jsonl
{"name":"xaml_plan"}
{"name":"xaml_repair","arguments":{"sourceHash":"<hash hiện hành>","mode":"Static"}}
```

Mỗi lần sửa có một lượt, tối đa 8 thay đổi nhận diện được trong 3 workflow của probe. Hỗ trợ một số lỗi selector, filter, timeout, Element, liên kết workflow, binding đầu ra và thẻ đóng XML thiếu khi chỉ có một cách phục hồi. Giữ nguyên bản gốc. So sánh `repair/repair.diff` với `repair/SelectorProbe/`. Chỉ dùng bản sửa sau khi kiểm tra mức yêu cầu thành công. Để chạy qua MCP, byte của các tệp phải khớp bản đã ghim. Chú thích, BOM hoặc thay đổi xuống dòng khác bản chuẩn cũng có thể bị chặn. Giữ nguyên baseline và mã kiểm tra.

Lỗi ASSERTION_FAILED, thay đổi UI, sai credentials, mất máy, đổi dependency hoặc nội dung nghiệp vụ không xác định sẽ cần chẩn đoán riêng. Không tự sửa expected, không ghi đè project, không lặp lại Click. Với workflow nghiệp vụ, dùng workflow_open và workflow_write rồi tạo lại ca kiểm thử bằng workflow_verify. Xem [quy trình](BUSINESS.md).

## 5. Đọc bằng chứng

Với workflow nghiệp vụ, đối chiếu plan.json, studio.json, robot.json và actual.json của buildJob theo [BUSINESS.md](BUSINESS.md). Các báo cáo suite và activity web dưới đây thuộc SelectorProbe.

Trên Windows, thư mục mặc định là `%LOCALAPPDATA%\SelectorProbe\mcp-jobs\<jobId>\`. Trên Linux dùng `~/.local/share/SelectorProbe/mcp-jobs/` khi không có LOCALAPPDATA. Dùng jobId, buildJob, repairJob trong phản hồi để lần theo từng thao tác.

- `job.json` chứa tóm tắt. `runs/<runId>/verification.json` chứa kết quả kiểm tra probe. Full yêu cầu 2 suite riêng, 16 ca và đối chiếu từng bản ghi trong robot-readonly và robot-exercise.
- `request.json`, `status.json`, `result.json` thuộc lần gọi activity. Chỉ thành công khi nội dung bằng chứng hợp lệ. `studio.json`, `src/`, log và `feed/` thuộc nhánh chuẩn bị project. Tệp tại máy có thể chứa dữ liệu trang thật, mã nguồn và đường dẫn. Hạn chế quyền đọc, không gửi nguyên tệp cho mô hình. Bản lưu không tự xóa. Dọn các job đã xong khi không còn dùng.
- BUSY yêu cầu chờ. Sau TIMEOUT, INCONCLUSIVE, mất kết nối hoặc lỗi Robot, xác nhận job thực đã dừng trước khi làm tiếp. Không tự xóa khóa hoặc gọi ConfirmedIdle. Xem [hướng dẫn lab](SELECTORPROBE.md) về khôi phục thủ công.

## Tài liệu UiPath 2023.10

[Mass Update và manage](https://docs.uipath.com/studio/standalone/2023.10/user-guide/mass-update-command-line-parameters) · [Quản lý dependency](https://docs.uipath.com/studio/standalone/2023.10/user-guide/managing-dependencies) · [Namespaces](https://docs.uipath.com/studio/standalone/2023.10/user-guide/managing-namespaces) · [Test Bench](https://docs.uipath.com/studio/standalone/2023.10/user-guide/test-activities) · [Workflow Analyzer](https://docs.uipath.com/studio/standalone/2023.10/user-guide/about-workflow-analyzer) · [Publish](https://docs.uipath.com/studio/standalone/2023.10/user-guide/about-publishing-automation-projects)
