# Bài giảng nhiều phần và kiểm tra nhanh

1. Đăng nhập Lớp học số của trường bằng tài khoản LMS đã được phân công **Giáo viên** cho lớp cần dạy.
2. Chọn lớp → **Bài giảng nhiều phần và kiểm tra nhanh** → nhập tên bài → **Thêm phần**. Mỗi phần có tiêu đề, nội dung và liên kết Google Drive/Docs tùy chọn. Thứ tự các phần là thứ tự nhập. Bấm **Đăng bài nhiều phần**.
3. Ở **Kiểm tra nhanh từ tệp JSON**, chọn tệp hoặc dán JSON, không dùng cả hai. Có thể để đề riêng hoặc gắn vào một phần đã đăng. Chọn hạn nộp nếu cần, **Kiểm tra và xem trước**, kiểm tra tên lớp, câu hỏi, hình, rồi **Đăng kiểm tra nhanh**.
4. Học sinh mở đề từ danh sách hoặc từ đúng phần bài giảng. Chọn/nhập đủ câu, nộp một lần và kiểm tra mã biên nhận. Giáo viên mở đề, mở bài nộp của từng em, rồi lưu điểm và nhận xét riêng.

## Tệp JSON

- Nhận mảng câu hỏi hoặc đối tượng có `questions`: dạng WEBMRBINH (`kind`, `text`, `opt`) và dạng QuizSlide (`type`, `content`, `options`, `statements`). Xem `examples/kiem-tra-nhanh-mau.json`.
- Trắc nghiệm một lựa chọn, đúng/sai đơn hoặc nhiều mệnh đề, trả lời ngắn và tự luận. Câu theo đúng thứ tự trong tệp. Giữ LaTeX trong dấu `$` hoặc `$$`; khi thư viện hiển thị công thức không tải được, câu hỏi vẫn hiển thị dạng văn bản.
- Không nhập HTML tùy ý, tệp ảnh nhúng hay đường dẫn ảnh tương đối. Hình có thể gắn bằng một liên kết Google Drive/Docs tại `image`; cấp quyền cho đúng lớp và mở thử trước khi đăng.
- Tối đa 12 phần/bài hoặc 40 câu/đề. Cả nội dung mỗi bài hay đề sau khi chuẩn hóa phải nằm trong giới hạn 8.000 ký tự của hệ thống hiện tại; nếu vượt, tách thành hai bài hoặc đề.
- Không công bố đáp án, lời giải, thông tin nguồn và dữ liệu chấm từ tệp. Giáo viên giữ tệp nguồn để chấm; tính năng này **không tự chấm**. Không dùng làm kỳ thi chính thức trước khi kiểm thử với lớp đã được cấp quyền.
- Bài đã đăng không sửa hoặc xóa trực tiếp trong phiên bản này, giống bài giảng/bài tập hiện hành. Dùng xem trước cho đề và kiểm tra lớp trước khi đăng.

## Vận hành

Chỉ thay đổi ứng dụng tại `lop-hoc-so/`. Không thay đổi Firebase rules, tài khoản, quyền Drive hoặc dữ liệu cũ. Không kết nối Apps Script của trang cá nhân. Thử nghiệm trước trên Firebase Emulator và lớp giả; không nhập dữ liệu học sinh thật vào môi trường thử.
