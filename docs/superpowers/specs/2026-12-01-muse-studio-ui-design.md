# Muse Studio — giao diện một màn hình theo luồng tool tham khảo

Ngày: 2026-12-01 · Trạng thái: chờ duyệt · Liên quan: `2026-12-01-muse-design.md`

## 1. Mục đích
Chủ sở hữu muốn Muse có **bố cục và luồng làm việc giống tool tham khảo** (video YouTube f6sYby-aLQo), để người bán quen tool đó dùng Muse ngay không cần học lại. Thay trình 5 bước hiện tại bằng **một màn hình "Studio"**.

## 2. Giữ / Không làm
- **Giữ giống:** bố cục (cột cấu hình trái + vùng cảnh phải), thứ tự mục, tên mục và nút, các tùy chọn, 4 nút bước cố định, cảnh xếp cột ngang, cửa sổ phóng to, bảng ghép phim, caption + hashtag.
- **Không sao chép:** tên/logo/chữ chìm/số điện thoại/hình đồ họa của sản phẩm kia. Muse dùng nhận diện riêng (chữ "Muse"), **nền tối + màu nhấn vàng** (chủ sở hữu chọn).
- **Không làm:** "Tài khoản Muse / Đã kết nối / Xem Muse đang làm gì" (tool kia điều khiển tài khoản nền tảng khác; Muse gọi API Google). "Mở thư mục" → **Tải video** (web app).

## 3. Màn hình Studio (`/du-an/[id]`)
```
┌ Thanh trên: [Dự án 1] [Tạo video nhân vật] [+ Mới]        trạng thái: 2/4 ảnh · 0/4 video ┐
├──────────── Cột trái 340px (cuộn) ─────────┬──────────── Vùng chính (cuộn) ──────────────┤
│ ẢNH: 2 ô nhân vật + 4 ô sản phẩm            │ (trống) "THÊM ẢNH, NHẬP Ý TƯỞNG RỒI BẤM     │
│ Mẫu cài đặt: [chọn ▾] [Lưu mẫu]            │  '1. LẬP KỊCH BẢN'" + quy trình 1→4          │
│ KIỂU VIDEO: Mẫu kịch bản ▾ · Lộ mặt|POV     │                                              │
│   Phong cách hình ảnh ▾ · Biểu cảm/thần thái▾│ PHONG CÁCH CHUNG CỦA VIDEO [ô sửa được]      │
│ Ý TƯỞNG VIDEO [ô lớn]                       │ ┌Cảnh 1──┐┌Cảnh 2──┐┌Cảnh 3──┐┌Cảnh 4──┐ ← cuộn│
│ LỜI THOẠI: Không thoại|Có thoại             │ │tiêu đề ││        ││        ││        │   ngang│
│   Vùng miền ▾ · Giọng ▾                     │ │ẢNH|VIDEO│ …                                 │
│   NÂNG CAO: Tốc độ nói Chậm|Vừa|Nhanh       │ │lời thoại (sửa được)                         │
│   Kiểu mở đầu ▾ · Cách nói Tự nhiên|Lồng    │ │☑Có sản phẩm ☐Tắt tiếng khi ghép             │
│   tiếng|Nguyên văn                          │ │[Tạo ảnh][↑][↓]  [Tạo video](xanh)           │
│ KỸ THUẬT: Số cảnh · Tỷ lệ 9:16|16:9         │ └─────────┘                                  │
│   Tự tạo lại khi lỗi ▾ · ước tính thời lượng│ 4. GHÉP PHIM (bảng tùy chọn) │ xem trước     │
│ ─ cố định đáy ─                             │ CAPTION + HASHTAG [Viết caption + hashtag]   │
│ ① Lập kịch bản  ✓/TIẾP THEO                 │ Đã lưu · [Tải video]                         │
│ ② Tạo ảnh tất cả cảnh  0/4                  │                                              │
│ ③ Tạo video tất cả cảnh 0/4                 │ Bấm ảnh/video → cửa sổ phóng to (Esc đóng)   │
│ ④ Ghép phim                                 │                                              │
└─────────────────────────────────────────────┴──────────────────────────────────────────────┘
```
- Nút bước: chỉ bước kế tiếp sáng + nhãn "TIẾP THEO"; bước xong có ✓ và đếm (4/4); đang chạy có vòng quay.
- Cột trái tự lưu cấu hình (không cần nút "Lưu"); bấm ① khi cấu hình thiếu thì cuộn tới ô thiếu và báo đỏ.
- Bảng Ghép phim hiện sau khi đủ video (hoặc khi bấm ④).
- **Tab dự án:** các dự án đã mở gần đây (lưu trong trình duyệt), bấm để chuyển, "+ Mới" tạo dự án mới. Trang `/du-an` vẫn giữ danh sách đầy đủ.
- Điện thoại (<1024px): cột trái thành khối trên, cảnh xếp dọc, 4 nút bước cố định đáy màn hình.

## 4. Tùy chọn mới (cấu hình dự án)
| Mục | Giá trị |
|---|---|
| Phong cách hình ảnh | Vlog thực tế · Điện ảnh · Studio sản phẩm · Livestream bán hàng · Hoài cổ 90s |
| Biểu cảm/thần thái | Tự nhiên, điềm đạm · Vui tươi, năng lượng · Sang trọng · Hài hước |
| Giọng (theo vùng miền + giới tính) | Bắc: Nữ Hà Nội (Chuẩn), Nữ Hà Nội (Ngọt ngào), Nam Hà Nội (Chuẩn) · Nam: Nữ Sài Gòn (Chuẩn), Nữ Sài Gòn (Trẻ trung), Nam Sài Gòn (Chuẩn), Nam Sài Gòn (Năng động) · Tây: Nữ miền Tây (Mộc mạc), Nam miền Tây (Chân chất) |
| Kiểu mở đầu (cảnh 1) | Tự chọn (AI quyết định) · Câu hỏi gây tò mò · Phản ứng bất ngờ · Nêu vấn đề · Giá sốc/ưu đãi |
| Cách nói | Tự nhiên · **Lồng tiếng** (giọng đọc ngoài khung, nhân vật không nhép miệng) · Nguyên văn |
| Tỷ lệ | 9:16 · 16:9 |
| Tự tạo lại khi lỗi | Không · 1 lần · 2 lần (chỉ lỗi tạm thời/quá tải, không lặp khi Google từ chối nội dung hoặc hết tiền) |

Kịch bản trả thêm: **phong cách chung** (sửa được, gửi kèm mọi lệnh tạo ảnh/video) và **tiêu đề từng cảnh**. Mỗi cảnh có **Có sản phẩm** (bỏ chọn → không gửi ảnh sản phẩm khi tạo ảnh cảnh đó) và **Tắt tiếng khi ghép**.

**Mẫu cài đặt:** lưu toàn bộ cột trái (trừ ảnh và ý tưởng) thành mẫu có tên, chọn lại cho dự án mới.

## 5. Ghép phim mới
| Mục | Giá trị |
|---|---|
| Tự cắt khoảng lặng đầu/cuối mỗi cảnh | Tắt · Bật |
| Phụ đề chạy theo lời thoại | Tắt · Bật |
| Cỡ chữ / Vị trí | Nhỏ·Vừa·Lớn / Trên·Giữa·Dưới |
| Kiểu phụ đề | **TikTok** (chữ in hoa đậm, trắng/vàng viền đen dày) · **Cổ điển** (chữ trắng viền mảnh) · **Nền đen** (chữ trên dải nền đen mờ) |
| Cảnh kết kêu gọi mua (+2,5 giây) | ảnh sản phẩm + dòng "Bấm giỏ hàng mua ngay" (sửa được) |
| Logo shop ở góc video | tải PNG nền trong, góc trên phải |
| Tốc độ | 1x · 1.15x · 1.25x |
| Nhạc nền | chọn file (mp3, m4a, wav) + âm lượng |
Nút "GHÉP THÀNH VIDEO HOÀN CHỈNH" có thanh tiến độ theo giai đoạn ("Phân tích cảnh 3/4…", "Ghép…", %). Xong: xem trước, **Tải video**, nút **Ghép lại**.

## 6. Cách làm (tóm tắt kỹ thuật)
- Giữ nguyên backend hiện có (API, worker, hàng đợi, Gemini/Omni, chế độ thử); thêm trường cấu hình, trường cảnh (`title`, `hasProduct`, `muteOnMerge`), trường dự án (`globalStyle`), bảng `UserPreset`, loại tài sản `logo`, tiến độ ghép (`Render.progress`).
- FFmpeg: cắt khoảng lặng bằng `silencedetect` rồi `trim`; 3 kiểu phụ đề là 3 style ASS; cảnh kết tạo từ ảnh sản phẩm + chữ; logo bằng `overlay`; tiến độ đọc từ `-progress`.
- Tỷ lệ 16:9 xuyên suốt: ảnh, video Omni (`aspect_ratio`), ghép (1920×1080).
- Thay `src/components/wizard/*` bằng `src/components/studio/*`; theme tối qua biến CSS hiện có.
- Toàn bộ kiểm tra được ở `MEDIA_MODE=mock`, không tốn tiền Google.

## 7. Ngoài phạm vi
Kết nối/điều khiển tài khoản nền tảng khác; mở thư mục trên máy; nhận diện thương hiệu của tool tham khảo; app desktop.
