# UiPath 2024.10 trên Windows

[Bắt đầu từ bản clone](README.md) · [Cấu hình MCP](MCP.md) · [Các ca REFramework](studio-work/ref-2024/README.vi.md) · [Lấy selector trên Edge](SELECTORPROBE.md)

Bản 3.2 thêm **2024.10 LTS, Windows, VisualBasic**. Chọn một trong hai luồng bên dưới hoặc dùng cả hai. Ví dụ chạy từ thư mục `uipath-workflow/`. Các mẫu đã qua kiểm tra tĩnh và kiểm thử mô phỏng. Cần nghiệm thu trên máy Windows có cài UiPath trước khi dùng trong nghiệp vụ.

| Muốn làm gì | Cách chọn | Dependency ghim trực tiếp |
|---|---|---|
| Đọc, sửa, build hay thử giao dịch | Bí danh `ref-2024`, mở [project.json](studio-work/ref-2024/project.json) | System 24.10.7 và Excel 2.24.4 |
| Lấy và xác minh selector bằng activity UiPath | Bí danh `probe`, đặt `SELECTORPROBE_PROFILE=web24` trước khi mở MCP, dùng [SelectorProbe24](SelectorProbe24/project.json) | System 24.10.7 và UIAutomation 24.10.12 |

Project nghiệp vụ được nhận diện qua `project.json` của từng bản sao. Biến chọn lab chỉ điều khiển `probe` và các công cụ web trong phiên đó. Nếu bỏ biến này, lab dùng `web23` như bản 3.1. Đổi profile cần mở phiên MCP mới. Không sửa `studioVersion` để chuyển đổi một project cũ. Cấu hình 2024 hiện chưa nhận 2024.4, Windows-Legacy, Cross-platform hoặc C#.

## 1. Chuẩn bị máy và kiểm tra kết nối

Dùng [README, bước 1–3](README.md) để clone, kết nối Codex và kiểm tra skill trong repo. Nếu đã cài bản 3.1, cập nhật nhánh `feature/uipath-workflow-authoring` bằng `git pull --ff-only` khi thư mục làm việc sạch. Chạy `node mcp/config.mjs --toml`, ghép hai tên `SELECTORPROBE_PROFILE` và `UIPATH_STUDIO_DIR_2024_10` vào `env_vars` của khối `[mcp_servers.uipath_selectorprobe]` hiện có. Khi client không truyền biến môi trường, xem [ví dụ cấu hình cố định](MCP.md). Giữ riêng các thiết lập cho 2021–2023.

Trên máy QA, chuẩn bị Studio và Robot đã kích hoạt cùng dòng 2024.10, runtime cho project Windows .NET 8 và nguồn NuGet có các gói ở bảng trên. Dùng Windows PowerShell 5.1, mở khóa desktop và chạy cùng tài khoản với Robot. Đổi đường dẫn dưới đây theo máy. Nếu đang đặt `SELECTORPROBE_CLI` của 2023, bỏ biến đó trong phiên này hoặc thay bằng bản 24.10.

```powershell
$env:SELECTORPROBE_PROFILE = 'web24'
$env:UIPATH_STUDIO_DIR_2024_10 = 'C:\Program Files\UiPath\Studio'
foreach ($app in 'UiPath.Studio.exe', 'UiPath.Studio.CommandLine.exe', 'UiRobot.exe') {
    (Get-Item -LiteralPath (Join-Path $env:UIPATH_STUDIO_DIR_2024_10 $app) -ErrorAction Stop).VersionInfo |
        Select-Object FileName, ProductVersion
}
node mcp/smoke.mjs --static
node mcp/compat.mjs ref-2024 2024.10
node mcp/verify.mjs examples/ref-order-2024.json --plan
```

Kết quả trên bản clone sạch gồm `MCP_OK` với 17 công cụ và `web24`, `STATIC_OK`, `NO_STATIC_CONFLICT` rồi `TEST_PLAN_READY` với `robotRun=false` và `verified=false`. Máy chỉ có Node.js có thể chạy `node mcp/smoke.mjs` không kèm `--static`, tiếp theo là hai lệnh cuối. Mở `codex` từ đúng cửa sổ PowerShell đã đặt biến và dùng yêu cầu sau.

> $uipath-selectorprobe Gọi project_inspect và kiểm tra required.profile=web24. Mở ref-2024, kiểm tra Windows VB và dependency của Process.xaml. Dùng examples/ref-order-2024.json lập Plan. Trả lại phiên bản, cảnh báo, planHash và robotEnabled. Dừng trước Build và Robot.

## 2. Thử một giao dịch bằng Studio CLI và Robot

1. Mở **bản sao** của `studio-work/ref-2024/project.json` trong Studio 2024.10. Kiểm tra restore và Validate Project rồi đóng project. Đọc [Process.xaml](studio-work/ref-2024/Process.xaml) và [đầu vào, kỳ vọng](examples/ref-order-2024.json). Ca này yêu cầu `in_Code="OK"`, `in_Attempt=1` và `out_Status="SUCCESS"`.
2. Để thử riêng Studio CLI, chạy `node mcp/verify.mjs examples/ref-order-2024.json --build`. `TEST_BUILT` và `packageHash` xác nhận đã đóng gói, chưa chạy Robot. Có thể bỏ qua bước riêng này khi dùng `--run`.
3. Mặc định danh sách đích Robot trống. Sau khi duyệt ca thử, xem [cấu hình cấp quyền](mcp/projects.2024.json). Mẫu cho phép chia sẻ nguồn và kết quả với agent, chỉ cho chọn `Process.xaml` làm đích. Quyền này không cô lập các workflow con. Nếu đã có `mcp/projects.json`, ghép riêng mục `ref-2024` vào mảng, giữ lại project khác và tránh trùng tên. Nếu chưa có, tạo tệp bằng lệnh sau.

```powershell
[IO.File]::Copy((Resolve-Path .\mcp\projects.2024.json).Path, (Join-Path $PWD.Path 'mcp\projects.json'), $false)
```

Mở lại MCP và chạy lại Plan, kiểm tra `robotEnabled=true`. Trên máy được phép chạy thử, dùng **một** trong hai cách.

- **Terminal** chạy `node mcp/verify.mjs examples/ref-order-2024.json --run`.
- **Agent** gọi `workflow_open`, `workflow_verify` với Plan rồi Build bằng `planHash` vừa nhận, sau đó `workflow_run` đúng một lần với `buildJob` và `packageHash` trong cùng phiên.

Chỉ công nhận `ACTIVITY_VERIFIED` khi `robotRun=true`, `verified=true` và mọi `checks[].passed=true`. Kiểm tra `studio.json`, `robot.json` và `actual.json` trong `%LOCALAPPDATA%\SelectorProbe\mcp-jobs\<buildJob>\`. Khi thiếu bằng chứng, kiểm tra trạng thái job trước khi cân nhắc chạy lại. Đặt `robotTargets` về `[]` để thu hồi quyền. [Bảy ca khác](studio-work/ref-2024/README.vi.md) có thể lập Plan ngay. Việc chạy thêm đích như `Main.xaml` cần được duyệt riêng.

## 3. Nghiệm thu SelectorProbe trên Edge

Cài và bật extension UiPath trên Edge. Đóng tab lab cũ, để trống `127.0.0.1:18763`. Lệnh dưới đây tự mở trang mẫu cục bộ và có thao tác nhập, bấm trên dữ liệu giả. Không chạy song song với phiên Robot khác.

```powershell
node mcp/smoke.mjs --full
```

Cần thấy cả `FULL_PASS` (7/7 rồi 9/9) và `LAB_OK`. Đối chiếu `webProfile=web24` trong báo cáo. Với tab đã đăng ký ngoài lab, chỉ dùng scope đọc đã duyệt. Khi nhiều phần tử cùng khớp, xem thuộc tính của từng ứng viên, làm rõ mục tiêu với người dùng nếu còn mơ hồ, rồi kiểm tra lại bằng activity UiPath. Không tự bấm thử trên ứng dụng thật.

Nếu chỉ cần chạy hai bộ ca bằng PowerShell, chọn lệnh dưới đây **thay cho** smoke đầy đủ. Lệnh trực tiếp cần `-WebProfile web24`. Các tệp `.cmd` cũ vẫn dùng lab 2023.10.

```powershell
powershell.exe -NoProfile -File .\tools\Invoke-Verification.ps1 -WebProfile web24 -Mode Full -StudioDir $env:UIPATH_STUDIO_DIR_2024_10
```

Dùng `-Mode Static` để chỉ kiểm tra tệp, `Build` để đóng gói hoặc `ReadOnly` để chạy 7 ca chỉ đọc. Xem [cách đọc bằng chứng và xử lý lỗi](SELECTORPROBE.md). Không dùng lại package, selector ID hay báo cáo giữa các phiên bản.

## 4. Thêm activity vào project nghiệp vụ

- [Hướng dẫn tạo XAML](AUTHORING.md) dùng `activity_schema` ở Plan trước. Khi cần Fetch, cài `@uipath/cli` theo [README](README.md), trỏ `UIPATH_UIP_PATH` đến entry của `uip` và chọn đúng package, phiên bản và target. Nếu CLI không cung cấp đúng metadata, dùng mẫu do Studio 2024.10 lưu trong project. Giữ namespace, import và các kiểu đối số. Chỉ viết trực tiếp khi đã loại trừ hai cách trên hoặc cần Invoke Code.
- `UiPath.Studio.CommandLine.exe` xử lý dependency, Analyze và đóng gói trên bản sao. Lập kế hoạch bằng `studio_prepare` và duyệt thay đổi theo [quy trình nghiệp vụ](BUSINESS.md). Chọn package đúng theo [bảng phiên bản](REFRAMEWORK-DEPENDENCIES.md). Việc có sẵn thông tin một package không tự cấp quyền cài.
- Riêng lab có thể chọn `uipcli.exe` của UiPath.CLI.Windows 24.10 qua `SELECTORPROBE_CLI` hoặc `-CliPath` để phân tích thêm và đóng gói. Mặc định dùng Studio CLI. `UiRobot.exe` thực thi gói đã kiểm tra và trả bằng chứng.

## Nguồn đối chiếu

- [Studio 2024.10.1 và chuyển sang .NET 8](https://docs.uipath.com/studio/standalone/2024.10/release-notes/2024-10-1) và [phiên bản activity đi kèm 2024.10.10](https://docs.uipath.com/studio/standalone/2024.10/release-notes/2024-10-10).
- [Cập nhật dependency bằng Studio CLI](https://docs.uipath.com/studio/standalone/2024.10/user-guide/mass-update-command-line-parameters) và [Robot CLI 2024.10](https://docs.uipath.com/robot/standalone/2024.10/admin-guide/command-line-interface).
- [Phạm vi đã kiểm thử và những bước cần Windows](KIEM_THU.md).
