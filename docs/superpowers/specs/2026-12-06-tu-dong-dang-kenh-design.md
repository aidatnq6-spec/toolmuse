# Tự động đăng video lên TikTok, Fanpage, YouTube

Ngày: 06/12/2026 · Trạng thái: đã duyệt

## Ý định
Hiện duyệt xong một video, chủ hệ thống phải tải MP4 về rồi tự đăng lên từng kênh, chép lại caption và hashtag. Muốn: **bấm "Duyệt" là Muse tự đăng video kèm caption + hashtag lên kênh TikTok, Fanpage Facebook và YouTube của mình.** Nền tảng nào chưa cho đăng công khai thì đăng riêng tư, chủ hệ thống tự vào chuyển công khai.

## Mục tiêu
- Bấm Duyệt một bản dựng → Muse đăng bản đó lên mọi kênh đã kết nối, không cần thao tác thêm.
- Mỗi nền tảng **một kênh**; video nào được duyệt cũng lên **cả ba**.
- Studio hiện trạng thái từng kênh của bản dựng: đang đăng / đã đăng (link mở bài, ghi chú "riêng tư" nếu đăng riêng tư) / lỗi (lý do + nút "Thử lại").
- Kết nối một lần trong Cài đặt.

## Không làm
- Hẹn giờ đăng, đăng nhiều kênh trên cùng nền tảng, chọn kênh theo dự án.
- Sửa caption riêng cho từng nền tảng trước khi đăng (caption đã sửa được ở bước ghép).
- Instagram và các mạng khác (Upload-Post có, nhưng chưa ai cần).
- Gỡ bài, xem lượt xem, trả lời bình luận.
- Gắn tính năng vào thuê bao hay mở bán cho khách: đây là công cụ của chủ hệ thống. Code vẫn theo từng người dùng (khóa của ai người đó dùng) như khóa Google/OpenRouter, nên sau này mở cho khách không phải viết lại.

## Thất bại nếu
- **Một video bị đăng hai lần** lên cùng kênh (bấm duyệt lại, worker khởi động lại, mạng chập chờn rồi gửi lại).
- Video **chưa duyệt** lên kênh, hoặc đăng một bản dựng khác bản đã duyệt.
- Báo "đã đăng" khi thực ra bài lỗi, hoặc lỗi im lặng không hiện gì.
- Lộ khóa API Upload-Post trong log, thông báo lỗi hay phản hồi API.

## Các cách đã cân nhắc
1. **Muse gọi thẳng API từng nền tảng.** Miễn phí, nhưng ứng dụng chưa kiểm duyệt thì YouTube khóa video ở riêng tư (không mở công khai được), TikTok chỉ đăng riêng tư và bắt chính tài khoản phải để riêng tư. Phải chờ kiểm duyệt nhiều tuần, có thể bị từ chối.
2. **(Chủ hệ thống chọn) Qua dịch vụ trung gian đã được ba nền tảng duyệt.** Đăng công khai được ngay, Muse chỉ gọi một API. Đổi lại tốn phí tháng và video đi qua bên thứ ba.
3. Kết hợp: Fanpage gọi thẳng, TikTok đẩy vào nháp, YouTube chờ kiểm duyệt. Miễn phí nhưng không tự động hết, YouTube vẫn bị chặn.

Dịch vụ: **Upload-Post** (quyết định của Claude). Gói Basic ~24 USD/tháng (16 USD nếu trả năm), không giới hạn lượt đăng; gói miễn phí không có TikTok nên cần gói trả phí. Ayrshare rẻ nhất 149 USD/tháng. Nếu đổi dịch vụ sau này, mọi lời gọi nằm trong `src/lib/publish/uploadpost.ts`.

## Upload-Post: những gì Muse dùng
Tài liệu: https://docs.upload-post.com (đọc 06/12/2026). Có hai điểm phải kiểm lại với phản hồi thật hoặc `openapi.json` trước khi code: (a) `facebook_page_id` có bắt buộc khi chỉ có một Page không; (b) trường nào trong kết quả trạng thái chứa link bài (`url` / `post_url`).

- Xác thực: header `Authorization: Apikey <khóa>`, gốc `https://api.upload-post.com`.
- **Hồ sơ (profile):** chủ hệ thống tự tạo một hồ sơ và kết nối ba kênh trên trang Upload-Post (`app.upload-post.com/manage-users`). Muse không tự làm luồng kết nối. `GET /api/uploadposts/users/{username}` trả `social_accounts` (kênh nào đã nối, có cần kết nối lại `reauth_required` không).
- **Đăng:** `POST /api/upload` dạng multipart: `user`, `platform[]`, `video` (file hoặc URL công khai), `title`, `description`, cùng trường riêng từng nền tảng. `async_upload=true` trả ngay `request_id`. Gửi `Idempotency-Key` để chống đăng trùng.
- **Trạng thái:** `GET /api/uploadposts/status?request_id=…`. `status` tổng: `pending|queued|processing|in_progress|completed|failed`; `results[]` mỗi nền tảng có `success`, `message`.
- Giới hạn TikTok: 15 bài/ngày/tài khoản.

## Thiết kế

### Cài đặt › Đăng tự động
- Ô **Khóa API Upload-Post** (lưu vào `ApiKey` với `provider = "uploadpost"`, mã hóa bằng `MUSE_MASTER_KEY` như khóa khác, chỉ hiện 4 ký tự cuối).
- Ô **Tên hồ sơ Upload-Post** (`username`). Lưu cùng chỗ với khóa hoặc cột riêng: để người làm chọn.
- Nút **Kiểm tra kết nối**: gọi `GET /users/{username}`, hiện ba dòng TikTok / Fanpage / YouTube: đã nối (tên kênh) / chưa nối / cần kết nối lại, kèm link sang trang Upload-Post để nối. Nếu Upload-Post có nhiều Page, cho chọn Page (lưu `facebook_page_id`).
- Ghi chú ngắn: đăng ký gói trả phí để có TikTok.

### Bấm Duyệt
`PUT /api/renders/[renderId]/review` với `status = "approved"`, nếu người dùng có khóa Upload-Post:
- Với mỗi nền tảng **đã nối** (lấy từ lần kiểm tra gần nhất hoặc gọi lại), tạo một dòng `Post` (bản dựng × nền tảng) nếu **chưa có**, rồi `enqueue` việc `publish`.
- Dòng đã có (bất kể trạng thái) thì bỏ qua: duyệt lại không đăng lại. Muốn đăng lại một kênh lỗi thì dùng nút "Thử lại".
- Chuyển về "chờ duyệt" hay "cần sửa" sau khi đã đăng: **không gỡ bài** (gỡ nhầm bài thật nguy hiểm hơn). Studio vẫn hiện các bài đã đăng.
- Không có khóa: duyệt như hiện tại, không đăng gì.
- Khi đã kết nối, nút đổi thành **"Duyệt & đăng"** và ghi dưới nút "Sẽ đăng lên: TikTok, Fanpage, YouTube" để người bấm biết việc sẽ xảy ra.

### Dữ liệu
Mô hình mới, mỗi dòng một bài trên một nền tảng:

```
Post: id, renderId (cascade), platform (tiktok|facebook|youtube),
      status (queued|running|done|failed), visibility (public|private|null),
      requestId (Upload-Post), url, error, createdAt, postedAt
      @@unique([renderId, platform])
```

`@@unique` là chốt chặn chống đăng trùng ở tầng dữ liệu. `JobType` thêm `publish`; việc cần biết `Post` nào (thêm cột `postId` vào `Job` hoặc cách tương đương: để người làm chọn, giữ đúng nguyên tắc "dòng `Job` là nguồn sự thật").

### Worker: việc `publish`
Handler mới, đăng ký trong `src/worker/registry.ts`. Mỗi việc một nền tảng, nên kênh này lỗi không ảnh hưởng kênh khác.

1. Nếu `Post.requestId` đã có (worker chết giữa chừng rồi chạy lại): **không gửi lại**, nhảy sang bước 3.
2. Tải MP4 của bản dựng từ S3 và gửi **dạng file** (không dùng URL: S3 local trong dev không ra được internet). `async_upload=true`, `Idempotency-Key = Post.id`. Lưu `requestId` ngay khi có.
3. Hỏi trạng thái ~10 giây một lần, tối đa ~30 phút. Xong thì ghi `url`, `visibility`, `postedAt`, `status = done`; lỗi thì `failed` + lý do tiếng Việt.

Ngưỡng 30 phút và cách hỏi (vòng lặp trong handler hay gửi lại việc sau X giây như `scene_video` bị hoãn) để người làm chọn. Lưu ý `recovery.ts` đánh lỗi việc `running` khi worker khởi động lại: với `publish` đã có `requestId`, nên tiếp tục hỏi trạng thái thay vì đánh lỗi (vì bài có thể đã lên).

Không tự thử lại khi lỗi (đăng trùng tệ hơn đăng thiếu). Người dùng bấm "Thử lại", việc chạy lại từ đầu với `Post` đó: xóa `requestId` cũ, gửi mới.

### Nội dung gửi từng nền tảng (quyết định của Claude)
- **Văn bản chung:** `description` = caption + dòng hashtag của bản dựng (`#a #b`).
- **YouTube:** `title` = dòng đầu caption, bỏ hashtag, cắt 100 ký tự (rỗng thì dùng tên dự án). `privacyStatus = public`. Video dọc ngắn sẽ thành Shorts.
- **TikTok:** `tiktok_title` = caption + hashtag (cắt 2.200 ký tự). `privacy_level = PUBLIC_TO_EVERYONE`; nếu bị từ chối `tiktok_privacy_unavailable` thì gửi lại một lần với `SELF_ONLY` và ghi `visibility = private`. `is_aigc = true` (Muse đã nhắc người dùng bật nhãn "Nội dung do AI tạo"; `AI_LABEL_NOTICE` trong `src/components/ui.tsx`).
- **Fanpage:** `facebook_media_type = REELS` (video >90 giây Upload-Post tự đăng thành video trang), `facebook_page_id` từ Cài đặt.
- Nền tảng nào trả về đăng riêng tư thì Studio ghi "Đã đăng (riêng tư) — vào kênh chuyển công khai".

### Studio
Trong khối duyệt của `MergePanel`, dưới nút duyệt: ba dòng, mỗi kênh một dòng, theo trạng thái `Post` của bản dựng đang xem. `src/lib/project/status.ts` trả thêm `posts` cho mỗi bản dựng để luồng hỏi trạng thái hiện có cập nhật dòng này.

```
TikTok    ✓ Đã đăng · Mở bài
Fanpage   ⟳ Đang đăng…
YouTube   ✕ Lỗi: Kênh cần kết nối lại trên Upload-Post · Thử lại
```

### Lỗi (tiếng Việt, qua `UserError`)
- 401: "Khóa Upload-Post không đúng hoặc đã bị thu hồi."
- 403: "Gói Upload-Post hiện tại không cho đăng lên [kênh]." (TikTok trên gói miễn phí)
- 429: "Đã hết lượt đăng trong tháng của gói Upload-Post."
- Kênh chưa nối hoặc `reauth_required`: "[Kênh] cần kết nối lại trên Upload-Post."
- Lỗi khác: thông điệp chung, không chép nguyên văn phản hồi (có thể lộ khóa; dùng `redact()`).

### Kiểm thử
Upload-Post không bao giờ được gọi thật trong test: tiêm `fetch` giả như Google/OpenRouter. Cần có test cho:
- Duyệt tạo đúng một `Post` mỗi kênh đã nối; duyệt lại không tạo thêm; không có khóa thì không tạo.
- Handler: gửi file kèm `Idempotency-Key`; có `requestId` sẵn thì không gửi lại; trạng thái completed/failed ghi đúng.
- TikTok bị từ chối công khai → gửi lại `SELF_ONLY`, `visibility = private`.
- "Thử lại" chỉ chạy lại kênh lỗi.
- Không lộ khóa trong lỗi.

## Để người làm quyết định
- Lưu tên hồ sơ và `facebook_page_id` ở đâu.
- `Job` trỏ tới `Post` thế nào.
- Hỏi trạng thái bằng vòng lặp hay gửi lại việc; ngưỡng thời gian.
- Có dùng webhook `upload_completed` thay cho hỏi trạng thái không (cần URL công khai và kiểm chữ ký HMAC). Bản đầu hỏi trạng thái là đủ.
