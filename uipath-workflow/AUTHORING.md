# Tạo XAML theo phiên bản bằng công cụ UiPath

**Quy tắc của MCP 3.2** — Khi cần một activity mới, lấy cấu trúc từ công cụ UiPath và giữ lại workflow chứa scope do Studio lưu. Khi sửa thuộc tính, thay đúng giá trị trên node đã tồn tại. Chỉ viết XML thủ công sau khi đã xác định công cụ và mẫu phù hợp đều thiếu. Luôn xác minh bản sao bằng đúng dòng Studio và Robot.

## 1. Xác định môi trường đích

Mở terminal tại `uipath-workflow/`, dùng Node.js 20.19 trở lên cho MCP. Xem [hướng dẫn cài đặt](README.md) để dùng Node.js 22 trở lên với CLI `uip` từ npm. Chạy các lệnh ngoại tuyến sau.

```powershell
node mcp/smoke.mjs
node mcp/compat.mjs ref-2021 2021.10
node mcp/compat.mjs ref-2022 2022.10
node mcp/verify.mjs examples/ref-template-2021.json --plan
node mcp/verify.mjs examples/ref-config-2022.json --plan
node mcp/config.mjs --toml
```

Ba tham số đầu vào cần đối chiếu với project.json là studioVersion, targetFramework và expressionLanguage. Công cụ đọc đúng khai báo, không chuyển đổi project. Các bài nghiệp vụ cần loại Process, ngôn ngữ VisualBasic.

| Studio | Đích | Ví dụ trong gói |
|---|---|---|
| 2021.10 | Legacy trên .NET Framework. Windows từ 2021.10.6 trên .NET 6 | ref-2021 dùng 21.10.10.0 Legacy |
| 2022.10 | Windows hoặc Legacy | ref-2022 dùng 22.10.18.0 Windows |
| 2023.10 | Windows | ref-demo dùng 23.10.15.0 Windows |
| 2024.10 | Windows, .NET 8 | [ref-2024](studio-work/ref-2024/README.vi.md) dùng 24.10.10.0 Windows |

Windows 2021.10.5 trở xuống có ranh giới .NET 5. Không đổi số phiên bản trong manifest để bỏ qua ràng buộc này. Các ví dụ 2021, 2022 và 2024 dùng System và Excel. Xem [ma trận gói và mẫu REFramework](REFRAMEWORK-DEPENDENCIES.md) trước khi thêm package. Mẫu SelectorProbe cùng lệnh Full và ba công cụ uia_inspect, uia_verify, activity_run dùng web23 mặc định hoặc [web24](UIPATH-2024.md) do người vận hành chọn. Lấy schema activity mới từ CLI trên bản sao của đúng project. Không dùng TFM net6.0 của một package để suy ra project Windows 2024.10 chạy .NET 6.

Để thêm project thật, đăng ký bản sao và các phiên bản đã được phép theo [BUSINESS.md](BUSINESS.md). Ví dụ ref-2021, ref-2022, ref-demo và ref-2024 có sẵn, không cần tạo projects.json cho Plan. Mặc định chỉ cho phép thiết lập ca và build. Trên máy Windows có nhiều bản Studio, chỉ định thư mục theo từng dòng qua biến môi trường của tiến trình MCP. Ví dụ dưới đây minh họa vị trí cài tùy chỉnh, cần dùng thư mục thực chứa UiPath.Studio.CommandLine.exe.

```powershell
$env:UIPATH_STUDIO_DIR_2021_10 = 'C:\RPA\Studio2021'
$env:UIPATH_STUDIO_DIR_2022_10 = 'C:\RPA\Studio2022'
$env:UIPATH_STUDIO_DIR_2023_10 = 'C:\RPA\Studio2023'
$env:UIPATH_STUDIO_DIR_2024_10 = 'C:\RPA\Studio2024'
```

Khi không có biến riêng, worker đọc SELECTORPROBE_STUDIO_DIR rồi dùng cơ chế tìm Studio. Worker loại bản khác dòng, ưu tiên bản vá khớp nếu có nhiều lựa chọn và kiểm tra ngưỡng .6 cho Windows 2021. Kết quả Studio và Robot thực tế lưu trong studio.json và robot.json. Nếu tổ chức yêu cầu đúng bản vá, hãy trỏ thẳng tới thư mục riêng, đối chiếu version, cliVersion và robotVersion.

## 2. Kiểm tra activity trước khi sinh

Dùng MCP trực tiếp hoặc mở `node mcp/call.mjs`. Gửi lần lượt từng dòng trong **cùng một tiến trình**. Thay mã đặt trong dấu < > bằng kết quả vừa nhận. Khi sửa revision, thêm trường revision cho tất cả lời gọi liên quan.

```jsonl
{"name":"project_compatibility","arguments":{"project":"ref-2021","release":"2021.10"}}
{"name":"workflow_open","arguments":{"project":"ref-2021","file":"Framework/InitAllSettings.xaml"}}
{"name":"workflow_inspect","arguments":{"project":"ref-2021","file":"Main.xaml"}}
```

Kiểm tra status của COMPATIBILITY_REPORT. BLOCKED có lỗi tĩnh hoặc thiếu phê duyệt. REVIEW cần xem các cảnh báo cụ thể. NO_STATIC_CONFLICT chỉ có nghĩa là chưa phát hiện xung đột trong phạm vi đã quét. MCP quét tối đa 250 XAML, kể cả nhánh lỗi và Tests. Kiểm tra scanned, total và PARTIAL_SCAN. Bảng ánh xạ activity có giới hạn, xem unmappedActivities, missingMetadata và các workflow có đường dẫn động.

Bộ dữ liệu `mcp/src/nuget.ts` trích metadata từ 26 bản package của nguồn [UiPath Official](https://pkgs.dev.azure.com/UiPath/Public.Feeds/_packaging/UiPath-Official/nuget/v3/index.json). MCP chọn nhóm .NET Framework hoặc Windows rồi đối chiếu các pin trực tiếp với điều kiện phiên bản chính xác và tối thiểu của dependency liền kề. Báo cáo hiển thị các ràng buộc thuộc UiPath. Một số bản 21 và 22 có tài sản nhắm net5.0-windows được Studio dùng cho Windows. Đừng suy ra targetFramework từ tên thư mục thư viện.

Dùng studio_prepare Plan → Analyze khi cần thêm hoặc thay phiên bản đã duyệt. Studio CLI manage thực hiện thay đổi trên bản sao. Package vào từ dependency gián tiếp có thể không xuất hiện trực tiếp trong project.json. Chỉ kết luận restore thành công sau khi kiểm tra Studio và đầu ra build trên máy đích. MCP áp dụng quy tắc bảo thủ với System/UIAutomation mới hơn dòng Studio. Sự khác biệt so với bản vá trong bộ cài chỉ là thông tin tham khảo.

## 3. Lấy XAML mẫu qua CLI chính thức

Có hai bộ công cụ khác nhau.

- **UiPath.Studio.CommandLine.exe** nằm trong thư mục Studio. Trong tài liệu 2021.10–2023.10 đã đối chiếu, các lệnh manage, analyze và publish phục vụ quản lý dependency, phân tích và xuất bản. Chưa thấy lệnh công khai để chèn tùy ý một activity vào State Machine.
- **uip** là CLI mới. Windows dùng [activities get-default-xaml](https://docs.uipath.com/uipath-cli/standalone/latest/user-guide/uip-rpa-activities-get-default-xaml). Với Windows-Legacy, [find-activities](https://docs.uipath.com/uipath-cli/standalone/latest/user-guide/uip-rpa-legacy-find-activities) có thể trả XamlSnippet, XmlnsDeclaration và thông tin đối số. Mỗi máy cần có phiên bản CLI và plugin phù hợp. Dịch vụ Helm của CLI mới có thể hoạt động độc lập với Desktop và bỏ qua studio-dir. Vì vậy kết quả phải qua Studio đích.

Nếu máy đã cài CLI mới, cấu hình UIPATH_UIP_PATH trỏ đến tệp thực thi uip.exe hoặc tệp khởi động .js, .cjs, .mjs của gói CLI chính thức trên Windows. Không dùng tệp .cmd, chuỗi lệnh shell, uipcli.exe hay UiPath.Studio.CommandLine.exe cho biến này. MCP không cài CLI. CLI mới có thể tự tải plugin và restore từ feed theo cấu hình của máy. Chỉ dùng Fetch trong môi trường kiểm thử đã duyệt. Nếu chưa có CLI, chuyển đến mục 4.

```jsonl
{"name":"activity_schema","arguments":{"project":"ref-2021","baseHash":"<baseHash>","className":"UiPath.Excel.Activities.ReadRange","mode":"Plan"}}
{"name":"activity_schema","arguments":{"project":"ref-2021","baseHash":"<baseHash>","className":"UiPath.Excel.Activities.ReadRange","mode":"Fetch","planHash":"<planHash>"}}
```

Xem provider và configured. Plan không chạy CLI, configured chỉ biểu thị cấu hình ban đầu. Fetch chạy trên một bản sao riêng, từ chối manifest bị thay đổi, CLI thất bại, nhiều kết quả hoặc fragment không đọc được. Chỉ dùng class thực có trong package. CLI_SNIPPET_READY kèm jobId và tên thuộc tính nhận diện được. Kết quả chưa chứng minh thành công trong Designer.

Cú pháp mà MCP gọi tương đương các dòng sau, áp dụng theo đích. Không cần chạy thêm lần nữa sau Fetch.

```powershell
uip rpa-legacy find-activities "C:\QA\LegacyCopy" --query ReadRange --exact --output json
uip rpa activities get-default-xaml --activity-class-name UiPath.Excel.Activities.ReadRange --project-dir "C:\QA\WindowsCopy" --output json
```

Để chèn activity, chọn một Sequence đã tồn tại trong workflow phù hợp. Ví dụ minh họa sau giả định project đã có file Bench.xaml, Sequence_1, biến dtSettings đúng kiểu, và file cấu hình. Đừng chèn Read Range lần thứ hai vào mẫu đã có sẵn.

```jsonl
{"name":"workflow_write","arguments":{"project":"orders-qa","file":"Bench.xaml","baseHash":"<baseHash>","compose":{"idRef":"Sequence_1","activityJob":"<jobId từ Fetch cho orders-qa>","properties":{"WorkbookPath":"Data\\Config.xlsx","SheetName":"Settings","DataTable":"[dtSettings]"}}}}
```

MCP gắn activity vào cuối Sequence. Tên thuộc tính phải có trên fragment hoặc trong danh sách đối số mà CLI cung cấp. Nếu property chưa có thông tin, có node phức tạp hoặc đụng ID, dùng mẫu đúng scope từ Designer. Không thêm namespace bằng suy đoán. Chưa tự nối các biến, thêm scope, tạo object repository hoặc cấu hình biểu thức thay người dùng.

## 4. Dùng workflow do Studio lưu và cập nhật node có sẵn

Ưu tiên đường này khi activity đã có trong project, cần scope đặc thù, CLI không hỗ trợ schema hoặc không trả đủ metadata. Dùng Create Test Bench → Save As trong Studio đích hoặc lấy workflow cùng bộ dependency trong chính project. Đóng Studio, nạp lại bản sao đã đăng ký và lấy baseHash mới. Thuộc tính idRef là WorkflowViewState.IdRef của node, khác DisplayName.

Ví dụ dưới đây dùng mẫu có thật trong gói, không cần nhập XML. Quy trình tạo một child mới từ mẫu đọc Settings, đổi DisplayName và giữ các thuộc tính khác.

```jsonl
{"name":"workflow_write","arguments":{"project":"ref-2021","file":"Tests/CheckSettings.xaml","baseHash":"<baseHash>","compose":{"template":"Framework/InitAllSettings.xaml","idRef":"ReadRange_1","properties":{"SheetName":"Settings","DisplayName":"Read test configuration"}}}}
{"name":"workflow_verify","arguments":{"project":"ref-2021","revision":"<revision mới>","file":"Tests/CheckSettings.xaml","baseHash":"<baseHash mới>","mode":"Plan","inputs":{},"expected":{"out_QueueName":"Orders_QA","out_MaxRetries":1}}}
```

Để thay một thuộc tính ngay trên bản sao workflow hiện hữu, bỏ template. Với Invoke Code, chọn đúng node có sẵn thuộc tính Code, giữ Language và các binding, rồi truyền mã vào properties.Code. Kiểm tra lại ngôn ngữ VB/C# mà activity dùng, In/Out và side effects. Không nối dữ liệu lấy từ trang web vào biểu thức.

## 5. Phương án cuối và nghiệm thu

Nếu không có công cụ hay mẫu tương thích, ghi rõ lý do. Các phương thức recipe, edits và xaml yêu cầu `fallback: "no_matching_tool"`. Thiếu trường này nhận TOOL_FIRST. Đây là khai báo của agent, không chứng minh agent đã thử mọi CLI. Recipe là bộ tạo XML cục bộ, không biết mọi schema. autoFix chỉ sửa một số lỗi prefix và binding. MCP vẫn tự dựng file kiểm tra McpVerify.xaml theo profile để gọi workflow trong bản sao. Tệp này không thuộc bản phát hành nghiệp vụ.

Đọc changes.diff, kiểm tra lại project_compatibility, workflow_inspect, Validate Project và Studio Analyze. Dùng workflow_verify Plan → Build rồi workflow_run cho đúng gói và target đã được phép. Chỉ báo đã chạy khi có ACTIVITY_VERIFIED, verified=true và robotRun=true. Xem [quy trình bằng chứng](BUSINESS.md).

## 6. Phạm vi trình duyệt

Trường browser trong workflow_inspect cho biết phạm vi Classic hoặc Modern, cấu hình tìm kiếm, selector động và dấu hiệu iframe. Các giá trị định danh và chuỗi selector được lược bỏ khỏi thống kê. Nếu cấp shareSource thì cửa sổ mã nguồn có thể vẫn chứa giá trị thật.

Đối chiếu [OrgGem/rpa-agent-mcp](https://github.com/OrgGem/rpa-agent-mcp/tree/28933904a5bb2123f5eddf6621e98729d6384081), nhất là [browser-runtime.mjs](https://github.com/OrgGem/rpa-agent-mcp/blob/28933904a5bb2123f5eddf6621e98729d6384081/src/browser-runtime.mjs) và [g0-probe.mjs](https://github.com/OrgGem/rpa-agent-mcp/blob/28933904a5bb2123f5eddf6621e98729d6384081/src/g0-probe.mjs). Tại snapshot này, phần tương tác trình duyệt có xử lý thuộc tính và frame. Chưa tìm thấy parser đầy đủ cho file workflow XAML. MCP 3.2 chỉ tham khảo cách phân biệt ngữ cảnh mục tiêu. Không tự đăng ký native host, thay extension, chạy script DOM hoặc thêm Playwright. Cần xác minh selector bằng UiPath trong phiên trình duyệt thật tương ứng.

### Tài liệu bổ sung

- [Studio 2021.10.6 và thay đổi .NET](https://docs.uipath.com/studio/standalone/2021.10/user-guide/release-notes-2021-10-6)
- [Studio 2021.10, Test Bench](https://docs.uipath.com/studio/standalone/2021.10/user-guide/test-activities)
- [Studio 2022.10, mẫu workflow](https://docs.uipath.com/studio/standalone/2022.10/user-guide/workflow-from-a-template)
- [Studio 2022.10, CLI manage](https://docs.uipath.com/studio/standalone/2022.10/user-guide/mass-update-command-line-parameters)
- [Helm và Desktop](https://github.com/UiPath/skills/blob/main/skills/uipath-rpa/references/cli-reference.md)
- [Robot 2021.10, entry point](https://docs.uipath.com/robot/standalone/2021.10/user-guide/command-line-interface) và [Robot 2022.10](https://docs.uipath.com/robot/standalone/2022.10/admin-guide/command-line-interface)
