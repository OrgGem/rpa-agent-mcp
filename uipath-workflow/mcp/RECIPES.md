# Phương án cuối cho workflow VB

Đọc [AUTHORING.md](../AUTHORING.md) trước khi dùng. Ưu tiên activity_schema và compose. Dùng recipe chỉ khi đã kiểm tra và không có CLI hay mẫu phù hợp.

Dùng `workflow_write` để sinh một workflow con trong bản sao project đã đăng ký. Xem [MCP.md](../MCP.md) để cấu hình và [ACTIVITIES.md](../ACTIVITIES.md) để đối chiếu metadata. Mỗi recipe là **mã nguồn**. Công cụ mã hóa ký tự XML nhưng biểu thức VB vẫn có thể thực thi khi workflow chạy. Không biến nội dung email, dữ liệu trang web hoặc đầu vào chưa tin cậy thành biểu thức. Truyền dữ liệu qua đối số.

## Ví dụ chuẩn hóa mã đơn

1. Gọi `workflow_open` với `{"project":"orders-qa"}`. Thay `<hash gốc>` bằng `baseHash` nhận được.
2. Gọi `workflow_write` với đối số sau. Tệp đích trong ví dụ chưa tồn tại. Tên lớp nên duy nhất trong project.

```json
{
  "project": "orders-qa",
  "baseHash": "<hash gốc>",
  "fallback": "no_matching_tool",
  "file": "Logic/TrimOrder.xaml",
  "recipe": {
    "name": "TrimOrder",
    "arguments": [
      {"name": "in_Text", "direction": "In", "type": "String"},
      {"name": "out_Text", "direction": "Out", "type": "String"}
    ],
    "steps": [
      {
        "id": "trim",
        "kind": "Assign",
        "to": "out_Text",
        "value": "If(in_Text, String.Empty).Trim()"
      }
    ]
  }
}
```

3. Kiểm tra `inspection` và `changes.diff` sau khi nhận `REVISION_CREATED`. Lấy `revision` và **baseHash mới** từ kết quả. Nếu workflow khác cần gọi tệp vừa tạo, thêm Invoke Workflow File trong bản sao rồi đồng bộ đối số. Chỉ tạo tệp không thay đổi luồng gọi trong Main.xaml.
4. Gọi `workflow_verify` cho workflow con bằng trường hợp kiểm thử độc lập.

```json
{
  "project": "orders-qa",
  "revision": "<revision vừa tạo>",
  "baseHash": "<hash vừa tạo>",
  "file": "Logic/TrimOrder.xaml",
  "mode": "Plan",
  "inputs": {"in_Text": "  DH-104  "},
  "expected": {"out_Text": "DH-104"}
}
```

5. Giữ nguyên project, revision, file, inputs và expected. Chuyển mode sang `Build`, thêm `planHash` từ bước Plan. Chỉ gọi `workflow_run` với `project`, `buildJob` và `packageHash` sau khi kiểm tra gói và quyền chạy trong môi trường thử nghiệm. Nếu sai kết quả, tìm lỗi tại activity, sửa trên revision mới và kiểm thử lại với cùng kỳ vọng. Khi trạng thái Robot chưa rõ, kiểm tra job cũ trước khi chạy tiếp.

## Cú pháp recipe

`name` và `steps` bắt buộc. Các trường khác gồm `arguments`, `variables`, `imports`, `references`. Tên lớp, biến, đối số và ID bắt đầu bằng chữ ASCII, dài tối đa 64 ký tự, có thể chứa chữ số hoặc dấu gạch dưới. Tránh từ khóa VB. Mỗi bước có `id` duy nhất, `kind` và `label` tùy chọn.

- Hướng đối số gồm `In`, `Out` và `InOut`. Kiểu được hỗ trợ khi **sinh XAML** gồm String, Boolean, Int32, Int64, Double, Decimal, DateTime, Object và DataTable. Khả năng truyền giá trị qua công cụ verify có thể hẹp hơn. Với kiểu phức tạp, viết workflow kiểm thử chuyển đầu ra thành giá trị đơn giản như số dòng hoặc mã trạng thái.
- Ví dụ khai báo biến là `{"name":"countRows","type":"Int32","initial":"0"}`. Biến nằm trong Sequence gốc, được khởi tạo theo thứ tự khai báo. Chỉ biến, Out hoặc InOut được dùng làm nơi nhận kết quả.
- Dùng **biểu thức VB trên một dòng**, không thêm ngoặc vuông bên ngoài. Chuỗi cố định trong JSON viết như `"value": "\"Đã nhận\""`. Điều kiện, đường dẫn tệp văn bản và nội dung log đều là biểu thức VB. Riêng `file` của InvokeWorkflowFile là đường dẫn tĩnh tương đối với project, dùng dấu `/`.
- Tối đa 128 bước trong mỗi danh sách, 256 bước trên toàn workflow, độ dài mỗi biểu thức tối đa 2.048 ký tự. Các nhóm lồng nhau quá sâu bị từ chối.

| kind | Thuộc tính bổ sung |
|---|---|
| Assign | `to` và `value`. Kiểu lấy từ đích. |
| Sequence | `steps` chứa các bước con. |
| If | `condition`, `then`, thêm `else` nếu cần. Mỗi nhánh là một danh sách bước. |
| While | `condition`, `maxIterations` từ 1 đến 100000, `steps`. Nếu còn đúng sau giới hạn, workflow ném ngoại lệ trước lần lặp kế tiếp. |
| ForEach | `item`, `type`, `values`, `steps`. Ví dụ `values` là `New Integer() {1, 2, 3}`, kiểu Int32. |
| WriteLine | `text`. |
| LogMessage | `message` và `level` là Trace, Info, Warn, Error hoặc Fatal. Mặc định Info. |
| ReadTextFile | `path` và `to` kiểu String, mã hóa UTF-8. |
| WriteTextFile | `path` và `text`. Chỉ dùng tệp thử được phép ghi đè. |
| InvokeWorkflowFile | `file`, thêm `arguments` nếu có. Mỗi binding có name, type, direction và value. Với Out hoặc InOut, value phải là tên đích ghi được, đúng kiểu. |
| Throw | `message`, tùy chọn `exception` là InvalidOperationException, ArgumentException hoặc BusinessRuleException. |
| TryCatch | `try` là danh sách bước. `catch` có `name` và `steps`. `businessCatch` tùy chọn cùng cấu trúc, bắt lỗi nghiệp vụ trước lỗi hệ thống. `finally` là danh sách bước tùy chọn. |
| Rethrow | Chỉ trong Catch, giữ lại ngoại lệ để tầng gọi xử lý. |

## Ví dụ nối vào REFramework

Trong Process.xaml, có thể dùng bước sau để truyền dữ liệu vào workflow con. Tên `orderCode` và `cleanCode` phải được khai báo đúng kiểu String ở workflow gọi.

```json
{
  "id": "normalizeCode",
  "kind": "InvokeWorkflowFile",
  "file": "Logic/TrimOrder.xaml",
  "arguments": [
    {"name": "in_Text", "type": "String", "direction": "In", "value": "orderCode"},
    {"name": "out_Text", "type": "String", "direction": "Out", "value": "cleanCode"}
  ]
}
```

Nếu mã là dữ liệu bắt buộc mà `cleanCode` trống, chuyển lỗi nghiệp vụ về tầng Process Transaction. Dùng điều kiện và loại ngoại lệ theo quy tắc thực tế.

```json
{
  "id": "validateCode",
  "kind": "If",
  "condition": "String.IsNullOrWhiteSpace(cleanCode)",
  "then": [
    {"id": "emptyCode", "kind": "Throw", "exception": "BusinessRuleException", "message": "\"Thiếu mã đơn\""}
  ]
}
```

Để framework quản lý trạng thái giao dịch và retry tập trung. Nếu bắt lỗi trong workflow con chỉ để ghi log hoặc dọn dẹp, dùng Rethrow. Không tự retry bước đã tạo hiệu ứng nghiệp vụ khi chưa biết kết quả.

## Phạm vi tương thích

Các activity có tiền tố `ui:` và BusinessRuleException cần package UiPath.System.Activities tương thích. Công cụ thêm namespace và tham chiếu assembly cho các loại đã biết. `imports` và `references` chỉ mở rộng ngữ cảnh biểu thức. Dùng Studio CLI hoặc Manage Packages để quản lý dependency. Với Excel, UI Automation, kiểu tùy chỉnh, State Machine hoặc metadata riêng của Designer, lấy XAML do Studio đúng phiên bản lưu. Ghép qua `xaml` hoặc `edits` trên bản sao. Khi sửa tệp có sẵn, ưu tiên sửa đúng đoạn duy nhất để giữ nguyên metadata. Chỉ dùng `replace: true` nếu chủ đích là thay toàn bộ tệp. Xác minh lại bằng Studio và Robot trước khi triển khai.
