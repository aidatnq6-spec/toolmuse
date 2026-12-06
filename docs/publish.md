# Đăng tự động lên TikTok, Fanpage, YouTube

Duyệt một video xong, Muse tự đăng video kèm caption và hashtag lên kênh TikTok, Fanpage Facebook và YouTube của bạn. Muse đăng qua **Upload-Post** (upload-post.com), một dịch vụ đã được ba nền tảng duyệt sẵn, nên đăng công khai được ngay.

Thiết kế: `docs/superpowers/specs/2026-12-06-tu-dong-dang-kenh-design.md`.

## Cài đặt một lần

1. Đăng ký tại https://app.upload-post.com. **Gói miễn phí không có TikTok**, cần gói trả phí (Basic, khoảng 24 USD/tháng, xem giá hiện tại trên trang của họ).
2. Trong Upload-Post, vào **Manage users**, tạo một hồ sơ (ví dụ `muse`) và bấm nối TikTok, Facebook (chọn Fanpage) và YouTube.
3. Lấy khóa API trong mục API Keys của Upload-Post.
4. Trong Muse, vào **Cài đặt › Đăng tự động**, nhập khóa API và tên hồ sơ rồi bấm **Lưu**. Muse hỏi Upload-Post và hiện từng kênh: Đã nối / Chưa nối / Cần kết nối lại. Chỉ kênh **Đã nối** được đăng.
5. Mã Fanpage chỉ cần khi hồ sơ nối nhiều Fanpage.

Sau khi nối thêm hoặc kết nối lại kênh trên Upload-Post, bấm **Kiểm tra kết nối** để Muse cập nhật danh sách.

## Khi bấm duyệt

- Nút đổi thành **✓ Duyệt & đăng**, dưới nút ghi các kênh sẽ đăng.
- Mỗi kênh là một việc riêng của worker: kênh này lỗi không ảnh hưởng kênh khác. Khối duyệt hiện từng kênh: Đang đăng… / Đã đăng · Mở bài / Lỗi · Thử lại.
- Mỗi bản dựng chỉ đăng **một lần** trên mỗi kênh. Bấm "Duyệt lại" rồi duyệt lần nữa không đăng lại. Bỏ duyệt không gỡ bài đã đăng.
- Muse không tự đăng lại khi lỗi (đăng trùng tệ hơn đăng thiếu). Bấm **Thử lại** trên kênh lỗi.
- Ghép lại video tạo bản dựng mới; duyệt bản mới sẽ đăng như một video mới.

## Nội dung gửi đi

- **YouTube:** tiêu đề là dòng đầu caption (bỏ hashtag, tối đa 100 ký tự; trống thì lấy tên dự án), mô tả là caption + hashtag, công khai. Video dọc ngắn thành Shorts.
- **TikTok:** caption + hashtag, công khai, gắn nhãn "Nội dung do AI tạo". Nếu TikTok không cho đăng công khai, Muse đăng lại một lần ở chế độ riêng tư và ghi "Đã đăng (riêng tư) — vào kênh chuyển công khai".
- **Fanpage:** đăng dạng Reels (video dài hơn 90 giây thành video thường của trang).

## Lỗi thường gặp

| Thông báo | Cách xử lý |
|---|---|
| Khóa Upload-Post không đúng hoặc đã bị thu hồi. | Nhập lại khóa trong Cài đặt. |
| Gói Upload-Post hiện tại không cho đăng lên TikTok. | Nâng lên gói trả phí. |
| Đã hết lượt đăng trong tháng của gói Upload-Post. | Chờ sang tháng hoặc nâng gói. |
| … cần kết nối lại trên Upload-Post. | Kết nối lại kênh trên app.upload-post.com, bấm Kiểm tra kết nối, rồi Thử lại. |
| Upload-Post chưa báo kết quả sau 20 phút… | Xem kênh trước: bài có thể đã lên. Chưa có thì Thử lại. |
| Video đã hết hạn lưu trữ, hãy ghép lại. | Video cũ hơn 30 ngày đã bị dọn; ghép lại rồi duyệt. |

## Ghi chú kỹ thuật

- Khóa lưu trong `ApiKey` (`provider = "uploadpost"`, mã hóa bằng `MUSE_MASTER_KEY`); hồ sơ, mã Fanpage và kênh đã nối trong `PublishSettings`.
- Mỗi kênh một dòng `Post` (duy nhất theo bản dựng × kênh) và một việc `publish`. Worker gửi file MP4 (không gửi link, vì S3 trong dev không ra được internet) với `Idempotency-Key = Post.id`, lưu `request_id` ngay, rồi hỏi trạng thái 10 giây một lần, tối đa 20 phút tính từ lúc bắt đầu. Mạng chập chờn khi hỏi không làm bài thành lỗi. "Thử lại" chỉ có khi video còn đang được duyệt.
- Worker khởi động lại giữa chừng: bài đã có `request_id` được hỏi tiếp trong việc mới, không gửi lại.
- Mọi lời gọi Upload-Post ở `src/lib/publish/uploadpost.ts`; test không bao giờ gọi thật.
