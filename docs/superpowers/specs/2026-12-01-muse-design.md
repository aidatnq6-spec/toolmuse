# Muse — Thiết kế tổng thể

Ngày: 2026-12-01 · Trạng thái: chờ duyệt

## 1. Muse là gì, vì sao làm

Muse là **ứng dụng web** giúp người bán hàng online / làm affiliate (TikTok Shop, Shopee…) tạo **video AI review sản phẩm** mà không cần quay, không cần biết viết prompt. Người dùng tải ảnh nhân vật + ảnh sản phẩm, chọn vài tùy chọn, Muse lo kịch bản → ảnh từng cảnh → video từng cảnh → ghép phim có phụ đề, nhạc nền, caption, hashtag.

Chủ sở hữu **bán Muse cho khách hàng** (thu phí license và credit). Tham khảo: tool "VANZO MUSE PRO" (video YouTube f6sYby-aLQo) — Muse làm tương tự về tính năng nhưng là web app riêng, dùng **API chính thức của Google**, không tự động hóa tài khoản nền tảng khác.

Thành công = khách không rành kỹ thuật tự làm được video 30–60 giây đúng nhân vật, đúng sản phẩm, giọng Việt tự nhiên, trong vài phút; chủ sở hữu bán được license/credit có lãi mà ít phải xử lý tay.

## 2. Mục tiêu / Không làm / Thất bại dù chạy được

**Mục tiêu**
- Luồng 5 bước như tool tham khảo: Đầu vào → Cấu hình → Lập kịch bản → Ảnh từng cảnh (duyệt/tạo lại) → Video từng cảnh → Ghép phim.
- Hai chế độ dùng AI: **Key riêng** (khách tự nhập Google AI Studio API key) và **Credit** (dùng key của chủ, trừ credit).
- License + credit bán qua **mã kích hoạt** (giai đoạn 1) và **QR chuyển khoản tự động** (giai đoạn 2).
- Trang quản trị cho chủ sở hữu.
- Giao diện tiếng Việt.

**Không làm (v1)**
- Không tự động hóa / lách giới hạn tài khoản web của nền tảng khác.
- Không app mobile, không app desktop.
- Không tự đăng video lên TikTok/Facebook.
- Không biên tập video kiểu timeline (chỉ chỉnh theo cảnh).
- Không đa nhà cung cấp AI (chỉ Google); kiến trúc để ngỏ cho sau này.

**Thất bại dù chạy được (anti-goals)**
- Khách mất credit khi Google lỗi hoặc từ chối nội dung.
- Lộ API key của khách hoặc của chủ.
- Nhân vật / sản phẩm bị đổi mặt, biến dạng giữa các cảnh.
- Một license bị chia sẻ cho cả nhóm dùng chung.
- Chủ sở hữu bị lỗ vì giá credit không theo kịp chi phí Google.

## 3. Ràng buộc
- AI: chỉ Google — Gemini (kịch bản, caption, TTS nếu cần), model tạo/sửa ảnh của Gemini (giữ nhân vật từ ảnh tham chiếu), Veo (ảnh → video). Dùng SDK `@google/genai`.
- Khách hàng là người Việt, phần lớn dùng điện thoại → giao diện responsive, video dọc 9:16.
- Veo tính tiền theo giây video và tạo video mất vài phút → bắt buộc có hàng đợi chạy nền.

## 4. Các hướng đã cân nhắc
| Hướng | Đánh đổi | Kết quả |
|---|---|---|
| **A. Next.js một khối + worker nền + Postgres + R2, Docker trên VPS** | 1 ngôn ngữ, chi phí thấp & ổn định; phải tự quản VPS | **Đã chọn** |
| B. Next.js + backend Python | Python mạnh xử lý video nhưng 2 ngôn ngữ, 2 bộ triển khai; SDK TS của Google đủ dùng | Loại |
| C. Serverless (Vercel + Supabase + Cloud Run) | Không quản máy chủ; nhưng FFmpeg và chờ Veo vướng giới hạn thời gian chạy, hệ thống phân mảnh, chi phí khó đoán | Loại |

Thanh toán AI: chủ chọn **hỗ trợ cả Key riêng và Credit**. Bán hàng: chủ chọn **cả mã kích hoạt và QR tự động**, mã kích hoạt làm trước.

## 5. Kiến trúc

```
Trình duyệt ──► Next.js (App Router: giao diện + API + /admin)
                  │            │
              PostgreSQL     Redis ──► Worker (BullMQ, Node, có FFmpeg)
              (Prisma)                    │
                  │                       ├─► Google Gemini / Imagen-class / Veo
                  └──── Cloudflare R2 ◄───┘   (ảnh, video, file ghép)
```
- **web**: Next.js (TypeScript), giao diện + API route + trang quản trị.
- **worker**: tiến trình Node riêng, cùng codebase, xử lý job: lập kịch bản, tạo ảnh, tạo video (gửi Veo rồi thăm dò đến khi xong), ghép phim (FFmpeg), sinh caption.
- **PostgreSQL** qua Prisma; **Redis** cho hàng đợi BullMQ.
- **Cloudflare R2** (tương thích S3) lưu file; tải về bằng URL ký có hạn.
- Cập nhật tiến độ ra giao diện: thăm dò định kỳ (polling) 2–3 giây — đơn giản, đủ dùng. *(đề xuất của mình)*
- Triển khai: Docker Compose (web, worker, postgres, redis, caddy) trên một VPS; script triển khai + sao lưu DB hằng ngày.

## 6. Luồng làm video (theo tool tham khảo)

**Bước 1 — Đầu vào:** tối đa 2 ảnh nhân vật + tối đa 4 ảnh sản phẩm; ô nào không có để trống (cần ít nhất 1 ảnh sản phẩm). Có "Kho nhân vật" để lưu và dùng lại nhân vật *(đề xuất của mình, v1)*.

**Bước 2 — Cấu hình:**
- Kiểu video / mẫu kịch bản: Review sản phẩm, Đập hộp, So sánh trước–sau, Kể chuyện, POV dùng thử (mẫu do admin quản lý).
- Lộ mặt hoặc POV.
- Phong cách hình ảnh: Vlog thực tế, Studio, Ngoài trời, Cinematic…
- Biểu cảm / thần thái: Vui tươi năng lượng, Nhẹ nhàng, Chuyên gia…
- Ý tưởng video (ô văn bản), Tên sản phẩm (dán từ shop).
- Ràng buộc mặc định luôn gửi kèm: giữ nguyên nhân vật, bối cảnh, sản phẩm; không biến dạng.
- Thoại: có/không; vùng miền Bắc / Nam (Sài Gòn) / miền Tây; giọng nam/nữ; tốc độ nói; cách nói **Tự nhiên** (AI tự viết lời theo ý chính) hoặc **Nguyên văn** (đọc đúng lời người dùng nhập).
- Số phân cảnh. Độ dài mỗi cảnh theo giới hạn của model Veo đang dùng (builder kiểm tra; tool tham khảo dùng ~10 giây/cảnh). Tỉ lệ 9:16 mặc định, cho chọn 16:9.
- Trước khi chạy: hiện **ước tính credit** (chế độ Credit) hoặc **ước tính chi phí Google** (chế độ Key riêng).

**Bước 3 — Lập kịch bản:** Gemini trả JSON có cấu trúc: mỗi cảnh gồm mô tả hình, góc máy, hành động, lời thoại, độ dài. Người dùng **sửa được** mô tả và lời thoại từng cảnh trước khi tạo ảnh.

**Bước 4 — Ảnh từng cảnh:** model ảnh của Gemini nhận ảnh nhân vật + sản phẩm làm tham chiếu và mô tả cảnh. Nút "Tạo ảnh tất cả cảnh" và "Tạo lại" từng cảnh; người dùng duyệt từng ảnh.

**Bước 5 — Video từng cảnh:** Veo ảnh → video, dùng ảnh đã duyệt làm khung đầu. Nút "Tạo video tất cả cảnh" và "Tạo lại" từng cảnh. Chạy song song các cảnh trong giới hạn đồng thời.

**Bước 6 — Ghép phim:** FFmpeg nối các cảnh; tùy chọn phụ đề chạy theo lời thoại (cỡ chữ, vị trí), nhạc nền (thư viện nhạc miễn phí bản quyền do admin tải lên, hoặc khách tự tải lên) với âm lượng chỉnh được, tốc độ. Gemini sinh **caption + hashtag**. Kết quả: mp4 + caption để sao chép/tải về; danh sách "Video của tôi".

**Âm thanh / giọng nói — cần thử nghiệm sớm (spike):** Nếu Veo tự sinh tiếng Việt đúng vùng miền, khớp khẩu hình đủ tốt → dùng tiếng của Veo. Nếu không → tạo video không tiếng và lồng giọng bằng Gemini TTS (điều khiển vùng miền, giới tính, tốc độ qua prompt). Builder làm spike này đầu tiên và báo kết quả trước khi chốt luồng âm thanh.

**Phụ đề:** lấy chữ từ kịch bản; thời điểm hiển thị v1 chia theo độ dài lời trong từng cảnh *(đề xuất của mình)*; nếu lệch nhiều, dùng Gemini nhận dạng tiếng có mốc thời gian.

**Nhắc khách:** giao diện nhắc gắn nhãn "nội dung AI" khi đăng TikTok và không dùng mặt người thật khi chưa được phép (ghi trong điều khoản sử dụng).

## 7. Tài khoản, license, chống chia sẻ
- Đăng ký / đăng nhập bằng email + mật khẩu (Auth.js hoặc tự làm phiên đăng nhập); quên mật khẩu qua email.
- **License** = quyền dùng Muse đến ngày hết hạn. Bắt buộc có license còn hạn cho **cả hai chế độ**. *(đề xuất của mình)*
- **Chống chia sẻ:** tối đa 2 phiên đăng nhập cùng lúc mỗi tài khoản; đăng nhập thiết bị thứ 3 sẽ đăng xuất phiên cũ nhất. *(đề xuất của mình, admin chỉnh được số này)*
- Mỗi tài khoản giới hạn số job chạy đồng thời (mặc định 3 cảnh video cùng lúc), có hàng đợi toàn hệ thống để không vượt hạn mức Google của chủ.

## 8. Hai chế độ AI

**Key riêng (BYOK):** khách dán Google AI Studio API key → Muse gọi thử để kiểm tra → mã hóa AES-256-GCM bằng khóa chủ (biến môi trường) rồi lưu; giao diện chỉ hiện 4 ký tự cuối; không ghi key vào log. Không trừ credit. Lỗi hạn mức/quyền từ Google hiển thị rõ cho khách.

**Credit:** dùng key Google của chủ. **Bảng giá credit** do admin cấu hình theo thao tác: lập kịch bản, mỗi ảnh, mỗi giây video, ghép phim. Mỗi tác vụ: **giữ tạm** credit trước khi chạy → **trừ thật** khi thành công → **hoàn lại** tự động khi Google lỗi hoặc từ chối nội dung. "Tạo lại" tính phí như lần mới. Mọi biến động credit ghi vào **sổ cái** (không sửa/xóa), số dư = tổng sổ cái.

Khách chọn chế độ mặc định ở phần Cài đặt (đổi được bất cứ lúc nào). **Chế độ bị khóa theo dự án lúc tạo dự án**: mọi thao tác trong dự án đó (kể cả tạo lại) dùng đúng chế độ ấy; đổi cài đặt chỉ áp dụng cho dự án mới. Muốn đổi chế độ cho dự án cũ thì nhân bản dự án. *(đề xuất của mình — tránh dự án lẫn chi phí, dễ đối soát)*

**Credit và hạn license:** credit **không tự hết hạn**. Khi license hết hạn, credit được **giữ nguyên nhưng tạm khóa**, gia hạn license thì dùng tiếp. *(đề xuất của mình — sổ cái đơn giản; nếu sau này cần credit có hạn thì thêm hạn theo lô)*

**Pool key của chủ:** admin nhập **nhiều key/dự án Google** cho chế độ Credit; worker phân việc theo key còn hạn mức, gặp lỗi hạn mức thì chuyển key khác hoặc xếp hàng chờ. Hàng đợi chia đều giữa người dùng (không để một người chiếm hết). *(đề xuất của mình — hạn mức Veo mỗi key khá thấp)*

## 9. Bán hàng

**Giai đoạn 1 — Mã kích hoạt:** admin tạo **gói** (tên, số ngày license, số credit, giá niêm yết) và sinh mã theo lô (`MUSE-XXXX-XXXX-XXXX`, dùng 1 lần, có hạn nhập). Khách nhập mã → cộng ngày license (cộng dồn) và credit. Admin xuất lô mã ra CSV để bán qua Zalo/đại lý; theo dõi mã đã dùng/chưa dùng, ai dùng.

**Giai đoạn 2 — QR tự động:** khách chọn gói → Muse tạo đơn với nội dung chuyển khoản duy nhất → hiện VietQR → webhook SePay (hoặc Casso) báo tiền về → khớp đơn → kích hoạt tự động. Đơn lệch số tiền chuyển sang admin xử lý tay.

## 10. Trang quản trị (/admin)
- Tổng quan: người dùng mới, doanh thu (theo mã/đơn), credit đã tiêu, **chi phí Google ước tính vs doanh thu credit**.
- Người dùng: tìm, xem license/credit/dự án, cộng/trừ credit thủ công (ghi lý do vào sổ cái), khóa tài khoản.
- Gói, mã kích hoạt, đơn hàng (giai đoạn 2).
- Bảng giá credit, mẫu kịch bản, thư viện nhạc, giới hạn đồng thời, số phiên đăng nhập.
- Cấu hình key Google của chủ (lưu mã hóa).
- Chỉ tài khoản có vai trò admin truy cập được.

## 11. Dữ liệu chính (phác thảo)
User, Session, License (hạn dùng trên User), CreditLedger, ApiKey (mã hóa), Plan, ActivationCode, Order (gđ 2), Character, Project (cấu hình bước 2, chế độ AI), Scene (thứ tự, mô tả, lời thoại, trạng thái/URL ảnh, trạng thái/URL video), Render (thiết lập ghép, URL kết quả, caption, hashtag), Job (loại, trạng thái, lỗi, chi phí), Template, MusicTrack, Setting.

## 12. Lưu trữ
File gốc, ảnh, video cảnh và video ghép lưu trên R2; **tự xóa sau 30 ngày** (thông báo trước trong giao diện) để kiểm soát chi phí *(đề xuất của mình, admin chỉnh được)*. Kho nhân vật giữ đến khi khách xóa.

## 13. Quy mô và nguồn lực (chủ sở hữu đã chốt)
- **Quy mô ra mắt: khoảng 100 khách.** Giả định *(của mình)*: tối đa ~10–20 người tạo video cùng lúc giờ cao điểm. Cần pool vài key Google cho chế độ Credit và xin nâng hạn mức Veo trước khi mở bán; một VPS 4 vCPU / 8 GB RAM đủ cho web + worker + FFmpeg ở quy mô này (tăng worker khi cần).
- **Bản MVP chỉ để chủ sở hữu và vài người dùng thử**, chưa bán.
- **Nhân lực: chủ sở hữu + Claude.** Không có hạn chót cứng → ưu tiên phần lõi chạy được sớm, cắt phần phụ ra khỏi MVP.

## 14. Lộ trình
1. **Spike** (vài ngày): thử Gemini ảnh giữ nhân vật + Veo tiếng Việt theo vùng miền; chốt luồng âm thanh và độ dài cảnh.
2. **MVP — dùng thử nội bộ**: đăng nhập email/mật khẩu (tài khoản tạo sẵn hoặc đăng ký mở), chế độ **Key riêng**, luồng 6 bước, phụ đề, ghép phim, caption/hashtag, "Video của tôi", chạy trên VPS. *Chưa có*: license, credit, mã kích hoạt, kho nhân vật, thư viện nhạc (cho khách tự tải nhạc lên), 16:9, trang quản trị (mẫu kịch bản để trong file cấu hình).
3. **Bán được**: chế độ Credit + sổ cái + pool key, license + mã kích hoạt, chống chia sẻ, trang quản trị (dạng bảng đơn giản), quên mật khẩu qua email, điều khoản sử dụng.
4. **Giai đoạn 2**: QR tự động (SePay/Casso), kho nhân vật, thư viện nhạc, 16:9, tài khoản đại lý.

## 15. Để builder quyết
Cấu trúc thư mục, thư viện UI (gợi ý Tailwind + shadcn/ui), chi tiết schema Prisma, cách thăm dò Veo, tham số FFmpeg, model Google cụ thể (dùng bản mới nhất ổn định, cấu hình được), cách viết prompt cho từng mẫu, kiểm thử.
