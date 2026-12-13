# Dữ liệu Lớp học số WEBTTS

Ứng dụng công khai có lối vào riêng ở `/lop-hoc-so/`. Lưu trữ chính thức dùng **chính xác** dự án riêng `webtts-lop-hoc-so`, Realtime Database mặc định tại Singapore và xác thực email/mật khẩu. Không chạy các bước Firebase trên `meetingsystem-b9e71` hoặc trên nguồn WEBMRBINH. Không bật công khai đọc/ghi. Không để thông tin nhận dạng, mật khẩu, bản sao dữ liệu hoặc khóa dịch vụ trong kho mã.

- Quản trị viên trên web được chỉ định bằng UID ở `platformAdmins/{uid}: true`; khách, học sinh và giáo viên không thể tự cấp quyền.
- Quyền lớp nằm ở `roleByUser/{uid}/{classId}`. Công bố bài và thảo luận chỉ trong lớp đang mở. Học sinh chỉ đọc bài nộp và phản hồi của mình; mỗi bài tập một lần nộp, giờ do Firebase ghi.
- Quyền tệp vẫn do Drive quản lý. Hệ thống lưu đường dẫn, không kéo quyền tệp về website. Điểm ở đây là phản hồi của giáo viên, không phải công bố điểm thi toàn trường hay chấm tự động.
- Khi cần dừng: đóng lớp trong khu quản trị, hoặc phục hồi bộ Rules đã sao lưu. Không xóa dữ liệu để hoàn tác bản giao diện. Sao lưu hạn chế quyền và thử phục hồi bằng dự án mô phỏng trước khi đưa vào lớp thật.
- Để kiểm tra mà không gọi dịch vụ thật: cài các gói từ `package.json`, chạy `npm test` trong thư mục này (Java 21, Node 20 trở lên). Chế độ frontend mô phỏng chỉ có tại localhost khi URL kết thúc bằng `#kiem-thu`.
- Để thay đổi Rules, sinh lại `python generate-rules.py`, kiểm thử rồi chỉ dán tệp `database.rules.json` vào tab Rules của đúng cơ sở dữ liệu. Không dán đè Rules của dự án Sinh hoạt chuyên môn.
