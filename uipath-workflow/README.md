# UiPath Workflow MCP 3.1 · Studio 2021.10, 2022.10 và 2023.10

**Bắt đầu với [hướng dẫn tạo và sửa activity bằng công cụ UiPath](AUTHORING.md).** MCP có 17 công cụ. Agent kiểm tra phiên bản và dependency, sử dụng CLI chính thức hoặc workflow do Studio lưu để tạo bản sao, sau đó mới lập ca kiểm thử và gọi Studio cùng Robot.

## Thử ngoại tuyến

Giải nén toàn bộ ZIP. Dùng Node.js 20.19 trở lên, không cần cài npm cho server đi kèm. Chạy trong thư mục chứa README.md.

```powershell
node mcp/smoke.mjs
node mcp/compat.mjs ref-2021 2021.10
node mcp/compat.mjs ref-2022 2022.10
node mcp/verify.mjs examples/ref-template-2021.json --plan
node mcp/verify.mjs examples/ref-config-2022.json --plan
node mcp/verify.mjs examples/ref-batch-2022.json --plan
node mcp/config.mjs --toml
```

Mẫu 2021.10.10 dùng Windows-Legacy. Mẫu 2022.10.18 dùng Windows. Cả hai dùng VB, đọc Data/Config.xlsx trong Init và xử lý bốn giao dịch giả. Mẫu 2023.10.15 Windows giữ nguyên phần mô phỏng in-memory. Không nâng phiên bản project để chạy ví dụ.

| Nhu cầu | Tài liệu |
|---|---|
| Công cụ tạo activity và phương án dự phòng | [AUTHORING.md](AUTHORING.md) |
| Ánh xạ gói, phiên bản, phụ thuộc gián tiếp và ví dụ công khai | [REFRAMEWORK-DEPENDENCIES.md](REFRAMEWORK-DEPENDENCIES.md) |
| Project mẫu | [2021 Legacy](studio-work/ref-2021/README.vi.md) · [2022 Windows](studio-work/ref-2022/README.vi.md) · [2023 Windows](studio-work/ref-demo/README.vi.md) |
| Thiết kế State Machine, xử lý lỗi và thử lại | [REFramework](REFramework-UiPath-2023.10.md) |
| Đăng ký bản sao và chạy trên Windows | [BUSINESS.md](BUSINESS.md) · [Cấu hình MCP](MCP.md) |
| Activity và import | [ACTIVITIES.md](ACTIVITIES.md) |
| Bằng chứng và những bước cần kiểm tra trên Windows | [KIEM_THU.md](KIEM_THU.md) |

Mỗi bản sửa có revision riêng. Dùng Plan để xem trước. Chỉ công nhận một ca chạy thành công khi có ACTIVITY_VERIFIED, verified=true và robotRun=true. Không bật quyền chạy cho project chưa được rà soát.

## Phần riêng của SelectorProbe 2023.10

Lệnh `node mcp/smoke.mjs --full` cùng hai tệp .cmd thuộc bộ web23. Phần dưới chỉ hướng dẫn chạy lab đó.

## Bộ workflow 1.2

**Trên Windows, giải nén toàn bộ thư mục rồi chạy Verify-Full.cmd.** Bộ chạy tự kiểm tra project, gọi Studio CLI, tạo gói cục bộ và gọi Robot. UiPath thực hiện tất cả thao tác trên Edge. PowerShell khởi động trang mẫu, điều phối lệnh và đối chiếu báo cáo bằng một bộ quy tắc độc lập.

**Trạng thái bàn giao** · Đã kiểm tra mã nguồn và các tình huống giả lập. Chưa có kết quả chạy thật trên Windows. Xem [biên bản kiểm thử](KIEM_THU.md) và [hướng dẫn agent](AGENTS.md).

| Workflow | Nhiệm vụ |
|---|---|
| `SelectorProbe.xaml` | Lấy selector bằng UiPath, tìm lại phần tử, chạy activity, đọc đầu ra, gọi bộ kiểm tra và trả JSON cho agent. Đây là workflow mặc định. |
| `VerifyResult.xaml` | So sánh một kết quả cụ thể với kỳ vọng. Trả `out_Passed` và `out_Reason`. |
| `RunSuite.xaml` | Gọi SelectorProbe bằng Invoke Workflow File, kiểm tra độc lập từng báo cáo và dừng khi phát hiện kết quả ngoài dự kiến. |

Cấu hình đích là Studio và Robot 2023.10.x trên Windows, bản tham chiếu 2023.10.15, VB, UiPath.UIAutomation.Activities 23.10.17 và UiPath.System.Activities 23.10.6. Project bật Modern Design Experience và dùng các activity Classic để thao tác với Browser và UiElement.

## 1. Xác minh tự động bằng CLI và Robot

Chuẩn bị Studio và Robot 2023.10.x đã kích hoạt, dịch vụ Robot hoạt động, desktop Windows đang mở khóa, Edge có extension UiPath và nguồn package khôi phục được hai phiên bản đã ghim. Chạy bằng cùng tài khoản và thư mục TEMP với Robot. Đóng các tab lab thử tay để tránh nhầm ngữ cảnh. Không cần Orchestrator. Giữ nguyên cấu trúc sau khi giải nén vào đường dẫn cục bộ ngắn.

**Verify-Full.cmd** chạy hai bộ ca liên tiếp. Bộ 7 ca chỉ đọc phải đạt trước khi bắt đầu bộ 9 ca có thao tác. Test có thể tự bấm 6 lần trên trang đơn hàng giả, mỗi ca dương đúng một lần. Tất cả thao tác ghi giới hạn tại 127.0.0.1. Không dùng công cụ này để chạy project lạ chưa kiểm tra.

Lệnh tương đương khi đang ở thư mục giải nén trong PowerShell trên Windows như sau.

```powershell
powershell.exe -NoProfile -File .\tools\Invoke-Verification.ps1 -Mode Full
```

| Chế độ | Phạm vi | Kết quả khi đạt |
|---|---|---|
| Static | Cấu hình, dependency, 3 XAML, hướng và kiểu đối số, giới hạn thao tác | STATIC_OK |
| Build | Static, Studio CLI Analyze, tạo và kiểm tra gói NUPKG | BUILD_OK |
| ReadOnly | Build và Robot chạy 7 ca chỉ đọc | READ_ONLY_OK |
| Full | ReadOnly và Robot chạy thêm 9 ca có thao tác | FULL_PASS |

**Đường chạy mặc định** dùng `UiPath.Studio.CommandLine.exe analyze` trên bản sao, đọc kết quả JSON rồi gọi `publish --target Custom` vào thư mục cục bộ mới. Không tải gói lên Orchestrator. Kiểm tra ID, phiên bản, nội dung gói và SHA-256. Robot chỉ nhận gói vừa tạo và điểm vào `RunSuite.xaml`.

**Tùy chọn CLI độc lập** dùng `-CliPath` trỏ đến `uipcli.exe` của UiPath.CLI.Windows 23.10 đã cài trên Windows. Khi đó, sau bước Studio Analyze, bộ chạy gọi thêm `package analyze` và tạo gói bằng `package pack` thay cho Studio Publish. Máy cần .NET 6 và .NET Desktop Runtime tương ứng. Cả hai đường chạy đều cần Studio CLI. Không kèm bộ cài hoặc giấy phép trong ZIP.

```powershell
.\tools\Invoke-Verification.ps1 -Mode Build -StudioDir 'C:\Program Files\UiPath\Studio'
.\tools\Invoke-Verification.ps1 -Mode Full -CliPath 'C:\Tools\UiPathCLI\tools\uipcli.exe'
```

Để kiểm tra riêng lệnh **Validate Project** trong giao diện, mở `SelectorProbe\project.json` bằng Studio, nhấn Shift+F8 rồi lưu kết quả riêng. Trường FULL_PASS chỉ đánh giá đường chạy tự động đã mô tả. UiPath CLI độc lập không thực hiện Validate Project trong Analyze hoặc Pack.

### Đọc kết quả

Mỗi lượt in đường dẫn tới `%LOCALAPPDATA%\SelectorProbe\runs\<runId>\verification.json`. Dùng `-ResultsDir` để chọn thư mục cục bộ khác. Thư mục lượt chạy chứa bản sao nguồn, log, gói nếu đã tạo thành công và báo cáo từng bộ đã được kiểm chứng. Tệp `.prev` chỉ là trạng thái trước đó.

- Mã thoát 0 nghĩa là đạt phạm vi đã chọn. Chỉ xác nhận đủ kiểm tra tự động khi `mode=Full`, `verdict=FULL_PASS`, `fullVerified=true` và hai bộ có mã khác nhau đạt 7/7 và 9/9.
- Mã 1 là FAILED. Xem `stage`, `message` và log đúng tên bước. Khi Robot trả 0 nhưng thiếu báo cáo, sai mã, lệch selector hoặc sai giá trị, bước đối chiếu vẫn thất bại.
- Mã 2 là BLOCKED. Kiểm tra Windows, phiên desktop, thư mục Studio, khóa lượt chạy, file máy chủ lab và cổng 18763.
- Mã 3 là INCONCLUSIVE. Mặc định tối đa 900 giây cho từng tiến trình, điều chỉnh qua `-TimeoutSeconds`. Hết thời gian chờ UiRobot.exe có thể vẫn còn job trong dịch vụ Robot. Kiểm tra Assistant trước khi chạy lại. Nếu lượt trước bị gián đoạn và **đã xác nhận** không còn job, dùng `-ConfirmedIdle` để giải phóng cờ chặn. Không tự động chạy lại.

Chỉ chấp nhận báo cáo được tạo trong đúng lượt. Dữ liệu gốc nằm ở TEMP của Robot. Hai thư mục `robot-readonly` và `robot-exercise` lưu bản sao các tệp đã qua kiểm tra. Nếu bộ chạy dừng trước khi lưu bản sao, xem đường dẫn `suites[].report` và `cases[].reportPath` của lượt lỗi. Giữ thư mục kết quả cục bộ, đặc biệt là log có thể chứa tên tài khoản hoặc đường dẫn máy.

### Chạy bằng Studio để chẩn đoán

1. Giải nén toàn bộ ZIP vào thư mục cục bộ. Mở desktop tương tác và bật extension UiPath trong profile Edge dùng để thử.
2. Chạy `Start-Lab.cmd` rồi giữ cửa sổ đó mở. Ở chế độ chạy tay, script này chỉ phục vụ trang HTML mẫu tại [127.0.0.1:18763](http://127.0.0.1:18763/?mode=normal). Script không điều khiển Edge hay đọc kết quả. Nhấn Ctrl+C khi kết thúc.
3. Mở `SelectorProbe\project.json` trong Studio. Đợi khôi phục hai gói đúng phiên bản. Chọn **Validate Project**. Nếu cần chẩn đoán extension, dùng UI Explorer kiểm tra Edge có trả về webctrl.
4. Mở **RunSuite.xaml**, chọn **Run File** để chạy 7 ca chỉ đọc. **Run Project** sẽ chạy riêng SelectorProbe theo mặc định.
5. Trong Output, tìm dòng `SelectorProbe suite | PASS` hoặc `FAIL`. Dòng này có số ca đạt và đường dẫn JSON tổng hợp. Nếu đạt, mở lại RunSuite, đặt giá trị mặc định của đối số Boolean `in_Exercise` thành `True` và chọn **Run File**. Lượt này chạy 9 ca, có nhập và bấm trên trang mẫu. Đặt lại `False` sau khi thử.

Mỗi ca có mã riêng. Báo cáo tổng hợp ở `%TEMP%\SelectorProbe-suite-<suiteId>.json`, từng báo cáo con ở `%TEMP%\SelectorProbe-<jobId>.json` trong tài khoản Robot. Khi tích hợp, đọc `out_Passed` của RunSuite hoặc trường `passed` trong JSON. RunSuite có thể trả FAIL ngay cả khi job kết thúc bình thường.

| Ca thử | Kỳ vọng |
|---|---|
| normal | Đúng vùng Đơn hàng dù có nút cùng tên ở vùng Tham chiếu |
| swapped | Vẫn đúng khi đổi vị trí hai vùng |
| duplicate | AMBIGUOUS, 2 ứng viên, không bấm |
| missing | NOT_FOUND, 0 ứng viên, không bấm |
| wrongroot | ROOT_NOT_FOUND, không bấm |
| slow | Khi bật thao tác, đọc lại kết quả chậm mà không bấm lần hai |
| iframe | Tìm đúng phần tử bên trong orders-frame |
| normal với TEST-105 và TEST-404 | Hai ca thêm khi bật thao tác. Kỳ vọng lần lượt là Đang xử lý và Không có bản ghi |

Ca dương chỉ đọc phải trả `VERIFIED` và **Sẵn sàng**. Ca dương có thao tác phải trả `SMOKE_OK`. Ba ca âm đạt yêu cầu khi probe dừng đúng lý do, cả hai bộ đếm bằng 0 và `out_Verified=False`.

## 2. UiPath tự xác minh như thế nào

1. **Find Children** đếm vùng gốc, sau đó đếm INPUT, BUTTON và SPAN trong vùng. Khi có nhiều phần tử cùng tag, workflow trả danh sách ứng viên và dừng.
2. **Find Element** tìm lại bằng selector tương đối tạo từ những thuộc tính UiPath vừa đọc. **Get Attribute** kiểm tra ID. Trong lab, selector dùng lại phải giữ nguyên khi ID ngẫu nhiên của ô nhập và nút đổi qua ba lượt mở, tải lại và mở lại tab. Ba lượt này có thể dùng chung profile Edge.
3. **Get Text** xác nhận trạng thái ban đầu ở mỗi lượt. Khi bật thao tác, ở lượt ba **Type Into** nhập mã, rồi **Get Attribute** đọc lại thuộc tính value. Nếu mã nhập sai, workflow dừng trước Click.
4. **Click** chỉ được phép một lần trên trang lab sau khi kiểm tra URL và ID. **Get Text** đọc kết quả tối đa 20 lần với khoảng đợi 250 ms giữa các lần, cộng thời gian thực thi của activity. Workflow kiểm tra số lần bấm ở Đơn hàng là 1, ở Tham chiếu là 0.
5. **VerifyResult** so sánh giá trị sau khi loại khoảng trắng đầu và cuối, có phân biệt chữ hoa chữ thường. Mỗi bản ghi `checks` gồm activity, expected, actual, matchCount, identityOk, bộ đếm, passed và reason. Ví dụ, với TEST-104, kết quả cuối phải là `TEST-104 | Đã giao`. Bấm đúng nút nhưng nhận sai nội dung vẫn trượt.

## 3. Gắn vào tab Edge đang mở

Chế độ này chỉ đọc. Không cần mở máy chủ lab nếu dùng trang khác. Chọn tab có phạm vi rõ ràng, tránh nhiều tab cùng tiêu đề. Dùng UI Explorer lấy ngữ cảnh trang và một vùng gốc. Chọn **SelectorProbe.xaml** và đặt đối số trước khi Run File.

Ví dụ dưới đây kiểm tra nội dung nút trên trang lab đang mở. Các chuỗi trong bảng là biểu thức VB. Khi gọi qua Invoke Workflow File, truyền giá trị tương ứng.

| Đối số | Giá trị mẫu |
|---|---|
| in_PageSelector | `"<html app='msedge.exe' title='SelectorProbe Lab - Orders' />"` |
| in_RootSelector | `"<webctrl tag='DIV' id='orders-panel' />"` |
| in_Tag | `"BUTTON"` |
| in_Check | `"GetText"` |
| in_Expected | `"Tra cứu"` |
| in_Exercise | `False` |

Ba cách kiểm tra được hỗ trợ trong tab đang mở.

- **Identity** mặc định kiểm tra ID của phần tử khi tìm lại. Để trống `in_Expected` và `in_Attribute`. Kết quả chỉ chứng minh nhận dạng trên trang hiện tại.
- **GetText** dùng nội dung đọc được. Nếu chưa có kỳ vọng, để trống `in_Expected`. Workflow trả `OBSERVED_ONLY` và `out_Verified=False`.
- **GetAttribute** đặt thêm `in_Attribute` bằng một trong các tên `id`, `name`, `aaname`, `role`, `title` hoặc `tag`. Quy tắc khi thiếu kỳ vọng giống GetText.

Workflow tìm lại hai lần trong cùng trang. Khi có nhiều kết quả, agent có thể phân tích `out_CandidatesJson` hoặc hỏi người dùng. Danh sách có tối đa 20 ứng viên, gồm tag, ID, tên truy cập nếu có và selector gốc. Để thử lại, truyền ID thực đã chọn vào `in_SelectedId`, giữ nguyên trang, vùng và tag. Probe tìm lại từ đầu và yêu cầu đúng một phần tử. Nếu ID đã đổi, có thể nhận `STALE_SELECTION`. Thu lại dữ liệu hoặc thu hẹp vùng, tránh chọn theo vị trí.

Bản này yêu cầu ID đọc được khi gắn tab. ID được chỉ định trực tiếp chỉ nhận chữ, số, dấu gạch dưới, gạch ngang, dấu chấm và dấu hai chấm, tối đa 80 ký tự. Iframe riêng hiện chỉ được cấu hình trên trang mẫu. Không tự nhập hoặc click trên trang tùy ý.

## 4. Đầu ra cho agent

| Đầu ra | Cách xử lý |
|---|---|
| out_State, out_Verified | Chỉ dùng selector đã qua kiểm tra phù hợp. VERIFIED_CURRENT_PAGE chỉ áp dụng cho trang đang mở. |
| out_Actual, out_Expected | Kết quả chính và kỳ vọng. Xem từng bước trong `checks` nếu bị dừng sớm. |
| out_ResultJson, out_ReportPath | Nội dung báo cáo `selector-probe/v2` và đường dẫn bản lưu. |
| out_CandidatesJson | Danh sách thay thế chưa được xác minh khi trùng đích. Không tự bấm ứng viên đầu tiên. |

`observations[].nativeSelector` là chuỗi UiPath trả về từ UiElement. `observations[].selector` là selector tương đối thực sự được tìm lại trong BrowserScope. Trường verified của từng quan sát chỉ xác nhận lần tìm đó. Kết luận toàn ca nằm ở `out_Verified`. Các tệp có thể chứa tiêu đề, nội dung, nhãn và URL nhạy cảm. Chỉ dùng dữ liệu thử và lọc thông tin trước khi chuyển cho hệ thống khác.

Nếu gặp WRONG_ORIGIN, kiểm tra thuộc tính url do Edge trả về và đúng địa chỉ loopback. Nếu gặp ROBOT_ERROR, xem `step`, `errorType` và Studio Output. Nếu gặp ASSERTION_FAILED, tìm bản ghi `checks` có `passed=false`. Không lặp lại thao tác ghi khi chưa rõ kết quả lần trước.

## 5. Tài liệu UiPath 2023.10

- [Workflow Analyzer và xác thực trong Studio](https://docs.uipath.com/studio/standalone/2023.10/user-guide/about-workflow-analyzer)
- [Xuất bản cục bộ bằng Studio CLI](https://docs.uipath.com/studio/standalone/2023.10/user-guide/about-publishing-automation-projects)
- [UiPath CLI cho Windows và Linux](https://docs.uipath.com/cicd-integrations/standalone/2023.10/user-guide/about-uipath-cli)
- [Phân tích project](https://docs.uipath.com/cicd-integrations/standalone/2023.10/user-guide/analyzing-a-project) và [đóng gói](https://docs.uipath.com/cicd-integrations/standalone/2023.10/user-guide/packing-projects-into-a-package)
- [Thực thi NUPKG qua Robot CLI](https://docs.uipath.com/robot/standalone/2023.10/admin-guide/command-line-interface)
