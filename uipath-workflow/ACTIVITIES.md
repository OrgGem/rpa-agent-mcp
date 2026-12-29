# Chọn và nối activity trong UiPath Studio 2023.10 và 2024.10

Hướng dẫn cho agent sửa workflow **Windows / Visual Basic**. Ví dụ trích từ [RunSuite.xaml](SelectorProbe/RunSuite.xaml), [SelectorProbe.xaml](SelectorProbe/SelectorProbe.xaml) và [VerifyResult.xaml](SelectorProbe/VerifyResult.xaml) bản 1.2. Các đoạn XML dùng khai báo namespace của tệp gốc. Khi tạo bước mới trong project riêng, để Studio cấp `IdRef` mới.

Trước khi thêm activity hãy xem [cơ chế lấy schema](AUTHORING.md) và [các phiên bản gói](REFRAMEWORK-DEPENDENCIES.md). Những đoạn XAML bên dưới minh họa bản 2023.10. Không sao chép sang bản khác nếu chưa đối chiếu.

Với 2024.10, kiểm tra trực tiếp [Read Range Workbook](studio-work/ref-2024/Framework/InitAllSettings.xaml), [Invoke Workflow File trong State Machine](studio-work/ref-2024/Main.xaml) và [activity trong BrowserScope](SelectorProbe24/SelectorProbe.xaml). Mẫu web24 dùng lại workflow đã có với package 24.10. Luôn xác nhận Designer trước khi dùng trong dự án thật. [Hướng dẫn theo phiên bản](UIPATH-2024.md) nêu rõ giới hạn khi lấy schema từ CLI.

## 1. Xác định đúng kiểu trước khi sửa

Gửi từng dòng sau cho `node mcp/call.mjs` từ thư mục giải nén. Hai lệnh chỉ đọc, không chạy Robot.

```jsonl
{"name":"project_inspect","arguments":{}}
{"name":"workflow_inspect","arguments":{"project":"probe","file":"RunSuite.xaml"}}
```

Đối chiếu [project.json](SelectorProbe/project.json) với đầu mỗi XAML. Workflow mặc định là `SelectorProbe.xaml`. `RunSuite.xaml` là điểm vào thứ hai. `VerifyResult.xaml` được gọi nội bộ.

| Khi cần | Xem ở đâu | Ví dụ thực tế |
|---|---|---|
| Khôi phục gói NuGet | `project.json → dependencies` | `UiPath.System.Activities` ghim `[23.10.6]`, `UiPath.UIAutomation.Activities` ghim `[23.10.17]`. |
| Đọc tên thẻ XAML | `xmlns` trên `Activity` | Namespace mặc định chứa `Assign`, `ForEach` của Windows Workflow Foundation (WF). `ui` trỏ tới `http://schemas.uipath.com/workflow/activities`. Cả hai gói UiPath đều dùng tiền tố này. |
| Dùng tên rút gọn trong VB | `TextExpression.NamespacesForImplementation` | `System.Collections.Generic` cho `List(Of Object)`, `System.Linq` cho `matches.Take(20)`. Kiểm tra riêng từng workflow. |
| Phân giải assembly cho biểu thức | `TextExpression.ReferencesForImplementation` | `System.Linq`, `Microsoft.VisualBasic.Core`, `Newtonsoft.Json`. Một assembly có thể đến từ runtime hoặc dependency gián tiếp. |
| Chọn kiểu cụ thể | `x:TypeArguments` | `scg:List(x:Object)` tương ứng VB `List(Of Object)`. Với `ForEach`, tham số là kiểu của **một phần tử**. |

Ví dụ, `RunSuite.xaml` khai báo `xmlns:j="clr-namespace:Newtonsoft.Json.Linq;assembly=Newtonsoft.Json"` để dùng `j:JObject` cho biến `data`. Biểu thức VB ở dòng 352 là `Newtonsoft.Json.Linq.JObject.Parse(probeJson)`. Tiền tố `j` chỉ có nghĩa trong XAML. Để cài gói, dùng Manage Packages trong Studio.

## 2. Gán giá trị và rẽ nhánh

Trong `VerifyResult.xaml`, biến chuỗi `failureReason` thuộc `Sequence.Variables` của chuỗi ngoài cùng. Mỗi điều kiện chỉ ghi lỗi nếu biến còn trống. Nhờ vậy, đầu ra `out_Reason` giữ nguyên lỗi đầu tiên. Đây là nhánh không tìm thấy phần tử ở dòng 64–75.

```xml
<If Condition="[String.IsNullOrEmpty(failureReason) AndAlso (in_MatchCount = 0)]" DisplayName="Require a match" sap2010:WorkflowViewState.IdRef="If_3">
  <If.Then>
    <Assign DisplayName="Record NOT_FOUND" sap2010:WorkflowViewState.IdRef="Assign_3">
      <Assign.To>
        <OutArgument x:TypeArguments="x:String">[failureReason]</OutArgument>
      </Assign.To>
      <Assign.Value>
        <InArgument x:TypeArguments="x:String">["NOT_FOUND"]</InArgument>
      </Assign.Value>
    </Assign>
  </If.Then>
</If>
```

`Assign.To` cần nơi ghi được. `Assign.Value` nhận giá trị cùng kiểu. Trong trình soạn biểu thức VB, nhập `"NOT_FOUND"`. XAML lưu biểu thức trong `[...]`. Khi viết thuộc tính XML, mã hóa `"`, `<` và `&` thành `&quot;`, `&lt;` và `&amp;`. Nếu một nhánh có nhiều bước, đặt chúng trong một `Sequence`.

## 3. Lặp, lưu kết quả và xử lý lỗi

| Công việc | Mẫu cần xem | Cách nối |
|---|---|---|
| Duyệt từng ca | `RunSuite.xaml` dòng 128–155 | `ForEach.Values` nhận mảng chuỗi. `ForEach`, `ActivityAction` và `DelegateInArgument` cùng dùng `x:String`. Biến `caseSpec` chỉ dùng trong thân vòng lặp. |
| Tích lũy kết quả | `RunSuite.xaml` dòng 109–116, 528 và 606 | Khởi tạo `results` bằng `New List(Of Object)()` trước vòng lặp. `AddToCollection` có `Collection="[results]"`, `x:TypeArguments="x:Object"` và `Item` là một `Dictionary(Of String,Object)` cho mỗi ca. |
| Chờ phản hồi | `SelectorProbe.xaml` dòng 2097–2132 | `While` kiểm tra `pollCount < 20 AndAlso actualText <> expectedText`. Mỗi lượt đợi 250 ms, tìm lại, đọc, chuẩn hóa rồi tăng bộ đếm. Thời gian tìm và đọc cộng thêm vào thời gian đợi. `Click` nằm ngoài vòng lặp. |
| Dừng khi sai | `RunSuite.xaml` dòng 305 và 567–618 | `Throw` tạo `New System.InvalidOperationException(failure)` trong `TryCatch.Try`. `Catch` dùng `s:Exception`. Chỉ trong nhánh bắt lỗi mới dùng được `suiteError`. Lưu `suiteError.GetType().FullName` vào biến ngoài rồi ghi báo cáo sau `TryCatch`. |

Trong thân vòng lặp, biểu thức VB `caseSpec.Split("|"c)(0)` lấy chế độ của ca hiện tại. Đặt biến dùng chung ở `Sequence` nhỏ nhất bao trùm các bước đọc và ghi. Ví dụ, `results` dùng cả trong `Try`, `Catch` và khi xuất JSON. Khởi tạo lại biến này trong vòng lặp sẽ làm mất kết quả các ca trước.

## 4. Truyền đối số sang workflow con

Đọc `x:Members/x:Property` ở tệp con trước. Trong `ui:InvokeWorkflowFile.Arguments` của tệp gọi, `x:Key` là tên đối số bên con. Nội dung trong ngoặc vuông là biểu thức hoặc biến bên gọi. Kiểm tra cả hướng truyền và kiểu dữ liệu. Đoạn dưới trích bốn trong mười ánh xạ ở `RunSuite.xaml` dòng 274–283.

```xml
<InArgument x:Key="in_Exercise" x:TypeArguments="x:Boolean">[in_Exercise]</InArgument>
<InArgument x:Key="in_OrderCode" x:TypeArguments="x:String">[orderCode]</InArgument>
<OutArgument x:Key="out_State" x:TypeArguments="x:String">[probeState]</OutArgument>
<OutArgument x:Key="out_ReportPath" x:TypeArguments="x:String">[probePath]</OutArgument>
```

`SelectorProbe.xaml` còn gọi `VerifyResult.xaml`. Ở dòng 1398–1411, kỳ vọng độc lập là `"Sẵn sàng"`, giá trị thực lấy từ `beforeText`, hai kết quả trả về là `checkOk` và `checkReason`. Trình kiểm tra so sánh bằng `StringComparison.Ordinal` sau `Trim()`. Đừng lấy chính kết quả đọc làm kỳ vọng.

## 5. Tìm và đọc phần tử trên Edge

Dự án bật `modernBehavior` nhưng các bước dưới đây dùng **Classic**. Tên hiển thị trong Studio có thể khác tên lớp trong assembly Windows của gói UIAutomation 23.10.17.

| Bước | Thẻ và thuộc tính trong `SelectorProbe.xaml` |
|---|---|
| Gắn tab | `ui:BrowserScope` với `Selector="[pageSel]"`, `BrowserType="Edge"` và `UiBrowser="[sessionBrowser]"`. |
| Đếm ứng viên | `ui:FindChildren` trả `Children="[matches]"` kiểu `scg:IEnumerable(ui:UiElement)`. Đếm vùng gốc rồi mới tìm trong `Element="[scopeRoot]"`. Chỉ gọi `First()` khi đã xác nhận đúng một kết quả. |
| Find Element | `ui:WaitUiElementAppear` dùng `Selector="[targetSel]"` trên `ui:Target` và trả `FoundElement="[resolvedNode]"` kiểu `ui:UiElement`. |
| Get Attribute | `ui:GetAttribute` đọc `id` từ `resolvedNode` vào `resolvedId` qua `ui:GetAttribute.Result`. So lại ID trước khi dùng. |
| Get Text | `ui:GetValue` trả chuỗi qua `ui:GetValue.Value`, như ở dòng 1358–1365 dưới đây. |

```xml
<ui:GetValue DisplayName="Get Text from the initial result" sap2010:WorkflowViewState.IdRef="GetValue_3">
  <ui:GetValue.Target>
    <ui:Target TimeoutMS="5000" WaitForReady="INTERACTIVE" Element="[resolvedNode]"/>
  </ui:GetValue.Target>
  <ui:GetValue.Value>
    <OutArgument x:TypeArguments="x:String">[beforeText]</OutArgument>
  </ui:GetValue.Value>
</ui:GetValue>
```

Trên tab đã mở, giữ `in_Exercise=False`. Khi có nhiều ứng viên, thu hẹp phạm vi hoặc xác minh lại lựa chọn. Khi `GetText` hoặc `GetAttribute` đọc được giá trị nhưng thiếu kỳ vọng đối chiếu, kết quả là `OBSERVED_ONLY`. Riêng lab, nhánh `isLab AndAlso clickRequested AndAlso probePass=3` mới cho phép `ui:TypeInto`, đọc lại thuộc tính `value`, kiểm tra rồi `ui:Click` một lần. Nếu chưa rõ lần bấm đã thành công hay chưa, dừng để kiểm tra trạng thái job.

## 6. Ghi log, xuất tệp và kiểm tra bản sửa

`RunSuite.xaml` dùng WF `WriteLine.Text` để báo tiến độ và kết luận. Gói System 23.10.6 còn có lớp `UiPath.Core.Activities.LogMessage` với `Message` và `Level`. Lớp này nằm ngoài danh sách activity được phép trong bộ probe. Không đưa nội dung trang, thông tin đăng nhập hoặc JSON thô vào log.

Dòng 91–108 kiểm tra mã lượt chạy và từ chối đường dẫn đã tồn tại. Dòng 621–628 chuyển kết quả thành JSON rồi ghi vào thư mục tạm của Robot.

```xml
<ui:WriteTextFile FileName="[suitePath]" Text="[summaryJson]" Encoding="utf-8" DisplayName="Write a new local suite summary" sap2010:WorkflowViewState.IdRef="WriteTextFile_1"/>
```

- **Bộ probe đi kèm** chỉ hỗ trợ các thay đổi đã định nghĩa. Xem `xaml_plan` trước khi sửa. Giữ nguyên bản chuẩn, các kiểm tra và kỳ vọng. `project_check` chế độ `Build` phân tích và đóng gói cục bộ. Để kết luận chạy thật cần kết quả Robot riêng.
- **Với project đã đăng ký**, dùng `workflow_inspect` với bí danh và tên tệp được phép. Với `studio_prepare`, chạy `Plan` trước, xem danh sách gói rồi dùng đúng `planHash` cho `Analyze` hoặc `Build`. Các bước CLI này không sinh activity hoặc metadata XAML.
- **Với kiểu mới chưa có mẫu**, kiểm tra phiên bản trong **Manage Packages** của Studio trên bản sao project riêng. Thêm activity bằng Designer, chọn kiểu, kiểm tra **Imports**, lưu và so sánh XAML trước/sau. Chạy **Validate Project** rồi thử với dữ liệu kiểm soát cả trường hợp đúng và sai.

## 7. Tạo và kiểm thử activity trong project khác

Xem [quy trình nghiệp vụ](BUSINESS.md) và [cú pháp tạo XAML](mcp/RECIPES.md). Mở tệp đích bằng workflow_open, giữ đúng ngữ cảnh và dùng activity_schema cùng workflow_write.compose trên bản sao. Với activity phụ thuộc scope của ứng dụng, tách cả scope và bước đọc kết quả thành workflow kiểm thử có đối số. Dùng workflow_verify để lập ca, build bằng Studio và workflow_run để đối chiếu kết quả Robot. Khi làm [REFramework](REFramework-UiPath-2023.10.md), kiểm thử từng workflow con rồi kiểm tra riêng chuyển trạng thái và số lần xử lý cùng một giao dịch.
