# Kiểm thử UiPath Workflow MCP 3.2.2

## Chrome 2023.10 trong Open Browser

- Trên Linux, `npm test` đạt 135/135. Ba worker trong `node --test test/bridge.mock.mjs test/business.mock.mjs test/studio.mock.mjs` đạt 220/220 kiểm thử với tiến trình UiPath mô phỏng. Đã kiểm tra riêng tệp XAML, thứ tự tìm marker và BODY trong Do, việc truyền UiElement, bước tìm lại trong BrowserScope và cách từ chối bằng chứng sai trình duyệt.
- `chrome23`, `web23` và `web24` đạt `STATIC_OK` và 66 kiểm tra báo cáo tổng hợp cho từng profile. Xem thêm `tests/Test-WebProfiles.ps1` để thử chặn selector sai trình duyệt trước khi gọi Robot.
- Trong thư mục tạm không có `node_modules`, client stdio nhận `INJECT_JS_BODY_REQUIRES_RUNTIME` từ mẫu giả lập, tạo revision với `replaceBodySelector` và lập kế hoạch có `INJECT_JS_ELEMENT_REQUIRES_RUNTIME`. SHA-256 của tệp ban đầu không đổi.
- `node mcp/selector.mjs --chrome23-body` trên Linux dừng ở `windows_required`. [Kiểm tra trên Windows](INJECT-JS.md) vẫn cần cho cả lab Chrome và script nghiệp vụ. Không dùng kết quả lab để kết luận về Inject JS.

## Selector và Inject JS Script 3.2.1

- Trên Linux với Node.js và PowerShell 7.4.19, `npm test` trong `mcp/` đạt 125/125, bộ worker mô phỏng đạt 173/173. Mỗi profile `web23` và `web24` có `STATIC_OK` và qua 62 kiểm tra bằng chứng tổng hợp.
- Trước khi sửa, trường hợp Classic chỉ có Page và không có Target bị bỏ qua khi kiểm tra tĩnh. Các ca mới kiểm tra Target trống, chỉ có anchor, xung đột Selector và Element, biến sai phạm vi, ẩn selector theo cấu hình và loại bỏ dữ liệu sai hoặc cũ khỏi chẩn đoán lỗi Robot.
- Thử `mcp/server.mjs` trong hai thư mục tạm không có `node_modules`. Cả hai phiên bản nhận ra `INJECT_JS_TARGET_MISSING` trên mẫu thử, tạo `REVISION_CREATED` và `TEST_PLAN_READY` kèm `INJECT_JS_ELEMENT_REQUIRES_RUNTIME`. XAML gốc giữ nguyên SHA-256. Chưa chạy JS hoặc Robot thật, chưa xác nhận nguyên nhân trên máy Windows cụ thể.
- [Hướng dẫn nghiệm thu Windows](INJECT-JS.md) gồm kiểm tra quyền, lệnh dò chỉ đọc trên tab được duyệt và bài kiểm tra đọc tag từ phần tử vừa tìm.


## Kết quả cho 2024.10

Kiểm tra trên Linux với Node.js và PowerShell 7.4.19. Phần chạy Windows còn chờ nghiệm thu theo [hướng dẫn 2024.10](UIPATH-2024.md).

| Nhóm | Kết quả đã quan sát | Giới hạn |
|---|---|---|
| Build TypeScript, kiểm thử module và SDK stdio | 110/110 đạt, gồm quyền chạy riêng `Process.xaml` và kiểm tra profile khi tạo Build | Kiểm tra đầu vào và kết quả ngoại tuyến |
| Bản clone tách biệt, đường dẫn có dấu cách | Tạo TOML, kiểm tra đủ 17 tệp ghim, nhận 17 công cụ và `STATIC_OK` trên cả `web23` và `web24` | Chưa gọi Studio |
| Kiểm tra project | Bốn mẫu từ 2021.10 đến 2024.10 đều trả `NO_STATIC_CONFLICT`. Cả 30 ca, gồm 8 ca mới, trả `TEST_PLAN_READY` | `restoreVerified=false`, `robotRun=false`, `verified=false` |
| Tạo và chỉnh sửa bằng MCP | Đọc `ref-2024/Process.xaml`, Plan cho Log Message, sửa DisplayName trên revision, lập ca thử và so lại hash gốc | Chưa lấy mẫu Fetch từ `uip` thật |
| Worker Studio, Robot và cầu nối PowerShell | `node --test` báo 173/173 đạt, gồm 169 ca con trong bốn nhóm mô phỏng. Đã thử sai phiên bản, sai package và báo cáo sai profile | Các tiến trình UiPath được mô phỏng |
| Kiểm tra bằng chứng độc lập | Mỗi lab đạt 62 kiểm tra báo cáo tổng hợp. Bộ kiểm tra metadata nhận đúng phiên bản và chặn CLI prerelease | Chưa mở Edge hoặc chạy activity thật |

Để lặp lại từ `uipath-workflow/` trên máy phát triển đã có Node.js và PowerShell, dùng các lệnh sau. Bước cài dependency chỉ phục vụ build và test mã nguồn. Trên Linux, đặt `SELECTORPROBE_PWSH` trỏ tới tệp thực thi `pwsh` để chạy cả phần Static.

```powershell
Push-Location .\mcp
npm ci
npm test
$profileBefore = $env:SELECTORPROBE_PROFILE
try {
    Remove-Item Env:SELECTORPROBE_PROFILE -ErrorAction SilentlyContinue
    node --test test/studio.mock.mjs test/business.mock.mjs test/bridge.mock.mjs
} finally {
    $env:SELECTORPROBE_PROFILE = $profileBefore
}
Pop-Location
.\tests\Test-Host2024.ps1
.\tests\Test-Evidence.ps1 -WebProfile web23
.\tests\Test-Evidence.ps1 -WebProfile web24
```

Để nghiệm thu thật, lưu riêng kết quả Validate Project, bản ghi `ACTIVITY_VERIFIED` của ca nghiệp vụ, `FULL_PASS` (7/7 và 9/9) và `LAB_OK` cho Edge. Kiểm tra phiên bản cài thực tế và mã job của từng lượt. Bản 3.2 chưa có những kết quả này trên Windows.

Bộ kiểm thử Chrome ở repo cha chạy riêng trên Linux với giới hạn thời gian. Cùng 12 ca lỗi, 1 ca bị hủy và 4 ca bỏ qua như bản trước, chủ yếu liên quan IPC và profile trình duyệt. Các tệp bên ngoài `uipath-workflow/` giữ nguyên.

## Lịch sử 3.1 · Kiểm tra cài đặt từ Git

Có thể chạy riêng bốn bài thử bằng `node --test mcp/test/onboarding.test.mjs` từ `uipath-workflow/`. Các bài thử dùng thư mục tạm và không cấp quyền cho máy đang dùng. Theo [README](README.md) và [các yêu cầu mẫu](PROMPTS.md) để nghiệm thu với agent.

- Trên Linux, bốn bài thử cài đặt đều đạt. Chúng kiểm tra tạo lại cấu hình, giữ tệp có sẵn, từ chối đường dẫn chuyển hướng, quyền của ca đầu và liên kết tài liệu. Bộ kiểm thử của module sau khi bổ sung có 98 ca đạt, 0 lỗi và 1 ca bỏ qua do thiếu PowerShell.
- Trong bản sao cô lập, Codex phát hiện skill trong repo và đọc cấu hình MCP sau khi project được tin cậy. Lệnh lấy từ cấu hình trả đủ 17 công cụ qua stdio. Chưa thử lượt hội thoại với mô hình trong phiên Codex này.
- Trên bản clone thử có dấu cách trong đường dẫn, 13 tệp đã ghim khớp, ba project mẫu trả `NO_STATIC_CONFLICT` và 22 tình huống tạo được Plan. Thử `activity_schema` ở Plan và sửa DisplayName của Sequence trên bản sao `ref-demo/Process.xaml` cho kết quả `REVISION_CREATED` rồi `TEST_PLAN_READY`. Hash của bản gốc giữ nguyên. Chưa chạy Fetch bằng CLI thật, Studio hoặc Robot.
- Các con số trên chỉ áp dụng cho module này. Bộ kiểm thử cầu nối Chrome ở thư mục cha dùng môi trường riêng.

## Kết quả bản 3.1 trước khi bổ sung cài đặt từ Git

- TypeScript biên dịch thành công. Nhóm Node có 94 ca đạt, 0 lỗi và 1 ca bỏ qua do cần PowerShell thật. Kiểm tra giao thức dùng SDK qua stdio. Hai nhóm test CLI sinh mẫu dùng phản hồi mô phỏng. Không dùng kết quả này để khẳng định đã gọi thành công trên máy Windows.
- Kiểm tra năm cấu hình gồm Windows và Windows-Legacy trên 2021.10, 2022.10 cùng Windows trên 2023.10. Bao gồm điều kiện bản vá 2021.10.6, phát hiện dùng nhầm package, tên assembly, trường activity, duyệt đường dẫn workflow, revision cũ, binding và kỳ vọng độc lập.
- Đọc tĩnh metadata từ 26 bản package. Đối chiếu hai dự án cộng đồng trên 2021.10.4 Legacy và 2022.10.4 Windows với 20 và 16 XAML. Nhận diện System, UIAutomation, Excel và Testing ở cả hai dự án. Còn một cảnh báo thật về đường dẫn động trong Tests/GeneralTestCase.xaml của dự án 2021. Không thực thi mã của các dự án này. Xem [nguồn và phiên bản](REFRAMEWORK-DEPENDENCIES.md).
- Một agent sử dụng bản 2021 qua stdio đã tạo riêng Tests/ReadSettings.xaml từ mẫu InitAllSettings, sửa DisplayName, kiểm tra lại hai bản và lập ca đối chiếu QueueName, MaxRetryNumber. Hash của project gốc giữ nguyên.
- Gói có 22 tình huống Plan. Mỗi năm 2021 và 2022 có tám ca gồm cấu hình, tái sử dụng mẫu, ca thành công, lỗi nghiệp vụ, lỗi kỹ thuật, hết dữ liệu, lô xử lý và phương án recipe dự phòng. Năm 2023 có sáu ca cũ đã cập nhật cho API 3.1.
- Phân tích tĩnh cấu trúc BrowserScope, nhánh Modern, iframe và selector động chỉ mô tả cách workflow tìm mục tiêu. Cần kiểm tra lại trong phiên trình duyệt được ủy quyền.

## Nghiệm thu Windows còn lại

1. Chọn máy Windows cài Studio và Robot đích. Kiểm tra report [tương thích](AUTHORING.md), nguồn package, phiên bản chính xác, quyền chạy và dữ liệu giả. Mở bản sao trong Designer, giữ đúng đích và thực hiện Validate Project.
2. Với máy có uip đã cấu hình, chạy activity_schema Plan và Fetch cho một activity đã biết. So sánh ứng viên với schema trong Studio đích. Nếu khác nhau, chuyển sang mẫu đã lưu trong chính Studio đích. Không ép khớp bằng cách nâng package.
3. Chạy lần lượt ref-config, ref-order, ref-reject, ref-system, ref-empty và ref-batch của đúng năm bằng hướng dẫn trong BUSINESS.md. Đối chiếu version, cliVersion, robotVersion và mã phiên bản thực tế của các gói. Giữ các trường hợp khách hàng riêng biệt.
4. Thử thay MaxRetryNumber thành 0 trên một bản sao khác. Chuẩn bị ca mới. Lô phải trả success=1|business=1|system=2|retries=0|cleanup=True. Thử một bản sao thiếu khóa và kiểm tra System.InvalidOperationException. Không sửa kỳ vọng của ca chuẩn để chấp nhận kết quả lệch.
5. Kiểm tra nhận diện lỗi khi trộn Studio và Robot khác dòng, sai gói, selector chưa xác minh, timeout và sự cố sau khi ghi. Chỉ báo Robot chạy khi bằng chứng của job hợp lệ.

Các bước trên chưa được chạy trên Studio, CLI uip, PowerShell hoặc Robot thật cho phiên bản 3.1. Kết quả các bản trước dưới đây chỉ nhằm lưu lịch sử.

---

## Dữ liệu lịch sử của UiPath Workflow MCP 3.0

## Phần mở rộng nghiệp vụ

| Kiểm tra trên Linux | Kết quả và giới hạn |
|---|---|
| MCP và TypeScript | Lần chạy đầu 59/59 đạt. Sau khi bổ sung kiểm tra chẩn đoán, nhóm kiểm thử Node không gồm stdio đạt 57/57. Các nhóm này có ca trùng nhau. |
| Lập kế hoạch | Sáu tệp examples đều tạo TEST_PLAN_READY. Mẫu normalize tạo và sửa child trong hai revision. |
| Kiểm tra CoreWF | 8 ca Process, 10 lô State Machine. Khi chạy Main dùng thành phần thay thế Invoke Workflow File để nối đối số và gọi Process trong CoreWF. |
| Đối chiếu kết quả | 13 ca kiểm tra workflow McpVerify với cùng cách gọi thay thế. Chín ca đúng được chấp nhận và bốn ca cố ý sai bị từ chối. |
| Dùng qua agent | Agent đọc sơ đồ State Machine, tạo workflow mới, sửa biểu thức, lập ca `" ab9 "` thành `"AB9"` và giữ nguyên ba tệp nguồn. |
| Chạy lại nhóm PowerShell | Cơ chế duyệt tự động chặn lần chạy chung do phát hiện kết nối tới dịch vụ chẩn đoán Visual Studio, chưa xác định dữ liệu gửi đi. Không tính lượt này là đạt. |

Chưa nghiệm thu trên UiPath Studio hoặc Robot Windows. CoreWF, kiểm tra giao thức và các bản mô phỏng chưa kiểm chứng khả năng mở Designer, khôi phục package, publish, khởi động Robot hay tác động của activity lên hệ thống thật. Dùng [BUSINESS.md](BUSINESS.md) để nghiệm thu trên Windows. Lưu bằng chứng của từng job. Đối với project thật, kiểm tra thêm dữ liệu lặp, lỗi sau khi đã ghi, dừng quy trình và dọn dẹp.

---

## Dữ liệu tham chiếu từ SelectorProbe MCP 2.0

### Kết quả kiểm tra trên Linux của bản 2.0

| Tầng | Kết quả |
|---|---|
| TypeScript và giao thức | 43/43 kiểm thử đạt, gồm MCP SDK kết nối thật qua stdio với bản đóng gói độc lập, kiểm tra schema, sai profile, đường dẫn ngoài phạm vi, thiếu package, kế hoạch cũ, trạng thái trùng, ID hết hiệu lực và báo cáo sai. |
| Sửa XAML | Cố tình đổi orders-panel thành orders-typo trên bản thử. Cả xaml_repair và project_check tự sửa được trên bản sao qua MCP. Tệp gốc giữ nguyên. PowerShell trên bản sao trả STATIC_OK. |
| Cầu nối Robot | 33/33 kịch bản ngoại tuyến qua PowerShell với tiến trình Robot mô phỏng. Có kiểm tra khóa, timeout, nhập Unicode, thay đổi nguồn, gói và báo cáo. |
| Studio CLI | 24/24 kịch bản PowerShell với CLI mô phỏng. Có kiểm tra manage cho hai gói strict, kết quả analyze, publish, lỗi manifest và package. |
| Kiểm tra bằng chứng 1.2 | Chạy lại 60/60 ca dữ liệu tổng hợp cho Assert-Suite. |
| Máy Windows | Chưa kiểm chứng Studio CLI, Windows PowerShell 5.1, khôi phục package, extension Edge hoặc Robot thật. Full trên Linux phải trả BLOCKED với windows_required. |

Các số trên không cộng thành số ca Robot chạy thật. Kiểm tra lại bản phát hành từ thư mục giải nén bằng `node mcp/smoke.mjs --static`. Trên Windows cần chạy `node mcp/smoke.mjs --full`, đọc job.json, các verification.json và báo cáo từng suite. Đối chiếu 7 + 9 ca, 40 + 58 quan sát và 12 + 36 phép kiểm tra activity trong bộ probe. Quy trình MCP còn phải trả LAB_OK. Project nghiệp vụ cần bộ kiểm thử riêng.

### Chạy lại từ mã nguồn

Cần Node, npm và PowerShell. Từ thư mục mcp dùng các lệnh sau. Nếu dùng Linux, đặt SELECTORPROBE_PWSH tới tệp thực thi pwsh để kích hoạt cả kiểm tra tĩnh qua SDK.

```powershell
npm ci
npm test
node --test test/bridge.mock.mjs test/studio.mock.mjs
```

Hai tệp mock chỉ chạy với bản sao thử nghiệm và tiến trình mô phỏng. Dòng tổng của Node tính thêm hai nhóm cha, tương ứng 59 mục cho 57 ca. Không dùng dữ liệu tổng hợp để chấp nhận lần chạy Robot. Các ghi chú tiếp theo mô tả kết quả trước đó của lõi workflow 1.2.

## Kiểm thử bộ workflow 1.2

**Trạng thái G1 · Chờ chạy trên Windows.** Đã kiểm tra được các workflow và điều kiện ra quyết định. Khả năng nhận diện phần tử và thao tác trong Edge còn phải đo với Robot thật.

## Trạng thái xác minh 1.2

| Thành phần | Đã đo được |
|---|---|
| Lệnh Full | BLOCKED ở environment, mã thoát 2. Máy đang dùng là Linux. Studio CLI và Robot chưa chạy, chưa có NUPKG bàn giao. |
| Lệnh Static | STATIC_OK với ba workflow, tám lời gọi Invoke Workflow File và bốn tệp nguồn được tính SHA-256. |
| UiPath.CLI.Windows 23.10.9351.15515 | Thử chạy thật package analyze và package pack qua DLL của gói chính thức với cấu hình gốc. Cả hai dừng khi khởi động .NET ở mã 150 do thiếu Microsoft.WindowsDesktop.App 6.0 x64. Không có kết quả phân tích hoặc đóng gói. |
| Kiểm tra cấu trúc PowerShell | 25/25 tình huống trên PowerShell 7, gồm một bản hợp lệ và 24 bản thay đổi có lỗi. |
| Đối chiếu kết quả | 60/60 tình huống tổng hợp, gồm hai bộ hợp lệ và 58 trường hợp phải loại. Chạy lại bằng `powershell.exe -NoProfile -File .\tests\Test-Evidence.ps1`. |
| Điều phối | Kiểm tra 15 tình huống trên bản sao có thay phần nhận diện máy và chương trình ngoài bằng tiến trình giả lập. Kiểm tra cả hai nhánh đóng gói, sai phiên bản, thiếu báo cáo, bấm sai form, thay gói lúc đang chạy và timeout. Kiểm tra thêm thao tác chặn chạy lại khi chưa rõ trạng thái cũ. |
| RunSuite 1.2 | CoreWF nạp bản mới với 0 lỗi, 0 cảnh báo. Từ chối mã lượt sai và giữ nguyên báo cáo đã có. Đã kiểm tra truyền mã lượt xuyên suốt trên bản sao dùng dữ liệu giả lập. |

Các lần chạy mô phỏng kiểm tra bộ điều phối và bộ đọc báo cáo. Chỉ số nghiệm thu Robot thật tại thời điểm đóng gói vẫn là **chưa chạy**. Trên Windows cần kiểm tra cả Windows PowerShell 5.1, chính sách máy, phiên desktop, Edge và khả năng lấy selector.

## Kiểm tra XAML trên Linux

Hai workflow SelectorProbe và VerifyResult giữ nguyên nội dung từ bản 1.1. Kết quả kiểm tra riêng của chúng được giữ lại. RunSuite được kiểm tra lại sau khi bổ sung mã lượt.


| Hạng mục | Kết quả và phạm vi |
|---|---|
| Cấu hình | Project Windows/VB, 3 XAML, 2 dependency ghim phiên bản, không có lỗi đọc hoặc cảnh báo từ kiểm tra cấu hình |
| CoreWF | Cả 3 XAML nạp được, ActivityValidationServices báo 0 lỗi và 0 cảnh báo. Trình nạp thử ánh xạ namespace ui tới các kiểu trong assembly UiPath. Đây là bước kiểm tra độc lập với Studio. |
| Biểu thức | 444 biểu thức của SelectorProbe biên dịch riêng bằng .NET 6 với Option Strict On, 0 lỗi. Trình biên dịch có cảnh báo về API Windows và tham chiếu assembly. |
| VerifyResult | 53/53 ca qua WorkflowInvoker trên tệp XAML giao kèm, dùng dữ liệu đầu vào tổng hợp. Bao gồm sai giá trị, số khớp, nhầm phần tử, sai bộ đếm, thiếu kỳ vọng và activity ngoài danh sách. |
| SelectorProbe | 10/10 ca từ chối đầu vào qua WorkflowInvoker trên XAML giao kèm. Kiểm tra trạng thái, báo cáo trả ra, cờ xác minh và việc giữ nguyên tệp trùng tên. Không đi vào nhánh tương tác Edge. |
| RunSuite | Đã thử logic tổng hợp trên bản sao với bước gọi Robot con được thay bằng kết quả giả lập. Dữ liệu đúng qua 7 và 9 ca. Dữ liệu có một lần bấm nhầm ở ca thứ ba làm cả hai luồng dừng sau hai ca đạt. |
| Giao diện giữa các workflow | Đối chiếu tên, hướng và kiểu đối số của các lệnh Invoke Workflow File với tệp đích. |

Không sử dụng công cụ điều khiển trình duyệt khác để chấm kết quả. Bản ZIP gồm project, tài liệu, bộ chạy PowerShell, kiểm tra hồi quy và máy chủ trang thử tĩnh. Các kết quả mô phỏng không được đóng gói làm bằng chứng chạy Robot.

## Phiếu nghiệm thu trên máy thử

Ghi phiên bản Studio, Robot, Edge và extension, tài khoản thử, phiên bản gói cùng đường dẫn báo cáo đã loại dữ liệu nhạy cảm.

- [ ] Verify-Full.cmd trả mã 0, verification.json đúng runId có FULL_PASS, fullVerified=true và hai mã suite khác nhau. Kiểm tra mã gói, đường dẫn và phiên bản.
- [ ] Studio khôi phục dependency và Validate Project thành công. Ghi riêng kết quả Analyzer, Publish và chạy bằng Robot.
- [ ] UI Explorer của project nhận diện webctrl, thuộc tính url của trang, id, name, innertext và value của phần tử phù hợp.
- [ ] RunSuite chỉ đọc đạt 7/7. Ca dương có 9 quan sát nhận dạng, 3 lần đọc trạng thái ban đầu, 0 lần bấm.
- [ ] Ca duplicate trả 2 ứng viên và không bấm. Missing và wrongroot dừng đúng lý do.
- [ ] RunSuite bật thao tác đạt 9/9. Mỗi ca dương có thêm 3 kiểm tra TypeInto, Click và GetText. Ca slow chờ phản hồi mà không bấm lại.
- [ ] Mở một tab lab ở mode normal. Thử GetText với kỳ vọng “Tra cứu”, đổi thành “Sai nhãn” rồi để trống. Ba lần lần lượt phải trả VERIFIED_CURRENT_PAGE, ASSERTION_FAILED và OBSERVED_ONLY.
- [ ] Mở tab ở mode duplicate và chọn lại bằng in_SelectedId trong chính tab này. Tải lại trang để đổi ID rồi thử lại ID cũ, yêu cầu không tự chuyển sang nút còn lại.
- [ ] Chạy lại ở một phiên Edge mới độc lập. Đối chiếu selector đã lưu và các ID động. Ghi mức can thiệp cần thiết trên màn hình đích thật.

Nếu có sai đích, dừng nhánh thao tác và kiểm tra báo cáo. Không suy ra tính ổn định trên ứng dụng khác từ kết quả của trang mẫu.
