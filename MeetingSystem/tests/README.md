# Kiểm thử Kho học liệu (không dùng dữ liệu trường)

Chạy từ thư mục gốc của kho. Yêu cầu Node.js 24 và Java 21 trở lên.

```sh
npm install --prefix MeetingSystem/tests --no-save firebase@13.5.0 @firebase/rules-unit-testing@6.0.0 firebase-tools@15.39.0
MeetingSystem/tests/node_modules/.bin/firebase emulators:exec --project demo-webtts-library --only database --config MeetingSystem/tests/resource-library.firebase.json "node --test MeetingSystem/tests/resource-library.rules.test.mjs"
```

Trên máy qua proxy, đặt localhost/127.0.0.1 là địa chỉ không đi qua proxy. Chỉ dùng project `demo-webtts-library` để không chạm hệ thống thật. Năm nhóm kiểm thử: danh sách tài khoản, đăng/đọc, dữ liệu đầu vào, quyền xác nhận, thu hồi quyền. Trang web được thử bằng dữ liệu giả trên Chromium ở 390 và 1440 px.
