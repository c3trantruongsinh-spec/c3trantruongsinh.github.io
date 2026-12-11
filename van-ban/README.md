# Tra cứu văn bản Trường và Sở

Trang chủ có lối vào dưới đầu trang (Dành cho giáo viên) và trong mục Văn bản – Thông báo. Trang tra cứu là `/van-ban/`. Nút Sinh hoạt chuyên môn tiếp tục mở MeetingSystem; ứng dụng đó không bị sửa. Tra cứu không dùng Firebase.

## Kết nối nguồn đã duyệt

1. Google Sheets → Tệp → Chia sẻ → Xuất bản lên web. Chọn **riêng tab Danh_muc**, định dạng **CSV**. Chỉ đưa lên danh mục các dòng đã duyệt công bố. Không xuất bản bảng lưu trữ/kiểm kê.
2. Dán liên kết CSV xuất bản vào `publishedCsv` của [documents.config.js](documents.config.js). URL dạng `https://docs.google.com/spreadsheets/d/e/MA_XUAT_BAN/pub?gid=0&single=true&output=csv`. Không dùng đường dẫn `/edit`.
3. Giữ đủ tám cột theo đúng thứ tự: Nguồn | Số, ký hiệu | Trích yếu | Loại văn bản | Ngày ban hành | Đơn vị ban hành | Liên kết | Từ khóa. Nguồn là Trường hoặc Sở; ngày dạng YYYY-MM-DD. Không chuyển các ô sang công thức.
4. Sau khi GitHub Pages cập nhật, thử mở `/van-ban/`, tìm số/ký hiệu hoặc trích yếu, rồi mở tệp gốc bằng tài khoản giáo viên. Mở được danh mục không đồng nghĩa có quyền mở tệp Drive.

Khi chưa có liên kết, trang báo chưa kết nối; không hiển thị bản thử hay tự đọc kho nội bộ.
