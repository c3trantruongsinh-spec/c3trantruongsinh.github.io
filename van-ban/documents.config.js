// Nguồn duy nhất: link CSV xuất bản của tab Danh_muc chứa các mục đã duyệt.
// Ví dụ cú pháp, không phải liên kết thật:
// https://docs.google.com/spreadsheets/d/e/MA_XUAT_BAN/pub?gid=0&single=true&output=csv
// Không dùng link /edit, không xuất bản bảng kiểm kê, không thay quyền các tệp Drive.
window.MEETING_STATIC_CATALOG = {
  source: 'sheets',
  publishedCsv: '' // Dán URL CSV thực tế giữa hai dấu nháy.
};
