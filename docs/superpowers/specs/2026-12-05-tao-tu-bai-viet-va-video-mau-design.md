# Tạo video từ bài viết, từ video mẫu và chọn độ dài

Ngày: 05/12/2026 · Chủ hệ thống yêu cầu làm lần lượt theo bảng đề xuất trong trò chuyện; các chi tiết dưới đây là quyết định của Claude.

## Ý định
Từ một form duy nhất ở trang Dự án, tạo video từ **ý tưởng**, **bài viết có sẵn** hoặc **video mẫu của đối thủ**, và chọn được độ dài.

## Thiết kế
- **Độ dài:** mỗi cảnh là một ảnh và một clip dài `SCENE_SECONDS` giây, nên một ô chọn hiện cả hai: "32 giây · 4 ảnh".
- **Bài viết:** dán chữ (tối đa 20.000 ký tự) hoặc link. Worker tải trang, lấy phần chữ chính, đưa vào prompt kịch bản. A.I viết lại bằng lời mới và chỉ dùng thông tin có trong bài. Mặc định lồng tiếng.
- **Video mẫu:** link YouTube hoặc file MP4/MOV (tối đa 100 MB). Gemini rút ra công thức: mở đầu, nhịp, bố cục, cách kết. Kịch bản mới theo công thức đó, **không** chép lời thoại, nhân vật, thương hiệu. Bắt buộc nhập chủ đề video của mình.
- File tải lên được thu nhỏ và cắt còn 3 phút trước khi gửi Gemini, để giới hạn chi phí. Link YouTube không cắt được, nên dùng độ phân giải thấp.
- Muse không tự tải video từ TikTok hay Facebook.

## Thất bại nếu
- Link bài viết dùng để đọc máy nội bộ của server (chặn mọi địa chỉ không công khai, kể cả sau chuyển hướng).
- Nội dung bài viết ra lệnh được cho A.I (bài viết luôn được đánh dấu là tư liệu).
- Dự án cũ đổi prompt: không có nguồn thì prompt giữ nguyên từng chữ.
- Chế độ `offline` giả vờ phân tích video mẫu. Chế độ này báo lỗi ngay và không tạo dự án.

## Các cách đã cân nhắc
1. **(Chọn) Mở rộng lối "Tạo từ ý tưởng".** Dùng lại toàn bộ quy trình.
2. Tự tải video đối thủ từ TikTok/Facebook. Loại: hay bị chặn và vi phạm điều khoản.
3. Để Gemini tự đọc link bài viết. Loại: không chạy được ở chế độ offline và khó biết A.I đã đọc gì.
