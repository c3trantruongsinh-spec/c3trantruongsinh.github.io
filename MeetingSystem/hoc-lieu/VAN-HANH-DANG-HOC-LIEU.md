# WEBTTS – Đăng, xác nhận và thống kê học liệu

## Giáo viên
1. Đăng nhập **Sinh hoạt chuyên môn** bằng tài khoản nhà trường đã cấp; chọn **Kho học liệu**.
2. Mở **Đăng học liệu**. Kiểm tra tên người đăng và tổ do trường gán; không tự nhập tên người khác.
3. Điền tiêu đề, môn, khối, loại và liên kết Drive hoặc YouTube. Chỉ đăng tệp được phép dùng chung; không đăng hồ sơ, điểm hay thông tin học sinh.
4. Bấm **Đăng học liệu**. Thẻ xuất hiện ngay với nhãn **Chưa xác nhận của tổ**. Đây không phải danh sách chờ. Quyền mở tệp do Drive quyết định, website không đổi quyền.
5. Dùng bộ lọc năm học, trạng thái, tổ, môn hoặc khối. Nếu chưa thấy nút đăng, báo quản trị kiểm tra tài khoản và tổ; danh mục cũ vẫn có thể xem.

## Tổ trưởng
1. Mở học liệu để kiểm tra. Tìm học liệu của tổ bằng bộ lọc.
2. Chọn **Xác nhận học liệu**. Thẻ đổi sang **Đã có xác nhận của tổ trưởng**.
3. Nếu cần sửa nhầm, bấm **Bỏ xác nhận**. Chỉ tổ trưởng của tổ đăng được đổi trạng thái, kể cả với tài khoản quản trị (nếu quản trị không kiêm tổ trưởng).
4. Mở **Thống kê kho học liệu theo năm học**, chọn năm học. Hai bảng thống kê theo tổ và từng giáo viên có đóng góp, gồm tổng, đã xác nhận, chưa xác nhận. Năm học căn cứ ngày đăng theo giờ Việt Nam, từ 01/09 đến 31/08; dữ liệu cũ vẫn xem được. Học liệu từ CSV cũ không được tự gán người đăng và không cộng vào báo cáo. Tổ tính theo tổ lúc đăng; một giáo viên đổi tổ vẫn chỉ có một dòng tổng trong bảng giáo viên.

## Kích hoạt một lần (quản trị Firebase)
Không đưa danh sách người thật, UID, kèm email hay bản sao dữ liệu của trường vào GitHub.
1. Xác nhận dự án Realtime Database đang dùng cho **MeetingSystem**, sao lưu rules hiện hành và lưu riêng. Không thay toàn bộ rules bằng tệp mẫu trong kho.
2. Đối chiếu danh sách giáo viên, tổ trưởng chính thức và UID tài khoản hiện có bằng Firebase Authentication. Không lấy một cách tự động giá trị quyền tự khai từ hồ sơ đăng nhập. Tạo bản ghi dưới `/resourceLibraryStaff/<UID>`: `active: true`, `name` là tên hiển thị, `teamId` là mã tổ ổn định, `team` là tên tổ, `role` là `truong_to` cho đúng tổ trưởng hoặc `giao_vien` cho người đăng khác. Cấp quyền đăng cho tất cả giáo viên đã đối chiếu, không tạo thêm tài khoản. Không lưu email ở nhánh này. Với quản trị cũng cần ghi danh tính/tổ nếu tham gia đăng; quyền quản trị không mặc nhiên xác nhận thay tổ trưởng.
3. Ghép đúng hai nhánh từ `firebase/resource-library.rules.json` vào rules đang chạy; có thể tạo tệp ứng viên bằng `node MeetingSystem/firebase/merge-resource-library-rules.mjs rules-hien-hanh.json > rules-ghep.json`. Nếu công cụ dừng do quyền cấp gốc hoặc nhánh trùng, không xuất bản trước khi rà soát. Ghép không được đổi các nhánh họp, thông báo, đặt phòng hay tài liệu cũ.
4. Trước khi gộp web, thử tại môi trường kiểm thử: giáo viên đăng, giáo viên cùng tổ xem được ngay, chỉ tổ trưởng đúng tổ xác nhận, tài khoản ngoài danh sách không đọc/đăng được. Sau khi người có thẩm quyền kích hoạt rules và danh sách thật, kiểm tra bằng tài khoản thử nội bộ trước khi phổ biến cho giáo viên. Không thử bằng tài liệu có dữ liệu cá nhân.
5. Các trường hợp chuyển tổ, đổi tổ trưởng hoặc nghỉ công tác được quản trị cập nhật ở nhánh này. Đặt `active: false` để thu hồi; không xóa học liệu đã đăng. Nếu cần tạm dừng chức năng, khôi phục bản rules đã sao lưu; các bản ghi giữ nguyên, danh mục CSV là phương án đọc dự phòng.
