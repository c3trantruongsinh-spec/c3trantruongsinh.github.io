# Lớp học số trong Sinh hoạt chuyên môn

Sau khi đăng nhập WEBTTS, chọn **Lớp học số → Mở lớp mẫu**. Trên điện thoại có nút **Lớp học** ở thanh dưới. Chọn lần lượt vai trò giáo viên mẫu, học sinh mẫu và Ban Giám hiệu mẫu để quan sát từng luồng. Hình tròn trên thanh đầu trang mở thông tin tài khoản và cách đổi mật khẩu phù hợp với phương thức đăng nhập.

## Phạm vi
- Giao diện và luồng lớp mẫu được chuyển từ bản ZIP WEBMRBINH ngày 13/12/2026: bài giảng nhiều phần, thảo luận, bài kiểm tra và biên nhận, chấm tự luận, xuất điểm, đối chiếu và giao hỗ trợ.
- Lớp mẫu dùng dữ liệu giả, chỉ lưu trong bộ nhớ của tab. Không nhập danh sách học sinh, bài thi hoặc liên kết nội bộ của trường. Không đóng/tải lại tab nếu muốn chuyển vai trò và xem lại thao tác vừa thử.
- Không kết nối Apps Script, Sheets hoặc Firebase của LMS nguồn; không sao chép tài khoản, PIN sử dụng thật, thông tin học sinh, điểm, Drive riêng hoặc cấu hình kết nối từ dự án cá nhân. Tệp lớp mẫu được nạp trong khung tách biệt, không đọc được phiên đăng nhập WEBTTS.
- Trước khi sử dụng thật: cần môi trường kiểm thử riêng, xác thực phía máy chủ, phân quyền lớp và thao tác theo danh tính đã xác thực, lưu điểm riêng và kiểm tra chéo giáo viên/học sinh trước khi đưa vào sử dụng. Không dùng bản mẫu cho kiểm tra tính điểm.

## Kiểm tra
Chạy tại thư mục gốc của kho:
```sh
node --test MeetingSystem/tests/digital-classroom.test.mjs
```
