# Tạo Ảnh — ảnh đăng bài, ảnh quảng cáo, thumbnail YouTube

Ngày: 06/12/2026 · Trạng thái: đã duyệt

## Ý định
Muse hiện chỉ làm video; ảnh chỉ là bước trung gian trong Studio. Chủ hệ thống muốn một tab **Tạo Ảnh** (cạnh "Tạo Video") để làm ảnh **dùng thẳng**: ảnh đăng bài, ảnh quảng cáo sản phẩm, thumbnail / bìa video YouTube. **Mỗi lần tạo 3–5 ảnh.** Có chữ trên ảnh hay không tùy mục đích (chủ hệ thống giao Claude quyết).

## Mục tiêu
- Menu trái có **Tạo Ảnh** ngay dưới "Tạo Video", và **Ảnh** ngay dưới "Video" (thư viện ảnh đã tạo, giống trang Video).
- Chọn mục đích → nhập mô tả, (tùy chọn) ảnh sản phẩm / nhân vật / logo, số ảnh 3–5 → bấm "Tạo ảnh" → nhận 3–5 **phương án khác nhau** (bố cục, góc chụp, bối cảnh khác nhau), không phải 5 ảnh gần giống.
- Mỗi ảnh: xem lớn, tải về (PNG/JPG đúng khổ), tạo lại riêng ảnh đó, sửa chữ trên ảnh.
- Chữ tiếng Việt trên ảnh **luôn đúng dấu**.

## Không làm
- Đăng ảnh lên kênh (Upload-Post có hỗ trợ ảnh; để sau, khi phần đăng video đã chạy thật).
- Trình chỉnh ảnh tự do (kéo thả chữ, đổi font, cắt ảnh). Chỉ chọn vị trí chữ có sẵn.
- Chỉnh sửa ảnh có sẵn của người dùng (xóa nền, ghép…).
- Gắn thuê bao: giống Tạo Video, người dùng dùng khóa Google của mình.

## Thất bại nếu
- Chữ tiếng Việt sai dấu, vỡ font hay tràn khỏi ảnh.
- 3–5 ảnh trông gần như một ảnh.
- Sửa một chữ mà phải vẽ lại cả ảnh (tốn lượt Google, ảnh mới khác ảnh cũ).
- Ảnh lẫn vào danh sách dự án video, hoặc làm Studio rối thêm.
- Sản phẩm trong ảnh không giống sản phẩm thật đã tải lên.

## Các cách đã cân nhắc
1. **(Chủ hệ thống chọn) Trang Tạo Ảnh riêng với "bộ ảnh" riêng.** Gemini vẽ ảnh **không chữ**, Muse tự chèn chữ bằng font Be Vietnam Pro. Chữ luôn đúng dấu, sửa chữ không phải vẽ lại. Nhiều code mới nhất.
2. Dùng lại dự án + Studio ("dự án ảnh", mỗi cảnh một ảnh, dừng ở bước 2). Ít code, nhưng Studio làm cho video phải giấu nhiều thứ, danh sách dự án lẫn ảnh và video.
3. Như (1) nhưng để Gemini tự vẽ chữ. Bỏ được phần chèn chữ, nhưng tiếng Việt có dấu hay sai và sửa chữ phải vẽ lại.

## Ba mục đích (quyết định của Claude)

| Mục đích | Khổ mặc định (đổi được) | Chữ mặc định | Chữ gồm |
|---|---|---|---|
| Ảnh đăng bài | 4:5 (hoặc 1:1) | Tắt | Một dòng ngắn nếu bật |
| Ảnh quảng cáo | 1:1 (hoặc 4:5, 9:16) | Bật | Dòng chính (lợi ích/giá) + lời kêu gọi ("Mua ngay") |
| Thumbnail YouTube | 16:9 (cố định) | Bật | Tiêu đề lớn 3–6 chữ |

Thumbnail không có chữ thường ít người bấm; quảng cáo cần lợi ích và lời kêu gọi; ảnh đăng bài để chữ ở caption.

## Thiết kế

### Luồng
1. Người dùng gửi form → tạo một **bộ ảnh** (`ImageSet`) và enqueue việc `image_ideas`.
2. `image_ideas`: một lời gọi Gemini text (`GEMINI_TEXT_MODEL`) viết **N ý tưởng khác nhau**: mỗi ý là một mô tả cảnh (bố cục, góc, bối cảnh, ánh sáng, **chừa chỗ trống cho chữ ở vị trí chữ đã chọn**) và, nếu bật chữ, nội dung chữ theo mục đích (tiếng Việt, ngắn). Tạo N dòng `GeneratedImage`, enqueue N việc `image_gen`. Các ý tưởng khác nhau là thứ làm 3–5 ảnh không trùng nhau.
3. `image_gen` (mỗi ảnh một việc): Gemini image (`GEMINI_IMAGE_MODEL`, dùng lại cách `generateSceneImage` gửi ảnh tham chiếu + `withModelFallback`) vẽ ảnh **không chữ** theo khổ đã chọn; lưu `baseKey`. Nếu bật chữ: chèn chữ → lưu `outputKey`. Không chữ: `outputKey = baseKey`.
4. **Sửa chữ** của một ảnh: chỉ chạy lại phần chèn chữ trên `baseKey` (việc `image_text`, nhanh, không gọi Google).
5. **Tạo lại** một ảnh: vẽ lại ảnh đó với cùng ý tưởng (giữ chữ đã sửa).

### Chèn chữ
- Font Be Vietnam Pro (Bold cho dòng chính, Regular cho dòng phụ) trong `assets/fonts`, bằng ffmpeg đã có. Có thể dùng lại cách render ASS của phụ đề (`src/lib/media/subtitles.ts` / `ffmpeg.ts`, thư mục làm việc chứa font) hoặc cách khác, miễn là chữ đúng dấu trên Windows dev và trong ảnh Docker production. Để người làm chọn.
- Kiểu theo mục đích: thumbnail chữ rất lớn, trắng hoặc vàng, viền đen dày, tối đa 2 dòng; quảng cáo dòng chính đậm + lời kêu gọi trong một khối màu bo góc; ảnh đăng bài dòng chữ trên dải nền mờ.
- Vị trí: **Trên / Giữa / Dưới** (mặc định: thumbnail Giữa; quảng cáo Trên cho dòng chính, lời kêu gọi luôn ở dưới; đăng bài Dưới). Chữ tự xuống dòng và tự giảm cỡ để không tràn; có lề an toàn ~6% mỗi cạnh.
- Giới hạn độ dài khi nhập: dòng chính ≤ 60 ký tự, lời kêu gọi ≤ 24.

### Dữ liệu (đề xuất; tên cụ thể để người làm chọn)
```
ImageSet: id, userId, purpose (post|ad|thumbnail), prompt, aspectRatio, count (3..5),
          withText, textPosition, createdAt, updatedAt
ImageSetAsset: id, setId, kind (character|product|logo), storageKey, mime, order
GeneratedImage: id, setId, index, idea (mô tả cảnh), headline?, subline?,
                status (StepStatus), baseKey?, outputKey?, error?
```
- `Job` hiện bắt buộc `projectId` (FK tới `Project`). Quyết định của Claude: cho `projectId` thành tùy chọn và thêm `imageSetId` / `imageId` tùy chọn; `runner.ts`, `recovery.ts` (`failJobDomain`) và văn phòng 3D phải xử lý job không có dự án. Nếu người làm thấy cách khác gọn hơn mà vẫn giữ "dòng `Job` là nguồn sự thật", ghi lý do.
- Khóa lưu trữ: `u/<userId>/img/<setId>/...`. Dọn sau **30 ngày** không đụng tới, như video (mở rộng `cleanup.ts`).
- `JobType` thêm `image_ideas`, `image_gen`, `image_text`.

### Màn hình
**Tạo Ảnh** (`/tao-anh`), cùng bố cục với Tạo Video:
```
Tạo Ảnh
Bạn cần ảnh để làm gì?
[ Ảnh đăng bài ] [ Ảnh quảng cáo ] [ Thumbnail YouTube ]
Mô tả: _________________________________
Khổ: 4:5 1:1        Số ảnh: 3 4 5        Chữ trên ảnh: [bật] Vị trí: Trên Giữa Dưới
Ảnh sản phẩm [+]   Ảnh nhân vật [+]   Logo [+]
                                              [ Tạo ảnh ]
```
Bấm "Tạo ảnh" → sang trang bộ ảnh `/anh/[id]`:
```
Thumbnail YouTube · 16:9 · "Review máy lọc nước…"
┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐
│  1   │ │  2   │ │ ⟳    │ │  4   │
└──────┘ └──────┘ └──────┘ └──────┘
 Chữ: [Lọc sạch 99%      ] [Mua ngay]  Vị trí: Trên Giữa Dưới  [Cập nhật chữ]
 ↓ Tải   ↻ Tạo lại
```
Trang tự cập nhật khi còn ảnh đang tạo (như Studio). Thiếu khóa Google: thông báo như Tạo Video.

**Ảnh** (`/anh`): lưới các bộ ảnh mới nhất (ảnh đầu tiên làm đại diện, mục đích, ngày, "Còn N ngày"), bấm vào mở trang bộ ảnh; xóa bộ ảnh.

### Chế độ MEDIA_MODE
Giữ như video: `google` gọi thật; `mock` ảnh lấy từ ảnh đã tải lên (hoặc nền màu nếu không có) cắt đúng khổ, ý tưởng vẫn gọi Gemini text; `offline` thêm ý tưởng + chữ mẫu từ template, không gọi Google, không cần khóa.

### Lỗi
Dùng lại thông báo ảnh hiện có (`NO_IMAGE`, `MSG.blockedScene`…) qua `UserError`; ảnh lỗi hiện lý do + "Tạo lại" ngay trên ô ảnh. Một ảnh lỗi không làm hỏng cả bộ.

### Kiểm thử
Google không bao giờ được gọi thật (mock `@/lib/google/client` như các test hiện có). Cần có test cho: tạo bộ ảnh tạo đúng N ý tưởng/N ảnh; khổ ảnh gửi đúng theo mục đích; chữ tắt thì `outputKey = baseKey`; sửa chữ không gọi Google; tạo lại một ảnh không đụng ảnh khác; chèn chữ tiếng Việt có dấu ra ảnh đúng kích thước (kiểm bằng ffmpeg thật như test render hiện có); không phải chủ thì 404; dọn sau 30 ngày.

## Để người làm quyết định
- Cách chèn chữ cụ thể (ASS qua ffmpeg, drawtext, hay khác) và chi tiết kiểu chữ trong khuôn khổ ở trên.
- Tên bảng/cột, cách `Job` trỏ tới bộ ảnh (trong khuôn khổ ở trên).
- Định dạng file tải về (PNG hay JPG chất lượng cao).
- Có cần nút "Tải tất cả" (zip) không — để sau nếu tốn công.
