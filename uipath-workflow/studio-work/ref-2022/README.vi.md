# RefDemo2022 · Luồng xử lý giao dịch trong bộ nhớ

Ví dụ thu gọn mô phỏng bốn trạng thái của REFramework bằng ba workflow. Tệp `Main.xaml` quản lý phiên và giao dịch. Tệp `Process.xaml` phân loại một mã thử. Mọi dữ liệu đều giả. Init gọi `Framework/InitAllSettings.xaml` để đọc sheet Settings trong `Data/Config.xlsx` bằng Workbook Read Range. Tên Queue chỉ là chuỗi kiểm thử. Ví dụ không gọi Orchestrator. Để triển khai thật, hãy dùng template **Robotic Enterprise Framework** có trong Studio đúng phiên bản và xem các workflow mà template đó gọi.

## Môi trường và các thành phần liên quan

| Thành phần | Giá trị của mẫu |
|---|---|
| Studio | 2022.10.18 |
| project.json | schemaVersion 4.0, studioVersion 22.10.18.0, targetFramework Windows, expressionLanguage VisualBasic |
| Nền tảng | Windows, .NET 6 |
| Gói trực tiếp | `UiPath.System.Activities` phiên bản `[22.10.8]` và `UiPath.Excel.Activities` phiên bản `[2.16.4]` |
| Điều phối | StateMachine, State, Transition, Sequence, If, Assign, TryCatch, Throw và WriteLine của Windows Workflow Foundation |
| Gọi con | `ui:InvokeWorkflowFile` trỏ đến InitAllSettings.xaml và Process.xaml, không bỏ qua lỗi |
| Phân loại | Catch `ui:BusinessRuleException` trước Catch `s:Exception`. Giữ tham chiếu tới UiPath.Platform và UiPath.System.Activities. |

Khi tạo workflow con, dùng `System.Private.CoreLib` cho `System` và `System.Collections.Generic`. Trong mẫu, `scg:List` chứa các imports và assembly của biểu thức. Giữ `System.Runtime` và các tham chiếu Visual Basic của .NET 6. Studio 2022.10 cũng có thể mở project Legacy. Trước khi dùng mẫu, kiểm tra chính trường `targetFramework` của project đích và không ghép XAML Legacy vào project Windows bằng cách thay mỗi chuỗi phiên bản. Giữ `Init` làm tên trạng thái. Studio 2022.10 cảnh báo về tệp mang tên `Init.xaml` trong project Windows.

Khi mở rộng bằng template thật, kiểm tra phiên bản mà Studio đang khôi phục cho từng activity. Các mốc dưới đây lấy từ bộ cài Studio 2022.10.18. Chỉ thêm gói cần dùng qua Studio hoặc lệnh manage phù hợp, giữ nguyên dependency hiện có nếu project đã chọn một bộ khác và hoạt động ổn định.

| Khi thêm chức năng | Gói trong bộ cài | Phiên bản tham khảo |
|---|---|---|
| Đọc Config.xlsx qua activity Excel hoặc Workbook | UiPath.Excel.Activities | 2.16.4 |
| Điều khiển trình duyệt hoặc cửa sổ | UiPath.UIAutomation.Activities | 22.10.11 |
| Gửi báo cáo qua mail | UiPath.Mail.Activities | 1.20.3 |
| Dùng activity kiểm thử của UiPath | UiPath.Testing.Activities | 22.10.4 |

Các activity Queue như Get Transaction Item và Set Transaction Status thuộc nhóm System. Cần thêm cấu hình Orchestrator và Queue thử, đồng thời quyết định chỉ một nơi chịu trách nhiệm thử lại. Không đưa vòng lặp retry cục bộ của mẫu này vào một Queue đã tự retry mà chưa đối chiếu ngân sách thử lại.

## Chạy thử

Mở `project.json` trong Studio, khôi phục package đúng phiên bản rồi dùng Validate Project. Chạy `Main.xaml` với `in_Codes` để trống. Trong Output, kiểm tra dòng cuối và đối số `out_Summary`.

```text
success=2|business=1|system=1|retries=2|cleanup=True
```

Đầu vào trống sử dụng lô `OK|REJECT|TRANSIENT|FAIL`. Đây là 4 giao dịch, gồm 6 lần gọi `Process.xaml`. Hai lần thử lại dùng chính chỉ số giao dịch bị lỗi.

| Mã | Kết quả mong đợi |
|---|---|
| `OK` | Thành công ngay lần đầu. |
| `REJECT` hoặc mã lạ | Ném `UiPath.Core.BusinessRuleException`. Ghi nhận lỗi nghiệp vụ và chuyển sang mục tiếp theo. |
| `TRANSIENT` | Lần đầu ném `InvalidOperationException`. Thành công ở lần thứ hai. |
| `FAIL` | Lỗi kỹ thuật cả hai lần. Ghi nhận một mục lỗi hệ thống và chuyển sang mục tiếp theo. |
| `EMPTY` dùng riêng cho cả lô | Không có mục nào. Kết thúc với bốn bộ đếm bằng 0 và `cleanup=True`. |

Để kiểm tra độc lập `Process.xaml`, truyền `in_Code` kiểu String và `in_Attempt` kiểu Int32. Lần thử bắt đầu từ 1. Ví dụ `TRANSIENT` và `2` phải trả về `out_Status` kiểu String bằng `SUCCESS`. Lỗi nghiệp vụ và lỗi kỹ thuật phải lan về workflow gọi.

## Đọc State Machine

1. **Init** nạp cấu hình một lần. MaxRetryNumber phải là một chữ số từ 0 đến 3. Cấu hình trùng khóa, thiếu khóa hoặc giá trị không hợp lệ làm dừng lô. Khi vào lại Init sau lỗi kỹ thuật, giữ nguyên cấu hình và số lần thử.
2. **Get Transaction Data** đọc giao dịch tại `itemIndex`. Chưa tăng chỉ số ở bước này. Hết dữ liệu hoặc lỗi đọc nguồn thì sang End Process.
3. **Process Transaction** gọi workflow con. Thành công hoặc lỗi nghiệp vụ làm tăng chỉ số đúng một lần. Lỗi kỹ thuật đóng phiên và quay về Init. Chỉ thử lại cùng mục khi chưa hết ngân sách. Giới hạn là một lần thử lại trên mỗi mục.
4. **End Process** đóng phiên mô phỏng và ghi tổng kết. Nếu Init hoặc đọc nguồn gặp lỗi nghiêm trọng, Main ném lại lỗi sau khi dọn dẹp.

`cleanup=True` xác nhận cờ phiên mô phỏng đã đóng. Giá trị này không chứng minh một ứng dụng bên ngoài đã tắt. Trước khi đưa logic vào sản xuất, cần lưu kết quả bền vững, kiểm tra khả năng lặp an toàn và quyết định một nơi chịu trách nhiệm thử lại.

## Kiểm tra bằng MCP

Từ thư mục chứa `mcp`, lập ca ngoại tuyến cho workflow con, cho lô đầy đủ và cho bài sinh rồi sửa một workflow mới.

```powershell
node mcp/verify.mjs examples/ref-config-2022.json --plan
node mcp/verify.mjs examples/ref-order-2022.json --plan
node mcp/verify.mjs examples/ref-batch-2022.json --plan
node mcp/verify.mjs examples/normalize-2022.json --plan
```

Ca ref-config đối chiếu đúng `Orders_QA` và `1`. Ba ca còn lại gồm `ref-reject-2022.json`, `ref-system-2022.json` và `ref-empty-2022.json`. Kết quả TEST_PLAN_READY chỉ xác nhận việc chuẩn bị ca. Khi đã có đúng Studio và Robot, làm theo hướng dẫn ở thư mục gốc. Để thử với Robot, người vận hành kiểm tra mã, chọn riêng mục `ref-2022` trong `mcp/projects.versions.json` và ghép vào mảng trong `mcp/projects.json`, giới hạn robotTargets vào tệp cần chạy. Giữ quyền chạy tắt cho tới khi duyệt xong. Không tự động chạy lại nếu chưa rõ trạng thái của lần trước.

## Nguồn đối chiếu

- [Các gói có trong bộ cài Studio 2022.10.18](https://docs.uipath.com/studio/standalone/2022.10/user-guide/release-notes-2022-10-18).
- [Khả năng tương thích của project](https://docs.uipath.com/studio/standalone/2022.10/user-guide/about-automation-projects).
- [Mẫu REFramework trong Studio 2022.10](https://docs.uipath.com/studio/standalone/2022.10/user-guide/robotic-enterprise-framework).
- [Đối chiếu project.json](https://github.com/WCHIENG002/team5_RPAproject/blob/b5fabac4d61be838f9db787ffa6e5ce49f1cd6e9/project.json) và [cách khai báo namespace trong XAML](https://github.com/WCHIENG002/team5_RPAproject/blob/b5fabac4d61be838f9db787ffa6e5ce49f1cd6e9/Main.xaml) từ project cộng đồng dùng Studio 22.10.13.0 và System 22.10.8. Ví dụ này chỉ tham khảo cấu trúc tệp. Phiên bản gói trong bảng dựa trên ghi chú phát hành của UiPath.
