# Đồng bộ TKB, Tin tức và Thông báo

**Hai luồng độc lập.** Quản trị trên web vẫn ghi/sửa/xóa trong Firebase như cũ. Google Sheets chỉ bổ sung mục để đọc trên web, không ghi vào Firebase và không sửa hay xóa bài của Quản trị. Phần “Nguồn Google Sheets bổ sung” trong Quản trị dùng để kiểm tra trạng thái và xem mẫu các dòng trong nguồn, không dùng để sửa bài Sheets.

## Bật nguồn lần đầu

Sửa hai dòng tương ứng trong `school-sync.config.js` tại gốc repo. Để trống là tắt từng nguồn độc lập:

- `timetableIndexCsv`: URL CSV đã xuất riêng tab **Cac_dot_TKB**.
- `newsCsv`: URL CSV đã xuất riêng tab **Tin_tuc_Thong_bao**.

Google Sheets: Tệp → Chia sẻ → Xuất bản lên web → chọn **một tab cụ thể** → **CSV**, giữ tự xuất bản lại khi thay đổi. URL cần có `gid`, `single=true`, `output=csv`. Không xuất toàn bộ tài liệu. **Mọi ô trong tab được xuất đều công khai**, kể cả hàng ẩn và dòng có trạng thái Nháp. Soạn nội dung chưa duyệt ở tab/tệp riêng **không xuất bản**, rồi chỉ dán giá trị đã duyệt. Không xuất danh sách học sinh, điểm, thông tin cá nhân hoặc tài liệu nội bộ.

## Thời khóa biểu

1. Trong tệp mẫu, sao chép `Dot_Mau`, đặt tên riêng cho mỗi đợt, dán chỉ giá trị từ hàng 2: **Buổi | Thứ | Tiết | Lớp | Môn học | Giáo viên | Phòng học**. Dùng Sáng/Chiều, Thứ 2…Thứ 7 hoặc Chủ nhật, số tiết; giáo viên/phòng có thể bỏ trống nếu không công bố.
2. Xuất riêng tab đợt theo định dạng CSV. Trong **Cac_dot_TKB**, giữ dòng tiêu đề: **Mã đợt | Tên đợt | Tên sheet | Ngày hiệu lực | Trạng thái | URL CSV | Ghi chú**. Điền mã riêng, tên sheet và ngày dạng `2026-12-14`. Dán URL CSV của chính tab đó. Trạng thái **Công bố** hoặc **Lưu trữ**. Lưu bản cũ bằng cách giữ nguyên tab và dòng mục lục; không dùng lại mã hoặc ghi đè nội dung đợt cũ.
3. Web ưu tiên đợt đang áp dụng mới nhất; lịch sử vẫn chọn được. Khi Sheets gặp lỗi, bản trực tiếp vẫn hiển thị. Bảng TKB cũ theo cấu trúc ngang hoặc chỉ có link vẫn dùng được như trước.

## Tin tức và Thông báo

Giữ cột **Mã bài | Loại mục | Tiêu đề | Ngày đăng | Tóm tắt | Nội dung | Ảnh bìa Drive | Tệp đính kèm Drive | Trạng thái | Ghim**. Mã không trùng giữa cả Tin tức và Thông báo, 1–80 ký tự chữ không dấu, số, gạch ngang, gạch dưới; loại **Tin tức** hoặc **Thông báo**. Dùng ngày ISO dạng `2026-12-12`, nội dung văn bản thường, trạng thái **Công bố**, ghim **Có** nếu cần. Không đăng bài có ngày tương lai trước ngày đó. Mỗi liên kết/ID tệp đính kèm một dòng; ảnh dùng một liên kết/ID. Đặt ảnh/tệp trong thư mục dự án. Ảnh chưa truy cập được dùng ảnh mặc định, tài liệu vẫn mở qua Drive và cần đúng quyền xem. Không thay đổi quyền chỉ để thử.

## Chống trùng và kiểm tra

- Với một nội dung có cả hai nguồn, nhập **Mã đối chiếu với Sheets** vào bài đăng trực tiếp, trùng mã bài/đợt ở bảng tính. Bản trực tiếp thắng trong cùng loại mục. Nếu chưa gán mã trên bản trực tiếp, chỉ loại trùng khi tiêu đề chuẩn hóa và ngày khớp. Đổi tiêu đề/ngày không mất đối chiếu nếu vẫn giữ mã.
- Xóa hoặc sửa mã trên bản trực tiếp có thể làm bản tương ứng từ Sheets xuất hiện lại. Muốn gỡ cả hai, gỡ nguồn đã công bố trong Sheets và xử lý bản trực tiếp riêng.
- Sau khi đã nối URL, cập nhật các tab không cần đẩy GitHub. Google có thể mất vài phút để cập nhật bản xuất CSV. Kiểm tra trên điện thoại và máy tính; thử khi nguồn tắt hoặc lỗi để xác nhận bài trực tiếp vẫn hiển thị.
