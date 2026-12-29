# RefDemo · Thử luồng xử lý giao dịch trong bộ nhớ

Đây là ví dụ thu gọn minh họa REFramework cho Studio 2023.10, Windows và Visual Basic. Chỉ dùng `UiPath.System.Activities` phiên bản `[23.10.6]`. Dữ liệu, phiên ứng dụng và trạng thái giao dịch đều nằm trong bộ nhớ. Ví dụ chỉ ghi log cục bộ, không kết nối Queue, Orchestrator, trình duyệt hoặc hệ thống nghiệp vụ. Khi xây dựng bot thật, dùng mẫu **Robotic Enterprise Framework** trong Studio.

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

1. **Init** mở phiên mô phỏng. Danh sách và giới hạn thử lại được chuẩn bị trước State Machine để không bị đặt lại khi quay về Init.
2. **Get Transaction Data** đọc giao dịch tại `itemIndex`. Chưa tăng chỉ số ở bước này. Hết dữ liệu hoặc lỗi đọc nguồn thì sang End Process.
3. **Process Transaction** gọi workflow con. Thành công hoặc lỗi nghiệp vụ làm tăng chỉ số đúng một lần. Lỗi kỹ thuật đóng phiên và quay về Init. Chỉ thử lại cùng mục khi chưa hết ngân sách. Giới hạn là một lần thử lại trên mỗi mục.
4. **End Process** đóng phiên mô phỏng và ghi tổng kết. Nếu Init hoặc đọc nguồn gặp lỗi nghiêm trọng, Main ném lại lỗi sau khi dọn dẹp.

`cleanup=True` xác nhận cờ phiên mô phỏng đã đóng. Giá trị này không chứng minh một ứng dụng bên ngoài đã tắt. Trước khi đưa logic vào sản xuất, cần lưu kết quả bền vững, kiểm tra khả năng lặp an toàn và quyết định một nơi chịu trách nhiệm thử lại.

Tham khảo [UiPath Studio 2023.10](https://docs.uipath.com/studio/standalone/2023.10/user-guide/robotic-enterprise-framework) và [cấu trúc State Machine mẫu](https://github.com/UiPath/ReFrameWork/blob/master/Main.xaml).
