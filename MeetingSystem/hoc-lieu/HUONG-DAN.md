# Kho học liệu trong Sinh hoạt chuyên môn

- Giáo viên đăng nhập như hiện tại. Bấm **Kho học liệu** trên thanh truy cập nhanh hoặc menu; **Tra cứu văn bản** mở danh mục Trường/Sở hiện có ở thẻ mới.
- Giáo viên chuẩn bị đề xuất bằng liên kết tới tệp Drive hoặc video YouTube. **Sao chép dòng đề xuất** không gửi và không công bố; gửi cho đầu mối tổ hoặc dán vào tab **Tiep_nhan** khi được cấp quyền.
- Đầu mối kiểm tra tài liệu, quyền mở và đối tượng được phép chia sẻ. Chỉ chép dòng được phép công bố ra một tab/bảng **Cong_bo** riêng; đặt mã (ví dụ HL-001) và trạng thái `Công bố`. Mã và tệp không được lặp. Ngày ở dạng văn bản `yyyy-mm-dd`. Khối: 6 đến 12 hoặc Dùng chung. Loại: Giáo án, Bài giảng, Phiếu học tập, Đề ôn tập, Chuyên đề, Video, Khác.
- Không dùng tài liệu hạn chế, dữ liệu học sinh, đề chưa kiểm tra hoặc đáp án chưa công bố ở nguồn web. Quyền Drive không đổi. Metadata trong CSV của web có thể được đọc ngoài trang đăng nhập; trạng thái không thay thế quyền riêng tư. Không xuất bản tab tiếp nhận hay cả bảng.
- Khai báo URL CSV đã xuất riêng của `Cong_bo` tại `publishedCsv` trong `../js/resource-library.config.js`. Khi chưa có URL, web dùng tệp CSV cùng thư mục (mặc định chỉ có hàng tiêu đề). Chỉ gắn `intakeForm` khi trường đã có Google Forms dành cho giáo viên; không cần Apps Script hay tài khoản mới.
