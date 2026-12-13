# Quản trị tài khoản giáo viên WEBTTS

Bản nhánh kiểm thử. Giao diện **Sinh hoạt chuyên môn → Quản trị tài khoản** mặc định không xuất hiện (endpoint trống). Không kích hoạt sản xuất chỉ bằng việc gộp GitHub.

## Phạm vi và phân quyền

- Cloud Run + Node.js + Firebase Admin SDK dùng **Application Default Credentials** của service identity; không tạo file khóa. Tạo service account riêng cho backend. Dùng IAM tối thiểu phù hợp (đọc và cập nhật Firebase Auth, đọc/ghi đúng dự án RTDB). Nếu dự án chưa có Cloud Run/billing, không tự bật hoặc nhận chi phí khi chưa được phê duyệt.
- Cloud Run phục vụ frontend tĩnh qua HTTPS, nhưng **mọi API dữ liệu phải có Firebase ID token của đúng project, còn hiệu lực, chưa thu hồi và UID trong danh sách quản trị phía máy chủ**. Quản trị không được sửa chính mình hoặc người quản trị khác qua module. Giao diện chỉ là điều hướng, không cấp quyền. Giới hạn tần suất, nhật ký riêng tư; không ghi mật khẩu, token, liên kết đặt lại, nội dung giấy tờ hoặc nguyên email vào nhật ký.
- Mọi thay đổi phải xác minh hồ sơ bằng mã phiếu xử lý, phiên đăng nhập quản trị không quá 10 phút. Tài khoản chưa đối chiếu/duyệt chỉ tra cứu, không sửa. Không tự gộp hai UID hay xóa tài khoản.
- Quản trị được duyệt xem danh bạ theo tên/email/UID/tổ/phân hiệu và xem nhật ký. Không xuất dữ liệu qua API công khai.

## Quy trình nghiệp vụ

| Tình huống | Thao tác |
|---|---|
| Quên mật khẩu và còn hộp thư | Chọn đúng UID, xác minh người nhận còn truy cập được hộp thư, bấm gửi liên kết. Firebase gửi mail theo mẫu của dự án; module không nhìn hoặc lưu mã đặt lại. |
| Email sai hoặc mất hộp thư cũ | Xác minh danh tính và quyền kiểm soát hộp thư mới qua kênh nhà trường. Đổi email trên UID cũ. Sau khi báo thành công, tra lại theo UID rồi gửi liên kết đặt mật khẩu tới địa chỉ mới. Mật khẩu cũ bị vô hiệu. |
| Chỉ đăng nhập Google, còn Google | Khôi phục trực tiếp với Google; không dùng gửi lại mật khẩu Firebase nếu chưa có nhà cung cấp Email/Mật khẩu. |
| Google cũ không còn truy cập | Khi đổi email, xác nhận ngắt liên kết Google cũ. Backend đặt mật khẩu ngẫu nhiên không tiết lộ, giáo viên nhận link và tự đặt mật khẩu, đăng nhập bằng email mới trên cùng UID. Không nhấn Google mới để tạo UID khác; việc liên kết Google mới không thuộc bản này. |
| Email mới thuộc UID khác hoặc phương thức liên kết ngoài Google/Email-Mật khẩu | Dừng; chuyển xử lý riêng. Không chuyển/gộp hồ sơ, không xóa UID nào. |
| Khóa/mở | Dùng trạng thái Firebase Auth, thu hồi phiên, đặt chặn đọc/ghi trên RTDB. Không xóa học liệu, quyền tổ hay lịch sử. Mở khóa xong, giáo viên đăng nhập lại. |
| Báo thao tác dở dang | Không bấm lại mù. Xem nhật ký, xác minh UID/Email hiện hành, dùng Đồng bộ lại để đưa hồ sơ RTDB khớp Auth và thu hồi phiên. Không gửi lại email tự động. |

### Rà soát liên kết dữ liệu ở bản mã hiện hành
- Mã định danh học liệu và xác nhận dùng UID; hồ sơ quyền và tổ ở `users/{uid}`; cuộc họp/nhóm, nhiệm vụ, thảo luận, lưu trữ, thông báo và đặt phòng dùng UID để gắn người dùng. Tên/email hiển thị theo hồ sơ hoặc là ảnh chụp lịch sử, không sửa hồi tố.
- Trường `users/{uid}/email` là bản sao phục vụ hiển thị/truy vấn. Chỉ cập nhật trường này sau khi đổi Auth cùng UID; nếu giá trị cũ mâu thuẫn thì dừng. Không sửa `role`, `teamId`, học liệu hoặc booking. Trang quản trị cổng công khai hoặc hệ thống khác dùng Firebase/danh mục riêng không thuộc phạm vi.
- Trước sản xuất rà thêm script hoặc tích hợp ngoài GitHub nếu có. Lưu trữ Google Drive theo Gmail là quyền ở hệ thống khác: đổi email Firebase không chuyển quyền Drive. Người quản lý tệp cần cấp quyền mới đúng quy trình nếu cần, không chia sẻ công khai để thay thế.
- Nhật ký ghi thời gian, người xử lý, UID mục tiêu, mã phiếu, loại, kết quả/giai đoạn; nhật ký đang dở không được hiểu là đã hoàn tất.

## Kiểm thử và phát hành (không chạy trên dự án thật để chạy thử)

1. Chạy `npm ci && npm test` tại thư mục backend. Bộ kiểm thử emulator riêng cần các gói `firebase-tools`, `firebase`, `@firebase/rules-unit-testing`, Java và cổng 9000/9099. Chạy `firebase emulators:exec --project demo-webtts-account-admin --only auth,database --config test/firebase.demo.json "node test/integration-check.mjs"`. Không thay `demo-` bằng project trường trong lệnh kiểm thử.
2. Sao lưu **Rules hiện hành** của dự án thử, chứa đầy đủ nhánh MeetingSystem. Chạy `node guard-rules.mjs rules-hien-hanh.json > rules-ung-vien.json`. Script chỉ bọc các quy tắc cấp quyền hiện hành để từ chối tài khoản bị khóa / phiên cũ; giữ indexes, validation và đối tượng dữ liệu. Không dùng đè rules mẫu cũ. Rà soát trên bản thử: đăng nhập GV bình thường, họp, nhiệm vụ, đặt phòng, kho học liệu, thông báo; kiểm tra khóa/mở, email khác, gửi mail tới tài khoản thử, không chạm tài khoản thật.
3. Danh bạ nội bộ đặt ở `/secureAccountAdmin/directory/{uid}`, gồm `name`, `team`, `site`, `verified`. Dùng `node build-directory.mjs danh-sach-da-duyet.tsv > danh-ba-uid.json` với tiêu đề chính xác: **UID[TAB]Tên[TAB]Tổ[TAB]Phân hiệu[TAB]Đã xác minh**. Cột cuối là Có/Không. Chỉ đánh Có sau khi đối chiếu và duyệt. Nạp đúng nhánh `/secureAccountAdmin/directory`, không nạp vào gốc và không gửi bảng thật qua GitHub.
4. Deploy Cloud Run từ **riêng thư mục backend**, Node 22, service identity chuyên trách không có key, có giới hạn ngân sách/instances. Cấu hình phía máy chủ: `WEBTTS_PROJECT_ID`, `WEBTTS_DATABASE_URL`, `WEBTTS_FIREBASE_WEB_API_KEY` (Web API key của cùng dự án), `WEBTTS_ACCOUNT_ADMIN_UIDS` (các UID quản trị đã duyệt, phân tách dấu phẩy), `WEBTTS_ACCOUNTS_ENABLED`, khi thử thêm `WEBTTS_ACCOUNTS_STAGE=true` và `WEBTTS_STAGE_ORIGIN` (origin HTTPS của giao diện thử riêng). Phải dùng tài khoản giả trên project Firebase thử, không nối giao diện thử vào production. HTTP Cloud Run chạy trên mạng nhưng chỉ origin được cấu hình và Firebase token quản trị hợp lệ vào được API.
5. Chỉ khi nghiệm thu production: sao lưu rules đang chạy và so sánh cấp trường; ghép rules vào đúng project rồi chạy khói với tài khoản thử; xác nhận `WEBTTS_RTDB_GUARDS_VERIFIED=true`; bật backend; điền **chỉ URL Cloud Run HTTPS** vào config frontend, qua PR riêng. Trong dự án thử có thư thật, dùng hai hộp thư thử do trường kiểm soát để xác nhận địa chỉ mới nhận mail đặt lại và địa chỉ cũ không nhận liên kết hoàn tác khi Admin SDK đổi email. Tài liệu Admin SDK nói không gửi link hoàn tác, nhưng Auth Emulator đã sinh một link hoàn tác giả; không coi emulator là bằng chứng hành vi gửi thư thật. Chỉ đặt `WEBTTS_EMAIL_CHANGE_VERIFIED=true` sau khi xác nhận điều này. Nếu hộp cũ có link hoàn tác hoặc chưa kiểm tra, giữ chức năng đổi email tắt và không xử lý ca mất hộp thư cũ bằng bản này. Xác minh trên web thật với quản trị được ủy quyền. Thiết lập thời hạn lưu nhật ký theo quy định của trường.
6. Dừng khẩn: tắt `WEBTTS_ACCOUNTS_ENABLED` trước, đặt endpoint frontend rỗng. Không tự phục hồi quyền đã khóa chỉ bằng cách gỡ rules. Không xóa hoặc di chuyển dữ liệu trong quá trình rollback.

Tài liệu gốc: [Firebase Admin hiệu chỉnh tài khoản](https://firebase.google.com/docs/auth/admin/manage-users), [Firebase Auth cập nhật phương thức liên kết](https://firebase.google.com/docs/reference/admin/node/firebase-admin.auth.updaterequest), [Cloud Run service identity](https://docs.cloud.google.com/run/docs/securing/service-identity), [Firebase REST gửi email đặt lại](https://firebase.google.com/docs/reference/rest/auth/).
