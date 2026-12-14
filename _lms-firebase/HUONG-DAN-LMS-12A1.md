# Kiểm tra Lớp học số trên 12A1

1. Quản trị vào **Lớp học số → Quản trị lớp và thành viên**. Kiểm tra lớp 12A1 (không tạo trùng mã). Chọn lớp đang mở, cấp đúng một tài khoản giáo viên và một tài khoản thử có quyền học sinh. Tài khoản phải có sẵn trong Authentication của dự án LMS; web chỉ cấp quyền lớp, không tạo mật khẩu. Không dùng bài thi thật để thử.
2. Giáo viên mở lớp 12A1 → **Bài giảng nhiều phần và kiểm tra nhanh**. Đăng bài mẫu có hai phần, thử sắp xếp lại. Mở một phần, đăng ý kiến chứa công thức `$x^2$` và liên kết ảnh/tài liệu Drive đã chia sẻ cho lớp; thử trả lời và ghim.
3. Ở **Kiểm tra JSON/PDF**, thử tệp JSON mẫu. Chọn dạng nhanh hoặc định kỳ; định kỳ yêu cầu 12 câu bốn lựa chọn, 4 câu đúng/sai bốn ý và 6 trả lời ngắn. Xem trước rồi giao, có thể gắn đề nhanh vào một phần. Với PDF, mở đủ trang, xác minh quyền Drive, đánh dấu đã kiểm tra rồi giao.
4. Đăng nhập vai trò học sinh thử: mở bài, nộp một lần, lưu biên nhận. Giáo viên vào **Chấm và xuất điểm**: mở bài, nhập điểm/nhận xét, tải CSV bằng Excel; học sinh chỉ thấy kết quả của mình. Dùng hai bài đã chấm để xem **Đối chiếu tiến bộ**. Chỉ đối chiếu hai đề có nội dung/mức độ tương đương.
5. Quản trị có thể dán danh sách UID và Họ tên (hai cột, cách bằng Tab) để thêm người đã có tài khoản, hoặc đồng bộ danh sách lớp cho báo cáo. Không có danh sách đồng bộ thì không tính tỷ lệ hoàn thành. Không nhập dữ liệu học sinh thật vào lớp thử hay GitHub.

## Điều kiện bật đầy đủ

- Chỉ cho đúng dự án **webtts-lop-hoc-so**. Sao lưu Rules đang chạy, đối chiếu với bản trước, kiểm tra không có quyền mở cấp gốc. Nếu khớp, Publish bản Rules trong `database.rules.json`; không thay Rules của MeetingSystem hoặc Firebase tài khoản của trường khác. Giáo viên chỉ sửa bài giảng nhiều phần do mình đăng; bài tập/đề đã giao không bị ghi đè. Không có khóa hay đáp án/lời giải được gửi vào kho này.
- Sau khi xác nhận Rules đã áp dụng, quản trị Firebase đặt nút dữ liệu gốc `lmsV3` kiểu **Boolean true** (không phải chuỗi). Trình duyệt tải lại sẽ hiện sửa bài, thảo luận riêng theo phần và danh sách/báo cáo đủ mẫu số. Các phần khác chạy với Rules hiện hành. Nếu cần tạm dừng, đưa `lmsV3` về false; không xóa dữ liệu.
- Để hạn chế mở nhầm tài liệu: tệp đính kèm vẫn giữ quyền Google Drive, người đăng tự cấp quyền lớp. Đề PDF không kèm đáp án. Không tự chấm; chấm và phản hồi do giáo viên nhập.
