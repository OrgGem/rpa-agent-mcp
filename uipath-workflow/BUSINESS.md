# Sinh, sửa và kiểm thử XAML trên project nghiệp vụ

MCP 3.2 làm việc trên bản sao project VB đã đăng ký. Đọc [cách chọn CLI và phiên bản](AUTHORING.md) và [ma trận REFramework](REFRAMEWORK-DEPENDENCIES.md) trước khi thao tác. Hai lệnh dưới đây tạo ca từ workflow đọc Excel trên 2021 và 2022, không thay đổi mã gốc.

```powershell
node mcp/verify.mjs examples/ref-template-2021.json --plan
node mcp/verify.mjs examples/ref-template-2022.json --plan
```

Với 2024.10 Windows VB, dùng [ref-2024](studio-work/ref-2024/README.vi.md), các tệp có hậu tố `-2024` và [chính sách mẫu](mcp/projects.2024.json). [Hướng dẫn 2024.10](UIPATH-2024.md) mô tả cách kiểm tra Studio, Robot và lab Edge. `workflow_verify` chọn phiên bản theo manifest kể cả khi lab vẫn là web23.

Với 2021 hoặc 2022, dùng các tệp có hậu tố -2021 hoặc -2022. Cấu hình tùy chọn trong mcp/projects.versions.json. Chỉ ghép đúng mục đã duyệt vào mcp/projects.json và giữ lại những robotTargets cần chạy. Mặc định không cấp quyền Robot. Với bài kiểm tra ban đầu, ưu tiên ref-config và ref-batch. Tệp sao chép Tests/CheckSettings.xaml từ ref-template chỉ được lập ca mặc định. Bảng và lệnh không có hậu tố phía dưới minh họa riêng mẫu 2023.10.

## 1. Thử trên ví dụ có sẵn

Làm theo [hướng dẫn clone, bật skill và cấu hình MCP](README.md). Dùng Node.js 20.19 trở lên cho MCP và chạy trong `uipath-workflow/`. Server đã đóng gói sẵn.

```powershell
node mcp/config.mjs --toml
node mcp/verify.mjs examples/normalize.json --plan
node mcp/verify.mjs examples/ref-batch.json --plan
```

Lệnh đầu in đường dẫn cấu hình trên chính máy hiện tại. Xem [MCP.md](MCP.md) để ghép cấu hình vào client. Hai lệnh sau tạo các bản thử ngoại tuyến qua MCP. Không cần cài npm, Studio hoặc Robot cho chế độ Plan. Trong ví dụ normalize, server tạo Logic/NormalizeOrder.xaml từ recipe, sửa biểu thức để chuyển chữ hoa rồi tạo entry kiểm thử cho kết quả `VN-2046`.

| Tệp tình huống | Phạm vi | Kỳ vọng |
|---|---|---|
| `examples/normalize.json` | Tạo và sửa workflow mới | Cắt khoảng trắng rồi chuyển chữ hoa |
| `examples/ref-order.json` | Process, mã OK | out_Status bằng SUCCESS |
| `examples/ref-reject.json` | Process, mã REJECT | UiPath.Core.BusinessRuleException |
| `examples/ref-system.json` | Process, mã FAIL | System.InvalidOperationException |
| `examples/ref-empty.json` | Main, hết dữ liệu | Không có giao dịch, đã dọn dẹp |
| `examples/ref-batch.json` | Main, bốn giao dịch | Thành công 2, nghiệp vụ 1, kỹ thuật 1, thử lại 2 |

### Chạy thật trên máy kiểm thử Windows

1. Dùng Studio và Robot 2023.10.x đã kích hoạt, nguồn package hợp lệ, cùng tài khoản với MCP, phiên desktop đang mở khóa. Trang ví dụ dùng UiPath.System.Activities 23.10.6. Hai workflow nằm trong `studio-work/ref-demo`. Xem mã và dữ liệu trước khi chạy.
2. Dùng `node mcp/verify.mjs examples/ref-order.json --build` nếu cần kiểm tra riêng Studio. Lệnh bao gồm Plan, Analyze và đóng gói local.
3. Mặc định không project nghiệp vụ nào có quyền gọi Robot. Với ca đầu chỉ cần [quyền Process.xaml](mcp/projects.first-run.json) như trong [README](README.md). Nếu cần cả ba đích sau khi duyệt, sao chép `mcp/projects.ref-demo.json` thành `mcp/projects.json` nếu tệp này chưa tồn tại. Nếu đã có cấu hình, chỉ thêm hoặc cập nhật đúng mục ref-demo trong mảng hiện tại. Nội dung mẫu cho phép Main.xaml, Process.xaml và Logic/NormalizeOrder.xaml. Chỉ giữ những tệp cần thử.
4. Chạy một trong các lệnh dưới đây theo phạm vi đã phê duyệt. Mỗi lệnh tự tạo bản dựng mới và gọi Robot một lần. Không lặp lại khi chưa xác định kết quả của job trước.

```powershell
node mcp/verify.mjs examples/ref-order.json --run
node mcp/verify.mjs examples/ref-batch.json --run
```

Kết quả cần có ACTIVITY_VERIFIED, verified=true, robotRun=true và từng checks[].passed=true. Khi tình huống mong đợi một ngoại lệ, kết quả này chỉ xác nhận đúng lớp ngoại lệ. Không có kết quả thực thi Windows đi kèm bản phát hành này.

## 2. Đăng ký project của doanh nghiệp

Đóng và lưu project trước khi chép. Đặt bản sao đáng tin cậy vào `studio-work/orders-qa/` với project.json ngay dưới thư mục này. Mang theo XAML, cấu hình thử nghiệm, tài nguyên, .objects và .settings. Dùng môi trường kiểm thử riêng, không chứa bí mật. Không chép cache hoặc khóa xác thực.

Trong mcp/projects.json, đăng ký bí danh thư mục cùng các dependency trực tiếp đã duyệt. Ví dụ bên dưới minh họa một project dùng System và UI Automation. Thay đúng phiên bản của project mình.

```json
[
  {
    "name": "orders-qa",
    "approved": {
      "UiPath.System.Activities": "23.10.6",
      "UiPath.UIAutomation.Activities": "23.10.17"
    },
    "shareSource": false,
    "shareResults": false,
    "robotTargets": []
  }
]
```

- `shareSource` cho phép gửi một phần mã và sơ đồ trạng thái tới agent. Mặc định chỉ trả tên tệp và thông tin tĩnh. Với code đã rà soát và được phép chia sẻ, đổi thành true để agent có thể xem biểu thức, chẩn đoán và chọn đoạn cần sửa.
- `shareResults` cho phép trả các giá trị kiểm thử ngắn. Nếu tắt, agent vẫn thấy tên đối số và lý do lệch. Giá trị thực nằm tại máy. Không đặt mật khẩu, thông tin khách hàng hoặc khóa vào file test.
- `robotTargets` chứa các đường dẫn tương đối đã duyệt như `["Tests/CheckOrder.xaml"]`. Dùng dấu /. Danh sách trống chỉ cho phép chuẩn bị, phân tích và build. Giới hạn này áp dụng cho tệp đích. Nó không cô lập mã VB, activity tùy chỉnh, workflow con hay ứng dụng bên ngoài. Kiểm tra cả mã thay đổi, phụ thuộc và tác động trước khi cấp quyền.
- Chỉ kiểm thử project được phép thực thi. Một bản sao mã vẫn có thể trỏ tới hệ thống thật. Thay nguồn bằng dữ liệu giả, Queue thử nghiệm hoặc ứng dụng staging. Không chạy Dispatcher hay Performer đang nối Queue vận hành để làm bài test.
- Xem giới hạn dung lượng và quy tắc strict của studio_prepare ở MCP.md. Project thư viện, C#, Cross-platform, package prerelease hoặc range cần quy trình tương thích riêng. Không âm thầm đổi phiên bản để qua kiểm tra.

## 3. Agent dùng các công cụ như thế nào

Có thể gọi trực tiếp từng công cụ qua MCP, hoặc mở `node mcp/call.mjs` và nhập một dòng JSON mỗi lần. Giữ cùng tiến trình cho toàn bộ chuỗi để mã revision và buildJob còn hiệu lực. Giá trị trong dấu < > là chỗ thay bằng dữ liệu trả về của lần gọi trước.

### Đọc cấu trúc và lập kế hoạch

```jsonl
{"name":"project_inspect"}
{"name":"workflow_open","arguments":{"project":"orders-qa","file":"Main.xaml"}}
{"name":"workflow_inspect","arguments":{"project":"orders-qa","file":"Process.xaml"}}
```

workflow_open trả baseHash trên nội dung toàn project, danh sách XAML, chữ ký và kiểm tra tĩnh. Khi được chia sẻ, dùng `line` và `lines` để đọc cửa sổ mã, tối đa 200 dòng và 32.768 ký tự. Với State Machine thông dụng, graph cho biết initial, states, transitions, unreachable và unresolved. Kiểm tra Designer nếu có tham chiếu phức tạp hoặc state lồng nhau.

Khi phải thêm package, dùng studio_prepare Plan rồi Analyze hoặc Build với planHash. Lấy revision và baseHash của bản sao đã cập nhật để tiếp tục sửa. Kiểm tra lại tên assembly, imports và argument. Đừng tự suy từ tên package sang tên thẻ XML.

### Sinh hoặc sửa

Đọc [quy trình ưu tiên CLI](AUTHORING.md). Chọn đúng một phương thức của workflow_write. Các trường recipe, xaml và edits chỉ được dùng khi không có CLI hoặc mẫu phù hợp. Nêu rõ giới hạn và đặt fallback bằng no_matching_tool.

| Tham số | Cách dùng |
|---|---|
| `compose` | Chọn idRef trên bản sao, dùng activityJob của CLI hoặc cập nhật thuộc tính trên mẫu của chính project. |
| `recipe` | Sinh từ các activity đã hỗ trợ. Xem [RECIPES.md](mcp/RECIPES.md). |
| `edits` | Tối đa 24 cặp find và replace. Mỗi find phải xuất hiện đúng một lần tại thời điểm áp dụng. |
| `autoFix: true` | Chỉ bổ sung một số prefix chuẩn còn thiếu và sửa sai hoa thường của binding trùng kiểu, chiều, đích rõ ràng. |
| `xaml` | Nhập nguyên workflow được Studio xuất hoặc bản đã rà soát. Dùng cho Modern UI, Excel, custom activities và các thành phần ngoài bộ recipe. |

Ví dụ cuối cùng khi không có mẫu thay được biểu thức

```jsonl
{"name":"workflow_write","arguments":{"project":"orders-qa","file":"Logic/NormalizeOrder.xaml","revision":"<revision>","baseHash":"<baseHash>","fallback":"no_matching_tool","edits":[{"find":"in_Text.Trim()","replace":"in_Text.Trim().ToUpperInvariant()"}]}}
```

Khi dùng recipe hoặc xaml để thay toàn bộ tệp có sẵn, cần `replace=true` trên bản sao. Không dùng thao tác đó để làm mất State Machine, metadata hoặc thay đổi của người khác. Sau REVISION_CREATED, đọc inspection và changes.diff. Đối chiếu chữ ký workflow con với mọi nơi gọi. Dùng mã revision và baseHash **mới nhất** cho bước tiếp. Khi chưa có bản sửa thì bỏ trường revision.

### Chuẩn bị và thực thi ca kiểm tra

```jsonl
{"name":"workflow_verify","arguments":{"project":"orders-qa","revision":"<revision>","file":"Logic/NormalizeOrder.xaml","baseHash":"<baseHash>","mode":"Plan","inputs":{"in_Text":"  ab9 "},"expected":{"out_Text":"AB9"}}}
{"name":"workflow_verify","arguments":{"project":"orders-qa","revision":"<revision>","file":"Logic/NormalizeOrder.xaml","baseHash":"<baseHash>","mode":"Build","inputs":{"in_Text":"  ab9 "},"expected":{"out_Text":"AB9"},"planHash":"<planHash>"}}
{"name":"workflow_run","arguments":{"project":"orders-qa","buildJob":"<buildJob>","packageHash":"<packageHash>"}}
```

- Plan tạo thư mục `fixture/src/` trên bản sao, thêm tạm McpVerify.xaml vào entryPoints, kiểm tra binding và giữ main hiện có. Thay đổi manifest này chỉ phục vụ kiểm thử. Kỳ vọng được so sánh bên ngoài workflow. Đầu vào là dữ liệu thử, không nội suy thành biểu thức VB tùy ý.
- Build xác nhận lại kế hoạch, dùng Studio CLI để phân tích, đóng gói vào feed cục bộ và kiểm tra SHA-256. Bản dựng kiểm thử chứa một entry bổ sung cùng đường dẫn nhận bằng chứng của đúng job. Không dùng gói này để triển khai thật.
- Run chỉ chấp nhận đúng project, tệp được phép, mã job build và hash gói còn hiệu lực trong phiên. Worker giữ khóa, gọi UiRobot.exe execute với NUPKG và entry McpVerify.xaml. Entry gọi workflow đích một lần. Bên trong, workflow đích vẫn có thể tự lặp theo logic của nó.
- Đầu vào và đầu ra hỗ trợ String, Boolean, Int32, Int64 trong giới hạn an toàn, Double và Decimal theo độ chính xác của số JavaScript. InOut cần giá trị đầu vào. Tên và kiểu phải khớp. Với số tiền, chuỗi định danh dài hoặc ngày cần độ chính xác cao, dùng adapter trả chuỗi chuẩn hóa. So sánh đầu ra theo kiểu và giá trị chính xác.
- Chọn một trong hai cách xác nhận. Dùng expected với ít nhất một đầu ra, hoặc expectedException cho đúng một lớp gồm UiPath.Core.BusinessRuleException, System.InvalidOperationException, System.ArgumentException và System.FormatException. Công cụ so sánh tên đầy đủ của ngoại lệ gốc. Với tác vụ không có Out, tạo workflow thử đọc lại trạng thái thực và trả về giá trị có thể đối chiếu.

### Ví dụ cho activity phức tạp

Với Process nhận QueueItem hoặc DataRow, tạo một workflow kiểm thử riêng trong Studio. Ví dụ `Tests/CheckOrder.xaml` nhận in_OrderCode kiểu String, tạo dữ liệu giả có kiểu, gọi phần xử lý đơn hàng, rồi trả lại out_Status và out_WriteCount. Nếu cần QueueItem thực, sử dụng Queue thử hoặc tách logic xử lý dữ liệu ra một child độc lập. Không truyền mật khẩu hoặc đối tượng phức tạp qua JSON.

Khi sửa một activity nằm giữa workflow, có thể tách nó cùng scope cần thiết vào một child hoặc Test Bench đã Save As. MCP chạy đúng workflow được chọn. Nó không thực hiện Step Into tại một vị trí tùy ý trong Designer. Không suy kết quả của cả quy trình từ một ca thử riêng lẻ.

## 4. Đọc kết quả và xử lý lỗi

| Kết quả | Hành động |
|---|---|
| WORKFLOW_ISSUES, INVALID_XML | Kiểm tra tag, prefix, kiểu đối số, đường dẫn child và dòng lỗi. Dùng autoFix nếu phù hợp hoặc sửa chính xác đoạn sai. |
| STALE_FILE, STALE_PLAN, REVISION_CHANGED | Mở lại nguồn hiện tại và lập kế hoạch mới. Không ghi đè thay đổi phát sinh bên ngoài. |
| STUDIO_FAILED | Xem stage, các mã lỗi được lọc trong diagnostics nếu có, cùng log cục bộ của Studio. Kiểm tra dependency, imports, scope và biến. |
| TEST_PLAN_READY, TEST_BUILT | Đã chuẩn bị hoặc build xong, chưa chạy Robot. |
| ROBOT_NOT_ENABLED | Tệp ngoài phạm vi thực thi được duyệt. Giữ nguyên quyền và báo rõ phần chưa chạy. |
| ASSERTION_FAILED, ACTIVITY_FAILED | So sánh giá trị hoặc lớp lỗi với kỳ vọng ban đầu. Sửa logic trong revision mới. Chỉ thử lại khi chắc chắn an toàn. |
| BUSY, TIMEOUT, INCONCLUSIVE, ROBOT_FAILED, INVALID_EVIDENCE | Kiểm tra job đang chạy và trạng thái hệ thống đích trước khi làm tiếp. Không tự xóa khóa, tạo lượt bấm lặp hoặc phát hành lại giao dịch không rõ kết quả. |
| ACTIVITY_VERIFIED | Có bằng chứng cho đúng một ca, một tệp, một bản dựng. Tiếp tục chạy các ca biên và kiểm tra tích hợp cần thiết. |

Thư mục bằng chứng Windows mặc định là `%LOCALAPPDATA%\SelectorProbe\mcp-jobs\`. revision là mã job chứa `src/project.json` và `changes.diff` nếu có chỉnh sửa. buildJob chứa `plan.json`, `studio.json`, `feed/`, `robot.json` và `actual.json` sau lượt chạy. Job gọi workflow_run có job.json riêng, liên kết tới buildJob. MCP nhớ tối đa 100 job trong phiên. Dữ liệu trên đĩa do người vận hành quản lý.

**Bàn giao mã** — Dùng bản sao sạch tại revision chỉnh sửa cuối, kiểm tra diff, mở trong Studio, chạy Validate Project và studio_prepare Build trên đúng revision. Không sao chép ngược thư mục fixture, gói kiểm thử, cache hoặc báo cáo vào nguồn nghiệp vụ.

Tài liệu liên quan gồm [REFramework](REFramework-UiPath-2023.10.md), [các activity](ACTIVITIES.md), [giao thức và cấu hình](MCP.md), [lệnh Robot 2023.10](https://docs.uipath.com/robot/standalone/2023.10/admin-guide/command-line-interface) và [lệnh Studio 2023.10](https://docs.uipath.com/studio/standalone/2023.10/user-guide/mass-update-command-line-parameters).
