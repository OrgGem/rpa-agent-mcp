# Các yêu cầu mẫu cho Codex

Mở Codex từ `uipath-workflow/` theo [README](README.md). Mỗi đoạn trích là một yêu cầu để dán vào Codex. Dùng [skill của repo](.agents/skills/uipath-selectorprobe/SKILL.md) và [MCP](MCP.md) trong cùng phiên. Các ID và hash phải lấy từ kết quả thực tế của phiên đó.

## 1. Kiểm tra kết nối và hợp đồng workflow

> $uipath-selectorprobe Chỉ dùng MCP uipath_selectorprobe. Gọi project_inspect, project_compatibility cho ref-demo bản 2023.10, workflow_open và workflow_inspect cho Process.xaml. Tóm tắt targetFramework, dependency và kiểu từng đối số. Lấy baseHash từ workflow_open và dùng dữ liệu trong examples/ref-order.json để lập Plan. Dừng trước Build. Nếu không có MCP hãy nêu bước kết nối bị thiếu.

Kết quả mong đợi gồm `OPENED`, `WORKFLOW_OK`, `TEST_PLAN_READY`. Trong [ca này](examples/ref-order.json), `in_Code` là String, `in_Attempt` là Int32 và `out_Status` là String. Nếu agent chỉ đọc tệp trên đĩa thì chưa chứng minh được kết nối MCP.

### Thử riêng trên UiPath 2024.10

Dùng [hướng dẫn 2024.10](UIPATH-2024.md) để cấu hình máy. Ca nghiệp vụ [ref-order-2024](examples/ref-order-2024.json) hoạt động ở bước Plan với cả hai cấu hình lab.

> $uipath-selectorprobe Dùng MCP gọi project_inspect, báo riêng profile của lab và bí danh nghiệp vụ. Gọi project_compatibility cho ref-2024 với release 2024.10. Mở Main.xaml, tìm nơi gọi Process.xaml và kiểm tra kiểu đối số. Dùng baseHash hiện tại, lập Plan cho examples/ref-order-2024.json với kỳ vọng out_Status bằng SUCCESS. Báo planHash, robotEnabled, robotRun và verified. Dừng trước Build.

Để kiểm tra lab 2024.10, đặt `$env:SELECTORPROBE_PROFILE = 'web24'` trong PowerShell trước khi mở Codex. Nếu nâng cấp cấu hình cũ, kiểm tra `env_vars` theo [README](README.md).

> $uipath-selectorprobe Gọi project_inspect, kiểm tra required.profile là web24, System 24.10.7 và UIAutomation 24.10.12. Nếu khớp, gọi project_check ở mode Static với autoRepair=false. Báo webProfile, code và fullVerified. Nếu đang ở web23, dừng và chỉ cách mở đúng phiên. Chưa chạy Robot.

## 2. Lấy schema activity bằng CLI

> $uipath-selectorprobe Trên ref-demo, kiểm tra UiPath.System.Activities và lấy baseHash hiện tại. Gọi activity_schema mode Plan cho UiPath.Core.Activities.LogMessage. Cho biết provider và configured. Nếu máy Windows QA đã cấu hình uip và được phép dùng feed, gọi Fetch với đúng className, project, baseHash và planHash của bước Plan. Chỉ liệt kê thuộc tính CLI trả về, chưa sửa XAML hay gọi Robot. Nếu thiếu schema, giải thích cách lấy mẫu Studio tương thích.

Với Windows, kiểm tra provider `uip rpa activities get-default-xaml`. Với `ref-2021` Legacy, dùng `uip rpa-legacy find-activities`. `configured=true` chỉ phản ánh môi trường. Chỉ dùng `jobId` từ `CLI_SNIPPET_READY` cho đúng revision. Đọc [quy tắc tạo activity](AUTHORING.md) khi phiên bản CLI, plugin hoặc định dạng kết quả khác dự kiến.

## 3. Tạo XAML từ mẫu Studio và kiểm tra import

> $uipath-selectorprobe Trên ref-2021, đọc examples/ref-template-2021.json và Framework/InitAllSettings.xaml. Kiểm tra kiểu trả về, Excel.Activities, imports và ReadRange_1. Dùng workflow_write với compose.template để tạo Tests/CheckSettings.xaml trong revision riêng. Dùng SheetName Settings và DisplayName Read test configuration. Cho tôi xem diff. Dùng revision và baseHash mới để lập Plan kỳ vọng out_QueueName là Orders_QA và out_MaxRetries là 1. Dừng ở Plan.

Có thể kiểm tra độc lập bằng `node mcp/verify.mjs examples/ref-template-2021.json --plan`. Tệp mới nằm trong bản sao của job, ngoài danh sách đích Robot mặc định. Với 2022 hoặc 2024, dùng đúng bí danh và ca tương ứng của [ref-2022](examples/ref-template-2022.json) hoặc [ref-2024](examples/ref-template-2024.json).

## 4. Sửa một workflow rồi chạy Robot đúng một lần

Chỉ dùng trên máy QA 2023.10 sau khi đã duyệt mã và cấp quyền cho `ref-demo/Process.xaml` theo [README](README.md). Đây là một lần chạy riêng. Nếu đã chạy ca đầu và chỉ cần đọc bằng chứng, chuyển sang mục 5.

> $uipath-selectorprobe Dùng ref-demo/Process.xaml. Xác nhận Sequence_1 là Sequence ngoài cùng rồi chỉ đổi DisplayName thành Process order QA bằng workflow_write.compose trên bản sao. Kiểm tra diff để chắc chắn logic và đối số được giữ nguyên. Lập Plan trên revision vừa sửa theo examples/ref-order.json. Nếu robotEnabled=true và scope vẫn đúng, tôi cho phép Build rồi chạy đúng một lần trên máy QA. Dùng planHash từ Plan và buildJob, packageHash của Build. Đối chiếu out_Status bằng SUCCESS. Báo revision, jobId, buildJob, các phép so sánh, thư mục bằng chứng và bước chưa kiểm tra. Không ghi đè nguồn, không đổi quyền, không tự chạy lại.

Với **2024.10**, dùng `ref-2024/Process.xaml` và `examples/ref-order-2024.json` trong yêu cầu trên. Trước khi chạy, người vận hành cần duyệt [quyền cho Process.xaml](mcp/projects.2024.json) trên máy QA cùng phiên bản. Đối chiếu từng bước với [hướng dẫn kiểm thử nghiệp vụ](BUSINESS.md).

| Công cụ | Dữ liệu cần giữ cho bước kế tiếp |
|---|---|
| `workflow_open` | `baseHash` của bản gốc và vị trí đích |
| `workflow_write` | `REVISION_CREATED`, `revision`, `baseHash` mới, `changes.diff` |
| `workflow_verify` với `Plan` | `TEST_PLAN_READY`, `robotEnabled` và `planHash` |
| `workflow_verify` với `Build` | Giữ nguyên revision, file, input, expected. Truyền thêm planHash. Nhận `TEST_BUILT`, `buildJob` và `packageHash` |
| `workflow_run` | Truyền project, buildJob và packageHash. Kiểm tra `ACTIVITY_VERIFIED`, `verified=true`, `robotRun=true` và tất cả `checks[].passed` |

## 5. Chẩn đoán lỗi mà không lặp lại giao dịch

> $uipath-selectorprobe Dùng jobId và buildJob của lần vừa rồi. Đọc job_status và đối chiếu báo cáo tương ứng. Xác định lỗi đầu tiên ở dependency, import, build, Robot hay so sánh đầu ra. Nếu đã xác nhận job kết thúc và lỗi thuộc workflow, sửa tối thiểu trên revision mới, giữ nguyên kỳ vọng, cho xem diff và lập lại Plan. Dừng trước khi chạy lại. Nếu không rõ trạng thái Robot, chỉ báo bằng chứng còn thiếu.

`job_status` giữ các job gần nhất trong phiên. Nếu phiên đã đóng, đối chiếu thư mục job trên máy. Khi thiếu kết quả hoặc có thể đã ghi dữ liệu, kiểm tra hệ thống đích theo khóa nghiệp vụ trước khi cân nhắc chạy lại.

## 6. Kiểm tra selector Edge bằng UiPath

**Lab cục bộ** có thao tác nhập và bấm. Kiểm tra `project_inspect.required.profile` đúng với máy QA, `web23` cho 2023.10 hoặc `web24` cho 2024.10. Chỉ dùng khi đã duyệt thao tác với trang thử nghiệm.

> $uipath-selectorprobe Dùng uia_inspect trên scope lab, labMode normal. Chọn target search, gọi uia_verify với candidateId vừa nhận. Dùng ID mới của search từ phản hồi verify để gọi activity_run với Lookup và TEST-104 đúng một lần. Kiểm tra SMOKE_OK, verified, trạng thái “TEST-104 | Đã giao”, một lần bấm trong vùng đơn hàng và không bấm form đối chứng. Báo kết quả từng check, không gửi lại nếu bị gián đoạn.

**Tab QA đang mở** chỉ cho đọc. Người vận hành cấu hình `mcp/scopes.json` theo [mẫu](mcp/scopes.example.json) rồi mở lại MCP. Ví dụ sau giả định vùng `orders-qa` và các bí danh trong mẫu khớp ứng dụng thật.

> $uipath-selectorprobe Dùng UiPath tìm BUTTON “Tra cứu đơn” trong scope orders-qa. So sánh các bí danh, không chọn theo thứ tự. Nếu còn nhiều kết quả, hỏi tôi bằng các lựa chọn ngắn, không tiết lộ dữ liệu trang. Khi rõ đích, dùng uia_verify và ID mới để gọi GetText với expected “Tra cứu đơn”. Chỉ đọc, không nhập hoặc bấm. Nếu trang thay đổi hoặc ID hết hạn, bỏ ID cũ và kiểm tra lại.

Chỉ xác nhận giá trị khi có kỳ vọng độc lập. `OBSERVED_ONLY` là quan sát. `VERIFIED_CURRENT_PAGE` chỉ áp dụng cho trang hiện tại. Xem [SelectorProbe](SELECTORPROBE.md).

## 7. Áp dụng vào REFramework của doanh nghiệp

Thay `orders-qa` và phiên bản bằng thông tin bản sao đã [đăng ký](BUSINESS.md). Không dùng dữ liệu thật để thử luồng này.

> $uipath-selectorprobe Phân tích orders-qa theo Studio 2022.10. Xác định các state Init, Get Transaction Data, Process Transaction và End Process theo luồng thật trong Main.xaml. Lần theo Invoke Workflow File đến nơi xử lý giao dịch và cập nhật trạng thái. Đối chiếu dependencies, kiểu QueueItem hoặc DataRow, nơi chịu trách nhiệm retry và cleanup. Tạo ca thử cô lập cho thành công, hết dữ liệu, lỗi nghiệp vụ, lỗi tạm thời và hết lượt thử. Giữ State Machine và không kết nối queue thật. Nếu thiếu package, chỉ lập studio_prepare Plan và báo phiên bản cần duyệt. Dừng ở phương án và Plan, nêu rõ các kiểu phức tạp cần workflow chuyển đổi.

Tham khảo [REFramework](REFramework-UiPath-2023.10.md), [bảng dependency](REFRAMEWORK-DEPENDENCIES.md) và [activity cơ bản](ACTIVITIES.md). Kiểm thử `Process.xaml` chỉ xác nhận ca được gọi. Hãy kiểm tra `Main.xaml`, điều kiện chuyển trạng thái và cleanup riêng.
