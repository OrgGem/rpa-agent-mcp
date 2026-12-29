# RefDemo2024 · Kiểm thử REFramework trên Studio 2024.10

`ref-2024` mô phỏng xử lý đơn hàng bằng một State Machine và dữ liệu giả. Dùng mẫu này để kiểm tra một giao dịch, đọc cấu hình Excel hoặc chạy cả lô. Tên Queue trong workbook chỉ là nhãn. Mẫu không gọi Orchestrator, mở trình duyệt hay gửi dữ liệu ra ngoài.

## Phiên bản và dependency

| Thành phần | Giá trị cần đối chiếu |
|---|---|
| [project.json](project.json) | `studioVersion=24.10.10.0`, `schemaVersion=4.0`, `targetFramework=Windows`, `expressionLanguage=VisualBasic`, `outputType=Process` |
| [Môi trường Windows](https://docs.uipath.com/studio/standalone/2024.10/user-guide/about-automation-projects) | .NET 8, Studio và Robot dòng 2024.10 |
| [Main.xaml](Main.xaml) và [Process.xaml](Process.xaml) | `UiPath.System.Activities` ghim tại `[24.10.7]` để gọi workflow con và xử lý lỗi nghiệp vụ |
| [Framework/InitAllSettings.xaml](Framework/InitAllSettings.xaml) | `UiPath.Excel.Activities` ghim tại `[2.24.4]` cho `Read Range Workbook` |
| [Data/Config.xlsx](Data/Config.xlsx) | Sheet `Settings`, hai khóa `QueueName=Orders_QA` và `MaxRetryNumber=1` |

Các phiên bản gói lấy từ [bộ cài Studio 2024.10.10](https://docs.uipath.com/studio/standalone/2024.10/release-notes/2024-10-10). [Template REFramework của UiPath](https://docs.uipath.com/studio/standalone/2024.10/user-guide/robotic-enterprise-framework) còn dùng UIAutomation. Mẫu thu gọn này chỉ cần System và Excel. Khi mở rộng, đối chiếu activity thật với [bảng dependency](../../REFRAMEWORK-DEPENDENCIES.md) và lấy mẫu activity bằng [CLI hoặc Studio đúng phiên bản](../../AUTHORING.md).

Ba workflow dùng lại logic của [mẫu Windows VB 2022](../ref-2022/README.vi.md) trong repo. Metadata Windows đã được đối chiếu với [manifest REFramework 24.10.1.0](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/project.json), [Invoke Workflow File](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/Main.xaml) và [Read Range](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/Framework/InitAllSettings.xaml) của một project cộng đồng. Mẫu dùng `System.Private.CoreLib` cho các kiểu cơ sở và `System.Data.Common` cho `DataTable`. Cần kiểm tra lại bằng Studio, nguồn NuGet và Robot trên máy đích.

## Luồng xử lý

1. **Init** đọc `Settings` một lần, kiểm tra khóa trùng hoặc thiếu và giới hạn thử lại từ 0 đến 3. Khi vào lại Init sau lỗi kỹ thuật, giữ vị trí giao dịch và số lần thử.
2. **Get Transaction Data** đọc phần tử tại `itemIndex`. Nếu hết dữ liệu, chuyển sang End Process.
3. **Process Transaction** gọi `Process.xaml` với `in_Code` và `in_Attempt`. Thành công hoặc lỗi nghiệp vụ sẽ chuyển đến phần tử kế tiếp. Lỗi kỹ thuật đưa luồng về Init và chỉ thử lại cùng mục khi còn lượt.
4. **End Process** đóng phiên mô phỏng rồi gán `out_Summary`. Cờ `cleanup=True` chỉ xác nhận phiên mô phỏng đã đóng.

Với cấu hình mặc định và đầu vào `OK|REJECT|TRANSIENT|FAIL`, bốn giao dịch tạo sáu lần gọi `Process.xaml`. `TRANSIENT` thành công lần hai, `FAIL` lỗi cả hai lần. Kết quả mong đợi trong `out_Summary` là `success=2|business=1|system=1|retries=2|cleanup=True`.

## Lập kế hoạch ngoại tuyến

Sau khi [thiết lập MCP](../../README.md), mở PowerShell ở `uipath-workflow/` và chạy lần lượt.

```powershell
node mcp/compat.mjs ref-2024 2024.10
node mcp/verify.mjs examples/ref-order-2024.json --plan
node mcp/verify.mjs examples/ref-config-2024.json --plan
node mcp/verify.mjs examples/ref-batch-2024.json --plan
```

Đọc `errors`, `warnings` và `missingMetadata` trong báo cáo tương thích. Dừng nếu `status=BLOCKED`. `TEST_PLAN_READY` cùng `verified=false` và `robotRun=false` xác nhận việc chuẩn bị ca trên bản sao. Studio và Robot chưa chạy.

| Ca kiểm tra | Kỳ vọng |
|---|---|
| [ref-order-2024](../../examples/ref-order-2024.json) | `OK` ở lần 1 trả `out_Status=SUCCESS` |
| [ref-reject-2024](../../examples/ref-reject-2024.json) | `REJECT` ném `UiPath.Core.BusinessRuleException` |
| [ref-system-2024](../../examples/ref-system-2024.json) | `FAIL` ném `System.InvalidOperationException` |
| [ref-config-2024](../../examples/ref-config-2024.json) | `out_QueueName=Orders_QA` và `out_MaxRetries=1` |
| [ref-empty-2024](../../examples/ref-empty-2024.json) | Bốn bộ đếm bằng 0, `cleanup=True` |
| [ref-batch-2024](../../examples/ref-batch-2024.json) | Kết quả đủ bốn giao dịch như trên |
| [ref-template-2024](../../examples/ref-template-2024.json) | Tạo `Tests/CheckSettings.xaml` từ mẫu trong project, giữ kỳ vọng của ca cấu hình |
| [normalize-2024](../../examples/normalize-2024.json) | Bài thử phương án dự phòng `recipe` và `edits`. Chuẩn hóa chuỗi thành `VN-2046` |

## Thử một lần trên Windows

1. Mở bản sao `project.json` trong Studio 2024.10. Kiểm tra restore đúng hai phiên bản gói, dùng **Validate Project** rồi đóng Studio. Nếu cài ở vị trí riêng, đặt `$env:UIPATH_STUDIO_DIR_2024_10` đến thư mục chứa Studio CLI và Robot trước khi mở Codex.
2. Để kiểm tra Studio riêng, dùng `node mcp/verify.mjs examples/ref-order-2024.json --build`. `TEST_BUILT` chỉ xác nhận gói thử đã tạo.
3. Để chạy Robot sau khi duyệt, ghép mục `ref-2024` trong [projects.2024.json](../../mcp/projects.2024.json) vào mảng `mcp/projects.json`, giữ nguyên các mục khác. Mẫu chỉ cho phép `Process.xaml`. Với ca khác, người vận hành phải duyệt từng tệp đích, workflow con và các tác động liên quan.
4. Lập lại Plan cho ca `ref-order-2024` và kiểm tra `robotEnabled=true`. Chọn agent **hoặc** chạy `node mcp/verify.mjs examples/ref-order-2024.json --run`. Lệnh tự lập Plan, Build và gọi Robot một lần.
5. Chỉ xác nhận thành công khi nhận `ACTIVITY_VERIFIED`, `verified=true`, `robotRun=true` và tất cả `checks[].passed=true`. Xem [bằng chứng và xử lý lỗi](../../BUSINESS.md). Nếu phiên bị gián đoạn, xác minh trạng thái job trước khi thử lại. Đặt `robotTargets` về `[]` để thu hồi quyền sau thử nghiệm.

Có thể yêu cầu agent thử ngoại tuyến ngay trong Codex.

> $uipath-selectorprobe Kiểm tra ref-2024 trên 2024.10. Dùng workflow_open đọc State Machine trong Main.xaml, xác định workflow nạp cấu hình và kiểm tra ReadRange_1. Lập Plan cho examples/ref-template-2024.json trên một revision riêng. Báo đường dẫn bản sao, diff và trạng thái kiểm tra. Dừng trước Build và không đổi quyền Robot.
