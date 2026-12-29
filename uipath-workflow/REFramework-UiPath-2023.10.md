# Triển khai quy trình nghiệp vụ bằng UiPath REFramework

**Mục tiêu** — Mỗi giao dịch có một khóa, một kết quả có thể kiểm chứng và quy tắc xử lý rõ khi xảy ra lỗi. Ví dụ trong hướng dẫn xử lý đơn hàng theo lô. Áp dụng cho Studio 2023.10, Windows, Visual Basic.

Mẫu Robotic Enterprise Framework của UiPath dùng State Machine để tách phần điều phối khỏi nghiệp vụ. Khi làm dự án thật, hãy tạo project từ mẫu **Robotic Enterprise Framework** trong Studio đúng phiên bản hoặc giữ nguyên framework mà doanh nghiệp đang dùng. Gói UiPath Workflow MCP 3.0 kèm `studio-work/ref-demo`, một ví dụ thu gọn gồm hai workflow để thử luồng điều khiển bằng dữ liệu giả. Ví dụ không có Queue, Excel, đăng nhập hay ứng dụng thật.

## 1. Chốt đơn vị giao dịch trước khi viết XAML

Với bài toán cập nhật trạng thái đơn, chọn **một đơn hàng** làm một giao dịch. Nếu một đơn phải ghi sang hai hệ thống, hãy lưu riêng tiến độ của mỗi lần ghi để có thể tiếp tục sau lỗi.

| Quyết định | Cách áp dụng cho đơn hàng |
|---|---|
| Khóa nghiệp vụ | Dùng mã đơn và loại thao tác. Khi một đơn có thể được xử lý nhiều lần, thêm phiên bản nghiệp vụ. |
| Nguồn | Một QueueItem hoặc một DataRow. Đừng đổi nguồn giữa các lượt thử lại. |
| Điều kiện đầu vào | Mã hợp lệ, trạng thái đích thuộc danh sách cho phép, tài khoản có quyền xử lý. |
| Trước khi ghi | Tìm theo khóa. Nếu trạng thái đích đã được xác nhận, trả về kết quả đã xử lý và không ghi thêm. |
| Bằng chứng thành công | Đọc lại đúng mã đơn, trạng thái và mã xác nhận từ hệ thống đích. |
| Kết quả không rõ | Nếu mất kết nối sau nút Lưu, truy vấn lại theo khóa. Nếu chưa xác định được, chuyển đối soát, không bấm lại. |
| Giới hạn | Xác định timeout cho từng bước, số lượt thử lại, người giữ bộ đếm, ngưỡng lỗi hệ thống liên tiếp và điều kiện dừng lô. |

## 2. Điều phối bằng bốn trạng thái

Sơ đồ dưới đây mô tả sáu đường chuyển của ví dụ `ref-demo`. Với mẫu chính thức, hãy đọc điều kiện Transition của phiên bản đang sử dụng trước khi sửa. Các điều kiện rời khỏi một trạng thái phải loại trừ nhau và bao phủ các kết quả hợp lệ.

```mermaid
flowchart TD
  A["Init"] -->|"Khởi tạo thành công"| B["Get Transaction Data"]
  A -->|"Khởi tạo thất bại"| D["End Process"]
  B -->|"Có giao dịch"| C["Process Transaction"]
  B -->|"Hết dữ liệu, dừng hoặc lỗi nguồn"| D
  C -->|"Thành công hoặc lỗi nghiệp vụ"| B
  C -->|"Lỗi kỹ thuật cần khôi phục phiên"| A
```

### Init

Trước lần chạy đầu, xác định môi trường, đường dẫn cấu hình, nguồn và giới hạn. Với mẫu sử dụng `Data/Config.xlsx`, đọc đúng các sheet hiện có như Settings, Constants và Assets. Lấy bí mật qua cơ chế đã được doanh nghiệp cấu hình. Không đưa mật khẩu vào JSON gửi MCP hoặc log.

- Chỉ đọc cấu hình và nạp bảng dữ liệu một lần khi chưa có. Mỗi lần quay lại Init có thể cần mở lại phiên ứng dụng.
- Giữ số giao dịch, khóa nghiệp vụ, số lần thử và kết quả đã ghi qua các lần khôi phục. Đặt lại bộ đếm tại Init có thể gây lặp vô hạn.
- Nếu khởi tạo thất bại, lưu lỗi gốc và đi nhánh dọn dẹp. Đặt giới hạn cho thao tác mở lại ứng dụng. Không tự động đóng mọi tiến trình của người dùng.

### Get Transaction Data

Kiểm tra yêu cầu dừng trước khi lấy việc mới. Lấy đúng một mục, xác định mã giao dịch, gắn thông tin log cần thiết và trả về `TransactionItem`. Hết dữ liệu có thể biểu diễn bằng `Nothing`. Lỗi đọc nguồn cũng cần giữ ngoại lệ và trạng thái thất bại riêng để tránh báo lô rỗng thành công.

- Với Queue, dùng Get Transaction Item để nhận một mục và giữ đối tượng QueueItem suốt lần xử lý.
- Với DataTable, nếu bộ đếm bắt đầu từ 1 thì chỉ số hàng là `TransactionNumber - 1`. Kiểm tra biên trước khi lấy hàng. Dùng `DataRow` đồng nhất trong Main và các workflow con.
- Không tăng chỉ số ngay khi lấy dữ liệu nếu còn phải thử lại cùng dòng.

### Process Transaction

Đưa nghiệp vụ vào `Process.xaml` hoặc tệp mà template thực sự gọi. Đặt lại biến lỗi của giao dịch trước khi bắt đầu. Dùng các workflow con có đầu vào và đầu ra rõ ràng.

| Bước minh họa | Activity phù hợp | Kết quả cần kiểm tra |
|---|---|---|
| Chuẩn hóa dữ liệu | Assign, If, Throw | Mã đơn hợp lệ hoặc BusinessRuleException |
| Tìm bản ghi | Invoke Workflow File, Find Children, Get Attribute | Đúng phạm vi, đúng một kết quả, trùng khóa đơn |
| Kiểm tra trùng | If, Get Text hoặc truy vấn trạng thái được phép | Biết có cần ghi hay đã hoàn tất |
| Ghi thay đổi | UI Automation hoặc activity tương ứng trên môi trường thử | Chỉ thực hiện một thao tác khi đủ điều kiện |
| Xác nhận | Đọc lại hoặc truy vấn độc lập | So sánh mã đơn, trạng thái và số tham chiếu |
| Cập nhật kết quả | Workflow SetTransactionStatus hoặc nơi lưu kết quả tùy nguồn | Một lần chốt trạng thái cho mỗi lần xử lý có kết luận |

Bắt `UiPath.Core.BusinessRuleException` trước `System.Exception`. Giữ phần phân loại lỗi, cập nhật trạng thái và quyết định retry ở tầng điều phối. Không để workflow con và workflow cha cùng cập nhật một QueueItem.

### End Process

Đóng những ứng dụng bot sở hữu, giải phóng tài nguyên, ghi kết quả và tổng kết. Giữ riêng lỗi nghiệp vụ, lỗi kỹ thuật và lỗi cleanup. Nếu lỗi khởi tạo hoặc lỗi đọc nguồn phải làm job thất bại, thực hiện nhánh ném lại lỗi sau dọn dẹp theo chính sách template. Phân biệt job kết thúc bình thường với việc tất cả giao dịch đều thành công.

## 3. Tổ chức các tệp trong project thật

Tên và vị trí thay đổi theo phiên bản. Đọc `project.json`, đường dẫn trong Invoke Workflow File, rồi mới chọn tệp để sửa.

| Tệp thường gặp | Vai trò và điều cần bảo toàn |
|---|---|
| `Main.xaml` | Bốn trạng thái, Transition, biến cấp lô, nhánh dừng và dọn dẹp. Tránh nhúng toàn bộ nghiệp vụ vào đây. |
| `Framework/InitAllSettings.xaml` | Đọc cấu hình. Kiểm tra khóa bắt buộc và kiểu dữ liệu. |
| `Framework/InitAllApplications.xaml` | Khởi động phiên và xác minh ứng dụng đã sẵn sàng. |
| `Framework/GetTransactionData.xaml` | Trả một mục hoặc tín hiệu kết thúc. Phân biệt lỗi nguồn. |
| `Process.xaml` hoặc `Framework/Process.xaml` | Xử lý một giao dịch và trả bằng chứng. Có thể tách các bước theo bảng ở trên. |
| `Framework/SetTransactionStatus.xaml` | Ghi kết quả, phân loại lỗi và phối hợp bộ đếm. |
| `Framework/RetryCurrentTransaction.xaml` nếu có | Đọc logic gốc để tránh tự tăng chỉ số hoặc retry hai lần. |
| `Framework/CloseAllApplications.xaml` | Đóng tài nguyên đúng thứ tự. Không để lỗi đóng ứng dụng che lỗi gốc. |

Khi thay đổi kiểu của `TransactionItem`, cập nhật biến của Main, mọi đối số liên quan và các binding của Invoke Workflow File. Đối chiếu tên, In/Out/InOut và kiểu generic. Sau khi dùng Import Arguments trong Designer, kiểm tra lại các biến đầu ra để tránh mất liên kết.

## 4. Chọn cơ chế retry theo nguồn

| Sự kiện | Queue do Orchestrator quản lý | DataTable, Excel hoặc nguồn tự quản lý |
|---|---|---|
| Thành công | Ghi thành công cho QueueItem đang xử lý. | Ghi kết quả bền vững rồi chuyển một dòng. |
| Vi phạm quy tắc nghiệp vụ | Ghi Business Exception. Mặc định Orchestrator không thử lại. | Ghi lý do, chuyển một dòng, xóa bộ đếm của mục cũ. |
| Lỗi kỹ thuật có thể thử lại | Khi Queue bật Auto Retry, giao nhánh thử lại cho Orchestrator sau Application Exception. Khôi phục phiên khi cần. | Giữ nguyên dòng và khóa. Tăng số lần retry, trở lại Init, lấy lại đúng dòng đó. |
| Hết lượt | Ghi nhận lỗi cuối và áp dụng chính sách vận hành của Queue. | Ghi thất bại cuối, chuyển một dòng hoặc dừng theo ngưỡng lỗi. |
| Không rõ giao dịch đã ghi chưa | Đối soát hệ thống đích trước khi cho xử lý lại. | Lưu trạng thái chờ đối soát theo khóa và chặn ghi lặp. |

Ví dụ, giới hạn một lần retry nghĩa là tối đa hai lần gọi nghiệp vụ cho một mục. Chỉ thêm Retry Scope cục bộ cho bước đọc hoặc bước có khả năng chạy lại an toàn. Việc nhân nhiều lớp retry có thể làm số lần gửi dữ liệu vượt dự kiến.

Với lô lớn, có thể tách **Dispatcher** để đọc, kiểm tra và đưa từng mục vào Queue, và **Performer** để thực thi. Dùng khóa tham chiếu nhất quán, theo dõi số mục đã tạo, đã nhận, đã chốt và chờ đối soát. Mẫu hai workflow đi kèm là lô trong bộ nhớ với bộ đếm cục bộ.

## 5. Quy trình làm việc của agent qua MCP

1. Dùng `project_inspect` để xác định bí danh. Gọi `workflow_open` trên Main, xem graph nếu được phép đọc source, kiểm tra initial, final, transitions, unreachable và unresolved. Graph là phân tích tĩnh, không chứng minh các biểu thức điều kiện đúng.
2. Dùng `workflow_inspect` để đối chiếu chữ ký workflow, dependency và imports. Nếu thiếu gói, dùng `studio_prepare` Plan rồi Analyze hoặc Build trên bản sao. Kiểm tra phiên bản đã resolve trong Studio.
3. Thay đổi nhỏ nhất bằng `workflow_write`. Tạo workflow con từ recipe, sửa vùng xác định duy nhất bằng edits, hoặc nhập XAML do Studio xuất. Đọc diff và giữ revision cùng baseHash mới. Tránh thay toàn bộ Main bằng Sequence.
4. Chạy `workflow_verify` Plan cho từng child, sau đó Build. Với QueueItem hoặc DataTable, tạo workflow thử nghiệm nhận khóa và dữ liệu giả, khởi tạo đối tượng có kiểu trong Studio, gọi child rồi trả về kết quả vô hướng. Không lấy việc từ Queue sản xuất.
5. Dùng `workflow_run` trên máy thử nghiệm đã cấp quyền cho tệp đích. Chỉ kết luận khi ACTIVITY_VERIFIED và tất cả phép so sánh đều đạt. Với ngoại lệ mong đợi, cần trùng chính xác lớp đã khai báo.
6. Kiểm tra Main với lô nhỏ. Đếm giao dịch, số lượt gọi, số lần ghi, lỗi và trạng thái cuối. Sau cùng dùng Validate Project và `studio_prepare` Build trên revision sạch. Gói có McpVerify.xaml là gói thử nghiệm, không dùng để phát hành.

## 6. Bài thực hành trong gói 3.0

Từ thư mục đã giải nén, chạy các lệnh sau để tạo các kế hoạch kiểm thử ngoại tuyến.

```powershell
node mcp/verify.mjs examples/ref-order.json --plan
node mcp/verify.mjs examples/ref-reject.json --plan
node mcp/verify.mjs examples/ref-system.json --plan
node mcp/verify.mjs examples/ref-empty.json --plan
node mcp/verify.mjs examples/ref-batch.json --plan
```

Trên máy Windows đã chuẩn bị Studio, thay `--plan` bằng `--build` để kiểm tra và đóng gói. Chỉ dùng `--run` sau khi cho phép đúng workflow trong cấu hình và kiểm tra dữ liệu thử. Chi tiết ở BUSINESS.md của gói.

| Mục theo thứ tự | Lần đầu | Thử lại | Kết quả cuối |
|---|---|---|---|
| OK | Thành công | Không | Thành công |
| REJECT | Vi phạm quy tắc nghiệp vụ | Không | Từ chối |
| TRANSIENT | Lỗi kỹ thuật | Thành công | Thành công |
| FAIL | Lỗi kỹ thuật | Lỗi kỹ thuật | Thất bại cuối |

Tổng cộng **4 giao dịch, 6 lượt gọi Process, 2 lần thử lại**. Đầu ra của Main phải bằng `success=2|business=1|system=1|retries=2|cleanup=True`. Cờ cleanup xác nhận phiên giả đã đóng. Trên hệ thống thật cần thêm bằng chứng tài nguyên thực đã giải phóng.

Trước khi đưa vào vận hành, thử thêm mất kết nối sau ghi, đầu vào lặp, lỗi đăng nhập, lỗi đọc nguồn, yêu cầu Stop, lỗi ghi trạng thái và lỗi cleanup. Các ca này phụ thuộc hệ thống thực tế và chưa nằm trong mẫu thu gọn.

## Tài liệu đối chiếu

- [UiPath Studio 2023.10 · Robotic Enterprise Framework](https://docs.uipath.com/studio/standalone/2023.10/user-guide/robotic-enterprise-framework)
- [UiPath · Main.xaml của mẫu REFramework](https://github.com/UiPath/ReFrameWork/blob/master/Main.xaml)
- [UiPath · Hướng dẫn triển khai Queue và DataTable](https://github.com/UiPath/skills/blob/main/skills/uipath-rpa/references/reframework-guide.md)
- [Orchestrator 2023.10 · Business và Application Exception](https://docs.uipath.com/orchestrator/standalone/2023.10/user-guide/business-exception-vs-application-exception)
- [UiPath Robot 2023.10 · Command Line Interface](https://docs.uipath.com/robot/standalone/2023.10/admin-guide/command-line-interface)
