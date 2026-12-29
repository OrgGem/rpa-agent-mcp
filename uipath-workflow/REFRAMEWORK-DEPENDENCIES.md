# REFramework và các gói activity của UiPath 2021.10, 2022.10, 2023.10 và 2024.10

**Khi sửa một dự án đang vận hành, giữ phiên bản đã được duyệt trong `project.json`.** Đối chiếu thêm XAML của tất cả workflow con, dự án thư viện và kết quả khôi phục package trên máy đích. Khi tạo dự án mới, lấy mẫu Robotic Enterprise Framework trong bản Studio đích làm điểm xuất phát. Hãy so sánh ba nguồn gồm danh mục gói đi kèm Studio, dependency trực tiếp của dự án và các ràng buộc NuGet của từng gói.

## 1. Bộ cài Studio cung cấp những phiên bản nào?

Mỗi hàng dẫn tới ghi chú chính thức của **một bản vá cụ thể**. Bảng ghi các phiên bản trên nguồn cục bộ của bộ cài MSI. Tên cột ghép theo dạng `UiPath.<tên cột>.Activities`. Ví dụ, cột Excel ứng với `UiPath.Excel.Activities`.

| Studio và nguồn | System | UIAutomation | Excel | Testing | Mail |
|---|---|---|---|---|---|
| [2021.10.10](https://docs.uipath.com/studio/standalone/2021.10/user-guide/release-notes-2021-10-10) | 21.10.6 | 21.10.8 | 2.11.4 | 1.4.6 | 1.12.3 |
| [2022.10.18](https://docs.uipath.com/studio/standalone/2022.10/user-guide/release-notes-2022-10-18) | 22.10.8 | 22.10.11 | 2.16.4 | 22.10.4 | 1.20.3 |
| [2023.10.15](https://docs.uipath.com/studio/standalone/2023.10/release-notes/2023-10-15) | 23.10.6 | 23.10.17 | 2.22.4 | 23.10.1 | 1.21.1 |
| [2024.10.10](https://docs.uipath.com/studio/standalone/2024.10/release-notes/2024-10-10) | 24.10.7 | 24.10.12 | 2.24.4 | 24.10.4 | 1.24.2 |

Bản vá thay đổi danh mục. Chẳng hạn [2022.10.5](https://docs.uipath.com/studio/standalone/2022.10/user-guide/release-notes-2022-10-5) đi kèm System 22.10.4 và UIAutomation 22.10.5. Agent cần đọc cả phần số sau `.10`. Không gán đồng loạt phiên bản Studio cho mọi package.

Ba mẫu 2021, 2022 và 2024 khai báo trực tiếp **System và Excel**. Khi vào Init lần đầu, Main gọi `Framework/InitAllSettings.xaml` để đọc `Data/Config.xlsx`. Ca `ref-config` đối chiếu QueueName bằng Orders_QA và MaxRetryNumber bằng 1. Mẫu 2023 chỉ cần System. Cả bốn mẫu mô phỏng giao dịch bằng dữ liệu trong bộ nhớ và kiểm tra bốn trạng thái, phân loại lỗi, retry và cleanup. Mỗi dự án dùng VB và có `Main.xaml` cùng `Process.xaml`.

| Thư mục | studioVersion | targetFramework | System khai báo | Excel khai báo | Ca kiểm tra cả lô |
|---|---|---|---|---|---|
| [ref-2021](studio-work/ref-2021/project.json) | 21.10.10.0 | Legacy | `[21.10.6]` | `[2.11.4]` | [ref-batch-2021.json](examples/ref-batch-2021.json) |
| [ref-2022](studio-work/ref-2022/project.json) | 22.10.18.0 | Windows | `[22.10.8]` | `[2.16.4]` | [ref-batch-2022.json](examples/ref-batch-2022.json) |
| [ref-demo](studio-work/ref-demo/project.json) | 23.10.15.0 | Windows | `[23.10.6]` | — | [ref-batch.json](examples/ref-batch.json) |
| [ref-2024](studio-work/ref-2024/project.json) | 24.10.10.0 | Windows | `[24.10.7]` | `[2.24.4]` | [ref-batch-2024.json](examples/ref-batch-2024.json) |

[Template REFramework của Studio 2024.10](https://docs.uipath.com/studio/standalone/2024.10/user-guide/robotic-enterprise-framework) có ba dependency mặc định gồm System, Excel và UIAutomation. [Ví dụ ref-2024](studio-work/ref-2024/README.vi.md) chỉ dùng hai gói đầu vì không thao tác trên giao diện. Đối với dự án thực, xem thêm cả nhánh chụp ảnh khi gặp lỗi và các workflow kiểm thử trước khi kết luận có thể bỏ một gói.

Một lần chạy thành công của ví dụ chỉ kiểm chứng các bước mà ví dụ gọi. Cần kiểm thử thêm Excel, Queue, selector, chụp ảnh và gửi thư nếu dự án thật sử dụng chúng. Máy chạy Robot phải có quyền truy cập cả các package phụ thuộc. Không đưa toàn bộ danh mục MSI vào `approved` chỉ để vượt qua bước kiểm tra.

## 2. Những gói nào thực sự xuất hiện trong dự án REFramework?

Đã đối chiếu manifest, State Machine, các workflow trong Framework và tệp kiểm thử cấu hình của bốn dự án cộng đồng tại các commit cố định. Mỗi dự án đều có bốn dependency trực tiếp theo bảng và không khai báo Mail. Các con số minh họa dữ liệu đầu vào mà agent có thể gặp. Chúng chưa được nghiệm thu bằng Robot trong gói này.

| Dự án và manifest | Studio, đích | System | UIAutomation | Excel | Testing |
|---|---|---|---|---|---|
| [UIPath_ReframeWorkDemo](https://github.com/aasim2390/UIPath_ReframeWorkDemo/blob/7c384cbeca288867f76c471d3ff4f91819b8fb3a/project.json) | 21.10.4.0, Legacy | 21.10.3 | 21.10.4 | 2.11.4 | 1.4.4 |
| [KRI_REFramework](https://github.com/kodeindra/KRI_REFramework/blob/0223b077647f189947750722bd207ccb01a94256/project.json) | 22.10.4.0, Windows | 22.10.4 | 22.10.4 | 2.16.1 | 22.10.1 |
| [UiPath-Academy-REF-With-Queue-UiDemo](https://github.com/infonaren/UiPath-Academy-REF-With-Queue-UiDemo/blob/f91029329157e484b1eff92b25b5e2e53e9ab32f/project.json) | 23.10.0.0, Windows | 23.10.2 | 23.10.3 | 2.22.2 | 23.10.0 |
| [OpenCart-Dispatcher](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/project.json) | 24.10.1.0, Windows | 24.10.4 | 24.10.3 | 2.23.5 | 24.10.1 |

Với OpenCart, [Main.xaml](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/Main.xaml) gọi [InitAllSettings](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/Framework/InitAllSettings.xaml) có `ui:ReadRange`. [Bài thử cấu hình](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/Tests/InitAllSettingsTestCase.xaml) dùng `uta:VerifyExpression` của Testing. Các phiên bản đều khác hàng MSI 2024.10.10 ở mục 1. Hãy giữ đúng bộ gói đã duyệt của dự án khi lập kế hoạch và xác minh trên Studio đích.

Đối với bản 22.10.4.0 ở hàng thứ hai, hãy giữ Excel 2.16.1 nếu dự án và chính sách đã chọn phiên bản này. Chỉ nâng lên 2.16.4 khi có lý do, được duyệt và đã thử lại các workflow liên quan.

[Kho mẫu lịch sử của UiPath](https://github.com/UiPath/ReFrameWork/blob/9778e76f06899eb9b5def1570fadd0fe6b8bddf2/project.json) có trường phiên bản 2016.2 và danh sách dependency trống. Dùng kho này để tham khảo cách điều phối. Để quyết định phiên bản gói, xem mẫu đi kèm Studio đích và dự án hiện hành.

## 3. Từ activity suy ra dependency cần kiểm tra

Cả bốn dự án cộng đồng đều gọi `Framework/Process.xaml`. Trong OpenCart, [Process](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/Framework/Process.xaml) gọi tiếp [OpenCart-AddingToQueue.xaml](https://github.com/RoboticRider/OpenCart-Dispatcher/blob/525180cbdd247246e1c94ad570aa0d9f6575a2c1/OpenCart-AddingToQueue.xaml). Workflow này dùng `ui:BulkAddQueueItems`, nên phải kiểm tra đích ghi và dùng Queue thử riêng trước khi chạy. Các ví dụ nhỏ của MCP dùng `Process.xaml` ngay tại thư mục gốc. Mở `project.json`, theo đường dẫn trong Invoke Workflow File và kiểm tra các tệp ở nhánh lỗi lẫn nhánh kiểm thử. Chỉ đọc `Main.xaml` dễ bỏ sót ít nhất Excel, Testing và UIAutomation.

| Khu vực trong luồng | Dấu hiệu trong XAML | Gói và cách thử |
|---|---|---|
| Điều phối | StateMachine, State, Transition, Assign, If, TryCatch | Các cấu trúc Workflow Foundation. Kiểm tra kiểu biến và chuyển trạng thái. Không tìm package riêng tên StateMachine. |
| Main và gọi workflow con | `ui:InvokeWorkflowFile`, `ui:LogMessage`, `ui:ShouldStop`, `ui:AddLogFields` | System. Kiểm tra đường dẫn, tên, chiều và kiểu đối số. Xem [Main của bản 2021](https://github.com/aasim2390/UIPath_ReframeWorkDemo/blob/7c384cbeca288867f76c471d3ff4f91819b8fb3a/Main.xaml). |
| Đọc Config.xlsx | `ui:ReadRange`, `ui:ForEachRow`, `ui:GetRobotAsset` | Excel cho Read Range Workbook. System cho vòng lặp và lấy Asset. Thử riêng một bảng giả rồi một Asset thử. Xem [InitAllSettings của bản 2022](https://github.com/kodeindra/KRI_REFramework/blob/0223b077647f189947750722bd207ccb01a94256/Framework/InitAllSettings.xaml). |
| Nhận và chốt giao dịch | `ui:GetQueueItem`, `ui:RetryScope`, `ui:SetTransactionStatus` | System. Giữ kiểu QueueItem qua các workflow. Dùng Queue thử, kiểm tra mã tham chiếu, trạng thái sau chốt và số lần retry. Xem [nhận](https://github.com/infonaren/UiPath-Academy-REF-With-Queue-UiDemo/blob/f91029329157e484b1eff92b25b5e2e53e9ab32f/Framework/GetTransactionData.xaml) và [chốt giao dịch](https://github.com/infonaren/UiPath-Academy-REF-With-Queue-UiDemo/blob/f91029329157e484b1eff92b25b5e2e53e9ab32f/Framework/SetTransactionStatus.xaml). |
| Ứng dụng và giao diện | Classic có `ui:WindowScope`, `ui:Click`, `ui:TypeInto`. Modern thường có `uix:NApplicationCard`, `uix:NClick`. | UIAutomation. Giữ nguyên scope, target và selector theo XAML do đúng Studio và package lưu. Xem [Process Classic](https://github.com/aasim2390/UIPath_ReframeWorkDemo/blob/7c384cbeca288867f76c471d3ff4f91819b8fb3a/Framework/Process.xaml). |
| Nhánh lỗi | `ui:TakeScreenshot` hoặc thao tác trên cửa sổ | Kiểm tra UIAutomation ngay cả khi Process chỉ xử lý dữ liệu. Gây lỗi có kiểm soát trên màn hình giả và kiểm tra nơi lưu ảnh. Xem [TakeScreenshot](https://github.com/kodeindra/KRI_REFramework/blob/0223b077647f189947750722bd207ccb01a94256/Framework/TakeScreenshot.xaml). |
| Kiểm thử của template | `uta:VerifyExpression`, `uta:VerifyExpressionWithOperator` | Testing. Kiểm tra cả thư mục Tests và namespace CLR thực. Xem [InitAllSettingsTestCase](https://github.com/kodeindra/KRI_REFramework/blob/0223b077647f189947750722bd207ccb01a94256/Tests/InitAllSettingsTestCase.xaml). |
| Thông báo nếu dự án có dùng | Send SMTP Mail Message hoặc Send Outlook Mail Message thuộc gói Mail | Mail. Nếu dự án dùng Microsoft 365 hoặc thư viện nội bộ, tra đúng assembly. Kiểm tra bằng hộp thư thử. Không tự gửi khi chỉ đang kiểm tra dependency. |

**Cẩn thận với tên hiển thị và prefix.** Nhiều gói dùng chung `ui:`. [Read Range Workbook](https://docs.uipath.com/activities/other/latest/productivity/read-range) ánh xạ tới `UiPath.Excel.Activities.ReadRange`, nhận đường dẫn workbook. [Read Range](https://docs.uipath.com/activities/other/latest/productivity/excel-read-range) ánh xạ tới `UiPath.Excel.Activities.ExcelReadRange` và cần Excel Application Scope hoặc Use Excel File phù hợp. Với hoạt động Modern, lấy cả scope và kiểu tham chiếu từ bản Studio đích. Đối chiếu từng tên lớp với phiên bản cài thực tế trước khi thay thế. Khai báo thêm xmlns hoặc VB Imports không cài package.

## 4. Kiểm tra dependency gián tiếp trước khi nâng hoặc hạ phiên bản

Dữ liệu sau lấy từ phần `dependencies/group` trong `.nuspec` của các phiên bản ở mục 1 và 2 trên [nguồn UiPath Official](https://pkgs.dev.azure.com/uipath/Public.Feeds/_packaging/UiPath-Official/nuget/v3/index.json). Đây là một số ràng buộc để chẩn đoán. Cây khôi phục đầy đủ còn phụ thuộc nhóm đích, feed và các thư viện trong dự án. Theo [quy tắc NuGet](https://learn.microsoft.com/en-us/nuget/concepts/package-versioning), `[v]` yêu cầu đúng phiên bản, còn một số phiên bản trần trong dependency NuGet đặt cận dưới bao gồm cả giá trị đó.

| Mẫu | Quan hệ đã đọc từ metadata | Cách xử lý |
|---|---|---|
| 2021 Legacy | UIAutomation 21.10.8 yêu cầu `UiPath [21.10.49.13436]`. System 21.10.6 yêu cầu Newtonsoft.Json ≥ 11.0.2 còn Testing 1.4.6 yêu cầu ≥ 13.0.1. | Kiểm tra đúng phiên bản gói UiPath. Nếu thêm Testing, kiểm tra lại cách thư viện cũ dùng JSON. |
| 2021 Excel | Excel 2.11.4 trong nhóm .NET Framework yêu cầu ClosedXML ≥ 0.87.1 và DocumentFormat.OpenXml ≥ 2.5.0. Nhóm net5.0-windows cùng gói yêu cầu ≥ 0.95.4 và ≥ 2.12.1. | Khi đổi target, khôi phục lại và thử đọc Config.xlsx, kể cả kiểu ngày, ô trống và tiêu đề cột. |
| 2022 Windows | UIAutomation 22.10.11 yêu cầu `UiPath [22.10.136.43035]`. System 22.10.8 yêu cầu UiPath.Platform ≥ 22.10.2, Excel 2.16.4 yêu cầu ≥ 22.4.0. Nếu thêm Mail 1.20.3, cận dưới của Platform từ Mail là 23.4.1. | Đừng ép mọi dependency gián tiếp về 22.10. Kiểm tra kết quả restore trên máy Studio và máy Robot khi bổ sung Mail. |
| 2023 Windows | UIAutomation 23.10.17 yêu cầu `UiPath.UIAutomation.Activities.Runtime [23.10.17]`. System 23.10.6 yêu cầu UiPath.System.Activities.Runtime ≥ 23.10.6. System và Testing 23.10.1 lần lượt yêu cầu UiPath.CodedWorkflows ≥ 23.10.3 và ≥ 23.10.4. | Kiểm tra khả năng tải các gói runtime trên feed. Để Studio khôi phục dependency gián tiếp. Tránh tự thêm từng gói runtime vào manifest. |
| 2024 Windows, System và Excel | System 24.10.7 yêu cầu `UiPath.Platform` ≥ 24.11.1 và `UiPath.System.Activities.Runtime` ≥ 24.10.7. Excel 2.24.4 yêu cầu `UiPath.Platform` ≥ 24.10.3, `UiPath.CodedWorkflows` ≥ 24.10.1 và `UiPath.OfficeLibs` ≥ 1.0.0. | Trong `ref-2024`, cận dưới chung của Platform từ hai gói là 24.11.1. Phiên bản này thuộc dependency gián tiếp. Giữ dòng Studio ở 2024.10 và kiểm tra nguồn NuGet có thể khôi phục gói. |
| 2024 Windows, UIAutomation và gói tùy chọn | UIAutomation 24.10.12 ghim cả `UiPath.UIAutomation.Activities.Runtime` và `UiPath.UIAutomation.Activities.Design.RecoveryPanel` ở `[24.10.12]`. Testing 24.10.4 và Mail 1.24.2 cùng yêu cầu `UiPath.Platform` ≥ 24.11.1. | Kiểm tra cả hai gói con đúng bản vá nếu Studio thiếu metadata của UIAutomation. Chỉ thêm Testing hoặc Mail khi chức năng đòi hỏi. |
| OpenCart, Studio 24.10.1.0 | Nhóm Windows của System 24.10.4 và Excel 2.23.5 yêu cầu `UiPath.Platform` ≥ 24.10.3. Testing 24.10.1 yêu cầu ≥ 23.4.0. UIAutomation 24.10.3 ghim Runtime ở `[24.10.3]`. | Đối chiếu gói Runtime với UIAutomation mà project đã ghim. Khi nâng System lên 24.10.7, phải đánh giá lại khả năng khôi phục Platform và các thư viện liên quan. |

**Phân biệt runtime và nhóm dependency.** Dự án Windows trong [Studio 2024.10](https://docs.uipath.com/studio/standalone/2024.10/user-guide/about-automation-projects) chạy trên **.NET 8**. Trong chín phiên bản package ở hai hàng 2024 của mục 1 và 2, nhóm dependency Windows đọc từ `.nuspec` mang tên `net6.0-windows7.0`. Vì vậy báo cáo có thể ghi `tfm=net6.0-windows7.0` trong từng package cùng với `targetFramework=Windows` của dự án. Giữ nguyên manifest, xem [metadata ngoại tuyến](mcp/src/nuget.ts) và kiểm tra restore thật trên Studio đích. Báo cáo tĩnh xét quan hệ trực tiếp từ các nhóm đã lưu và không xác nhận đã tải được toàn bộ cây phụ thuộc.

Các tên `net5.0-windows` và `net6.0-windows` trong NuGet mô tả nhóm tài sản thư viện. Giữ nguyên giá trị `targetFramework` của dự án khi chỉ thay package. [Studio 2021.10.6](https://docs.uipath.com/studio/standalone/2021.10/user-guide/release-notes-2021-10-6) chuyển sang .NET 6. Dự án Windows tạo bằng bản này không tương thích Studio hoặc Robot 2021.10.5 trở về trước. Cảnh báo đó không áp dụng cho bản mẫu Legacy ở đây. [Studio 2022.10](https://docs.uipath.com/studio/standalone/2022.10/user-guide/about-automation-projects) dùng .NET 6 cho Windows. Không đổi chữ Legacy thành Windows trong manifest để thực hiện chuyển đổi.

## 5. Ví dụ thao tác khi thêm bước đọc Config.xlsx

1. Trên bản sao dự án VB, đọc `studioVersion`, `targetFramework`, `expressionLanguage`, `dependencies`, `main` và đường dẫn tới InitAllSettings. Lấy mẫu activity đúng phiên bản từ Studio. Kiểm tra nguồn package được phép và danh sách `approved` của riêng dự án đó.
2. Với dự án mới chưa có Excel, đối chiếu danh sách đã duyệt với Excel 2.16.4 cho Studio 2022.10.18 hoặc Excel 2.24.4 cho Studio 2024.10.10. Khi gói được duyệt, dùng `studio_prepare` ở chế độ Plan với `packages: ["UiPath.Excel.Activities"]`. Xem phần thay đổi, tiếp tục Analyze hoặc Build với đúng planHash nếu máy hỗ trợ. Với bản không có lệnh quản lý tương ứng, dùng Manage Packages trên bản sao rồi kiểm tra lại manifest.
3. Đối chiếu **Project → Dependencies** với [quy tắc khôi phục và xung đột](https://docs.uipath.com/studio/standalone/2022.10/user-guide/managing-dependencies). Một thư viện nội bộ có thể kéo theo phiên bản khác. Nếu xuất hiện cảnh báo downgrade hoặc thiếu đúng gói Strict, giải quyết ở phiên bản hoặc nguồn gói được phê duyệt trước khi sửa thêm XAML. Đừng sao chép DLL giữa các máy.
4. Dùng Read Range Workbook đọc sheet Settings giả. Trong [mẫu 2024](studio-work/ref-2024/Framework/InitAllSettings.xaml), hai khóa là `QueueName` và `MaxRetryNumber`. Chạy `node mcp/verify.mjs examples/ref-config-2024.json --plan` từ thư mục `uipath-workflow/`. Kiểm tra kỳ vọng `out_QueueName="Orders_QA"` và `out_MaxRetries=1`. Thử thêm file thiếu sheet và bản có khóa trùng theo quy tắc nghiệp vụ. Không kết nối Queue thật trong ca đọc cấu hình.
5. Chạy Validate Project, Studio Analyze và Build trên cùng revision. Gọi Robot trong môi trường thử với workflow đích được cho phép. Chỉ kết luận cho ca đã chạy và đã đối chiếu đầu ra. Ghi lại phiên bản Studio, Robot, loại dự án, package đã giải quyết, cảnh báo và mã job. Hướng dẫn chi tiết ở [BUSINESS.md](BUSINESS.md).

**Tiêu chí bàn giao** — Máy đích khôi phục được các gói, không còn activity thiếu metadata, các workflow con nhận đúng kiểu đối số và bằng chứng chạy bao phủ cả nhánh thành công, từ chối nghiệp vụ, lỗi kỹ thuật và kết thúc. Khi chưa có lần chạy thực tế, ghi rõ phạm vi mới kiểm tra ở mức cấu trúc hoặc kế hoạch.
