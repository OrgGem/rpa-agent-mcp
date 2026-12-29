# Sửa lỗi Inject JS Script và kiểm tra selector trên Windows

`UiPath.Core.UninitializedNodeException: The target element was not specified for this activity` báo rằng activity không có phần tử đích dùng được. Kiểm tra tên activity và dòng lỗi trong Studio trước. `ExecutionWorld=Page` cho phép truy cập biến và mã của trang. Thay đổi thuộc tính này không khởi tạo `UiElement`.

## 1. Xác nhận đúng nhánh lỗi

| Dấu hiệu | Thao tác tiếp theo |
|---|---|
| Lệnh `get-default-xaml` thành công nhưng Target rỗng | Đây là mẫu mặc định. Chỉ định phần tử trong Studio hoặc dùng biến do một activity trước trả về. |
| `uia_inspect` có `verified=true` nhưng không có XML | Xem `candidates[].selectorStatus`. `HIDDEN_BY_SCOPE` nghĩa là cấu hình của trang đang ẩn XML. |
| `SCOPE_DENIED`, `ROOT_NOT_FOUND`, `NOT_FOUND` | Kiểm tra cấu hình, tab đúng trình duyệt, vùng gốc và loại phần tử theo mục 2. |
| `INJECT_JS_TARGET_MISSING` hoặc `CHECK_UI_TARGET` | Dừng trước khi chạy lại. Kiểm tra Target và thời điểm lấy phần tử ở mục 3. |
| `ROBOT_FAILED`, `TIMEOUT` hoặc mất kết nối | Kiểm tra job trước đó trong Assistant/Robot và mục 4. Không tự gửi lại thao tác hoặc xóa tệp đánh dấu phiên chưa rõ trạng thái. |

## Chrome 23.10 và BODY trong Open Browser

Lỗi xảy ra trong **Do** vẫn có thể đến từ bước tìm phần tử. Validate Project và Build không tạo DOM của trang. Với Classic, selector tương đối có thể nằm trong scope của Open Browser. Chỉ đổi `ExecutionWorld` khi đã kiểm tra được target.

### Thử trên trang mẫu cục bộ

Trên máy QA có Studio và Robot 2023.10, mở khóa desktop và bật extension UiPath trong profile Chrome được dùng. Đóng các tab lab cũ và để trống cổng `127.0.0.1:18763`. Trong `uipath-workflow/` chạy một lần lệnh sau.

```powershell
node mcp/selector.mjs --chrome23-body
```

Lệnh này chọn `chrome23` riêng trong tiến trình con, kiểm tra tệp đã ghim, build bằng Studio và gọi Robot với `uia_inspect` ở chế độ lab `normal` chỉ đọc. Không mở trang nghiệp vụ, không nhập liệu hoặc bấm nút. Bài thử dùng mẫu Windows/VB 23.10 của repo, UIAutomation 23.10.17 và System 23.10.6. Hai bước Find Element và Get Attribute được lấy từ mẫu này. Không đổi dependency của project đang gặp lỗi.

| Kết quả hoặc `robotDiagnostic.step` | Điều đã quan sát và bước kiểm tra |
|---|---|
| `OPEN_BROWSER` | Kiểm tra đúng profile Chrome, quyền truy cập trang và tiến trình `ChromeNativeMessaging.exe` trong phiên Windows chạy Robot. |
| `FIND_LAB_MARKER` hoặc `READ_LAB_MARKER` | Chưa xác nhận được `CODE` có ID `mode-code` ngay trong Do. Kiểm tra UI Explorer có nhìn thấy `webctrl` trên đúng tab, rồi so sánh với Attach Browser trên tab đã tải. |
| `RESOLVE_BODY` | Marker đã qua. Find Element tìm `<webctrl tag='BODY' />` với `WaitVisible=False` và timeout 15 giây gặp lỗi. Kiểm tra loại tài liệu, frame và selector mà UI Explorer ghi được. |
| `READ_BODY_TAG` | Đã qua Find Element nhưng chưa xác nhận `Get Attribute("tag")` bằng biến `documentBody`. Kiểm tra giá trị trả về, biến và trạng thái DOM. |
| `RESOLVE_BOUND_BODY` hoặc `FIND_ROOT` | Lỗi khi tìm lại BODY trong Attach Browser hoặc đếm vùng gốc. Phân biệt với lỗi trong Do. Trên tab ngoài lab, chỉ chạy đường Attach. |
| `BODY_VERIFIED` | Đã đọc đúng ID đối chứng và tag BODY trong Do, sau đó xác minh lab qua ba lượt đọc. `injectJsTested=false`. Cần kiểm tra script trong workflow đích. |
| `BLOCKED`, lỗi Build, timeout hoặc không có báo cáo hợp lệ | Chưa kết luận được về BODY. Kiểm tra `stage` và job trước khi chạy lại. |

Nếu chỉ thất bại khi khởi động Chrome và Attach Browser lại đọc được trang đã tải, kiểm tra thời gian chờ của Open Browser. Khi Native Host khởi động chậm, UiPath 2023.10 có tùy chọn **Project Settings → UI Automation Classic → Browser → Enable retry for OpenBrowser Chrome**. Tùy chọn này có thể khởi động lại trình duyệt. Chỉ thử trong phiên QA riêng.

### Tách lỗi ngay trên trang gặp sự cố

1. Trong bản sao Studio, dùng cùng tab Chrome đã tải xong và đúng frame. Ngay trong **Open Browser → Do**, dùng **Find Element** trên một phần tử nhìn thấy được mà UI Explorer đã chỉ định. Lưu `FoundElement` và xác nhận ID bằng **Get Attribute**. Giữ `ContinueOnError=False`.
2. Lặp lại với `<webctrl tag='BODY' />`, `WaitActive=False`, `WaitVisible=False`, `TimeoutMS=15000`. Lưu `FoundElement` vào `webNode` kiểu `UiPath.Core.UiElement`. Đọc `tag` qua biến này. Nếu không ra `BODY`, dừng trước Inject.
3. Nếu đọc được BODY, dùng **Inject JS Script** Classic với `Target.Element = webNode`, xóa hẳn `Target.Selector`. Thử hàm chỉ đọc ở mục 3 và yêu cầu đầu ra `BODY`. Khi có điều hướng hoặc tải lại, tìm mới phần tử ngay trước Inject.
4. Nếu chỉ tìm được phần tử đối chứng, thử script kiểm tra `element.ownerDocument.body` qua chính phần tử đó trên trang QA. Chỉ dùng khi cùng tài liệu và đã xem xét ý nghĩa của `element`. Không tự thay BODY bằng phần tử tùy ý trong script nghiệp vụ. Nếu đọc được cả hai nhưng chỉ Inject thất bại, kiểm tra binding trong XAML. Với extension cài qua Group Policy, nhờ quản trị viên đối chiếu `DeveloperToolsAvailability` tại `chrome://policy` theo hướng dẫn MV3 của UiPath.

## 2. Kiểm tra selector bằng chính UiPath

Từ [bản clone đã cấu hình](README.md), dùng PowerShell trong `uipath-workflow/`. Bật extension UiPath trong đúng trình duyệt và mở khóa desktop. Chọn `chrome23` cho Chrome 2023.10. Edge dùng `web23` cho 2023.10 hoặc `web24` cho 2024.10. Phiên bản lab độc lập với project chứa `Process.xaml`.

```powershell
$env:SELECTORPROBE_PROFILE = 'chrome23'
node mcp/smoke.mjs --static
node mcp/selector.mjs orders-qa BUTTON --check
```

Để cho phép một tab Chrome, người vận hành thêm `"browser": "Chrome"` vào đúng mục đã duyệt trong `mcp/scopes.json` trước khi chạy. Mục không có `browser` mặc định thuộc Edge. Khởi động lại MCP khi đổi profile hoặc scope. Lệnh dò theo tag như `BUTTON` chỉ tìm phần tử con dưới vùng đã đăng ký. Không truyền `BODY` làm tag để thử document root.

`orders-qa` là ví dụ. Đổi thành tên đã đăng ký trong `mcp/scopes.json`. Nếu chưa có tệp, lấy [mẫu](mcp/scopes.example.json) và điền tiêu đề tab chính xác, `rootTag`, `rootId`, `tags` và các alias được phép. Mở một tab đích duy nhất và khởi động lại MCP sau khi đổi cấu hình. `SCOPE_OK` chỉ xác nhận profile và quyền dò tag. Xem `windows` và `shareSelectors`. Hai lệnh này chưa chạy Robot.

Nếu đã được phép đọc trang thử nghiệm, chọn **một** lệnh phù hợp.

```powershell
node mcp/selector.mjs orders-qa BUTTON --verify
```

Nếu đã biết alias chính xác của phần tử trong `scopes.json`, có thể chỉ định ngay.

```powershell
node mcp/selector.mjs orders-qa BUTTON --verify "Tra cứu đơn"
```

Đây là client của repo. Client gọi `project_inspect` → `uia_inspect` → `uia_verify` trong cùng phiên. MCP dùng Studio CLI để build khi cần và `UiRobot.exe` chạy XAML tìm phần tử rồi đối chiếu lại. Mỗi lệnh `--verify` chạy tối đa hai lượt dò chỉ đọc. Không dùng Playwright, không gửi JavaScript vào trang và không tự thử lại sau lỗi. Mỗi lệnh kết thúc phiên riêng. Trong Codex, dùng trực tiếp các công cụ MCP để giữ `candidateId` còn hiệu lực. Trên tab thật, `activity_run` chỉ hỗ trợ Get Text và Get Attribute. Để thử Inject JS, dùng project nghiệp vụ và luồng `workflow_verify` rồi `workflow_run` trên máy QA.

| Kết quả | Ý nghĩa và hướng xử lý |
|---|---|
| `VERIFIED_CURRENT_PAGE` và `VERIFIED_RELATIVE` | Đọc `selector` của lượt xác minh. Đây là XML tương đối trong đúng browser scope, cần xác nhận lại khi đổi tab hoặc tải lại trang. |
| `HIDDEN_BY_SCOPE` | Agent vẫn có thể xác minh danh tính trong MCP. Chỉ người vận hành mới nên bật `shareSelectors: true` cho đúng scope khi được phép chia sẻ XML. `shareText` là quyền riêng. |
| `AMBIGUOUS` hoặc `VERIFY_FIRST` | Xem alias đã cấu hình, hỏi người dùng nếu chưa rõ. CLI không chọn theo vị trí hoặc theo nhãn lấy từ trang. Nếu trùng alias hoặc danh sách bị cắt, thu hẹp vùng gốc. |
| `NEEDS_INDICATION` | Không có selector gốc hoặc ID phù hợp. Dùng UI Explorer hoặc Indicate trong Studio để tạo target khác. |
| `ROOT_NOT_FOUND` hoặc `AMBIGUOUS_ROOT` | Kiểm tra đúng một vùng gốc dưới BODY có tag và ID đã khai báo. |
| `NOT_FOUND` | Kiểm tra tag con, thời điểm trang tải xong và iframe. Đường dò tab thật hiện cần phần tử có ID phù hợp. Lab iframe không bảo đảm tự dò được iframe tùy ý trên trang thật. |

`candidateId` chỉ là mã tham chiếu một lần trong phiên MCP, tối đa 180 giây. Không gán mã này vào `Target.Element`, `Input element` hay `Target.Selector`. Một `UiElement` từ tiến trình Robot đã kết thúc không được chuyển sang job tiếp theo. Phải tìm lại phần tử trong chính workflow sẽ chạy JS.

## 3. Sửa trong đúng Process.xaml

1. Mở bản sao project trong Studio đúng phiên bản. Vào đúng tab và iframe. Dùng **Find Element** hoặc activity có **Output Element** để lấy phần tử ngay trước bước Inject. Lưu kết quả vào biến `webNode` kiểu `UiPath.Core.UiElement` trong phạm vi của Inject.
2. Nếu dùng VB, dừng khi `webNode Is Nothing`. Nếu có đối tượng, thử **Get Attribute** đọc `tag` hoặc `id` và đối chiếu giá trị mong đợi ngay trong cùng scope. Một biến khác `Nothing` vẫn có thể chứa node đã hết hiệu lực. Nếu vừa chuyển trang, đổi frame hoặc DOM vừa được dựng lại, tìm lại phần tử.
3. Chọn cách gắn target đúng loại activity theo bảng. Đừng bỏ qua lỗi Find Element bằng `ContinueOnError=True`. Nếu cần chạy ở đầu trang, hãy chỉ định một phần tử ổn định trong đúng tài liệu như BODY bằng Studio.
4. Thử đoạn JS chỉ đọc bên dưới trên trang QA, lưu **Script output** vào biến chuỗi và so khớp với tag đã biết, ví dụ `BUTTON`. Khi lỗi vẫn xảy ra trước khi có output, kiểm tra lại phần tử và scope trước khi sửa logic JS.

| Activity | Cách gắn phần tử |
|---|---|
| Classic `InjectJsScript` | Chọn `Target.Element = webNode` và để `Target.Selector` trống. Hoặc đặt selector phù hợp scope rồi để Element trống. Không gán cả hai. |
| Modern `NInjectJsScript` | Trong **Use Application/Browser**, dùng **Indicate in App/Browser** để chỉ định đích hoặc gán **Input element = webNode**. Nếu ở ngoài scope này, cần Input element. |

```javascript
function (element, input) {
  return String(element.tagName);
}
```

Đây là nội dung của script. Trong trình soạn biểu thức VB, truyền dưới dạng chuỗi hoặc đường dẫn tệp JS. Chọn Page khi cần biến của trang. Bài thử đọc tag chỉ cần phần tử DOM hợp lệ. Không dùng script này làm bằng chứng nghiệp vụ cho các tác vụ ghi.

## 4. Kiểm tra và sửa qua MCP

Chạy `node mcp/call.mjs`, nhập từng dòng JSON trong cùng phiên. Đổi `orders-qa` thành project đã đăng ký ở `mcp/projects.json`. Tên project và scope không bắt buộc giống nhau.

```jsonl
{"name":"workflow_inspect","arguments":{"project":"orders-qa","file":"Process.xaml"}}
{"name":"workflow_open","arguments":{"project":"orders-qa","file":"Process.xaml"}}
```

Xem `diagnostics[]` kèm số dòng. `WORKFLOW_OK` có thể đi kèm cảnh báo. Nếu mẫu Studio đã có ô UiElement trống và biến `webNode` đã được khai báo, có thể gắn nó trên revision riêng. Thay `baseHash` và `idRef` bằng giá trị thật từ workflow vừa mở.

```json
{"name":"workflow_write","arguments":{"project":"orders-qa","file":"Process.xaml","baseHash":"<baseHash>","compose":{"idRef":"InjectJsScript_1","targetElement":"webNode"}}}
```

Với `INJECT_JS_BODY_REQUIRES_RUNTIME`, MCP đã thấy selector BODY tĩnh. Nếu vừa kiểm tra đúng node trong Studio, có thể yêu cầu thay riêng selector này trên bản sao bằng lệnh sau.

```json
{"name":"workflow_write","arguments":{"project":"orders-qa","file":"Process.xaml","baseHash":"<baseHash>","compose":{"idRef":"InjectJsScript_1","targetElement":"webNode","replaceBodySelector":true}}}
```

MCP yêu cầu hai activity Classic liền nhau trong Sequence trực tiếp của **Open Browser → Do** với `BrowserType="Chrome"`. Find Element phải ghi vào biến UiElement trên, cùng selector BODY đơn trên cả hai activity, `ContinueOnError` bỏ trống hoặc False. Nếu giữ Get Attribute xen giữa, dùng Studio để gắn biến và lưu lại. Trường hợp có iframe, selector động hoặc target khác phải được xem xét riêng. MCP không tự thay selector đã có khi thiếu tùy chọn này.

- `targetElement` nhận tên biến, không có dấu ngoặc vuông. Dùng riêng, không ghép chung với `properties` trong bước đó. Chỉ nhận một biến `UiElement` trong Sequence bao quanh hoặc InArgument tương ứng. MCP không tự tạo biến hay bước Find Element.
- `TARGET_TEMPLATE_REQUIRED` nghĩa là thiếu ô tương thích, cấu trúc chưa được hỗ trợ hoặc có target cạnh tranh. Dùng Indicate và lưu lại mẫu bằng Studio đúng phiên bản. `TARGET_ELEMENT_REQUIRED` yêu cầu kiểm tra tên, kiểu và phạm vi biến.
- `INJECT_JS_TARGET_MISSING` là cảnh báo không thấy target cục bộ. `INJECT_JS_INPUT_ELEMENT_REQUIRED` chỉ ra activity Modern bên ngoài scope. `INJECT_JS_TARGET_CONFLICT` yêu cầu bỏ một trong hai binding Classic. `INJECT_JS_ELEMENT_REQUIRES_RUNTIME` yêu cầu kiểm tra giá trị thật khi chạy.
- Kiểm tra diff và `workflow_inspect` trên revision mới. Xem `targetDiagnostics` của `workflow_verify` ở Plan. Chỉ Build và gọi `workflow_run` trên máy QA được phép khi đã kiểm tra luồng cấp giá trị. Nếu gặp `ACTIVITY_FAILED` và `next=CHECK_UI_TARGET`, kiểm tra activity lỗi trong log vì exception này cũng có thể đến từ activity khác.
- Khi probe lỗi, giữ `jobId`, `code`, `stage` và `robotDiagnostic` nếu có. MCP chỉ trả bước lỗi và nhóm ngoại lệ từ báo cáo khớp. Nếu chưa có báo cáo hợp lệ, trường này có thể vắng mặt. Không gửi toàn bộ báo cáo, log, HTML hoặc selector có dữ liệu riêng.

## Tài liệu UiPath

- [Find Element Classic](https://docs.uipath.com/activities/other/latest/ui-automation/wait-ui-element-appear), [kết nối Chrome 2023.10](https://docs.uipath.com/studio/standalone/2023.10/user-guide/cannot-communicate-with-browser-chrome) và [các giới hạn của extension MV3](https://docs.uipath.com/studio/standalone/2023.10/user-guide/known-issues-specific-to-mv3-extensions-chrome).
- [Classic Inject JS Script](https://docs.uipath.com/activities/other/latest/ui-automation/inject-js-script) và [Modern Inject JS Script](https://docs.uipath.com/activities/other/latest/ui-automation/n-inject-js-script).
- [get-default-xaml](https://docs.uipath.com/uipath-cli/standalone/latest/user-guide/uip-rpa-activities-get-default-xaml) trả về mẫu activity. Với [uip rpa uia](https://docs.uipath.com/uipath-cli/standalone/latest/user-guide/uip-rpa-uia), dùng `uip rpa uia --help` để xem các lệnh mà Studio và UIAutomation trên máy cung cấp. Client trên không phụ thuộc vào nhóm lệnh động này.
