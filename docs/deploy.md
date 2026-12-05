# Triển khai Muse lên VPS

Hướng dẫn dựng Muse trên một máy chủ Linux (Ubuntu 24.04) cho khoảng 100 khách.

## 1. Chuẩn bị

| Thứ cần có | Ghi chú |
|---|---|
| VPS 4 vCPU / 8 GB RAM / 80 GB SSD | Ubuntu 24.04, đã cài Docker + Docker Compose (`curl -fsSL https://get.docker.com \| sh`) |
| Tên miền | Trỏ bản ghi A (ví dụ `app.muse.vn`) về IP của VPS |
| Cloudflare R2 | Tạo bucket `muse` và một API token quyền *Object Read & Write* cho bucket đó. Thêm luật CORS (bên dưới) |
| Mô hình Google | ID mô hình chốt từ bước thử nghiệm (`docs/superpowers/spikes/`) |

**CORS cho R2.** Trình duyệt gửi zip mẫu dựng thẳng lên R2, nên bucket phải cho phép địa chỉ của Muse. Vào R2 › bucket `muse` › Settings › CORS Policy và dán đoạn sau, thay `https://app.muse.vn` bằng tên miền thật:

```json
[
  {
    "AllowedOrigins": ["https://app.muse.vn"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Thiếu luật này thì nút **Tải zip mẫu** báo lỗi, dù mọi thứ khác vẫn chạy. Video Claude gửi qua cổng MCP đi bằng `curl`, không cần CORS.

## 2. Cài đặt lần đầu

```bash
sudo mkdir -p /opt/muse && sudo chown $USER /opt/muse
git clone <địa-chỉ-repo> /opt/muse && cd /opt/muse
cp .env.example .env
```

Sửa `/opt/muse/.env`:

```ini
MUSE_DOMAIN=app.muse.vn
POSTGRES_PASSWORD=<mật khẩu dài, ngẫu nhiên>
DATABASE_URL=postgresql://muse:<cùng mật khẩu trên>@postgres:5432/muse

# Tạo bằng: openssl rand -base64 32   (GIỮ KỸ: mất khóa này = mất toàn bộ API key khách đã lưu)
MUSE_MASTER_KEY=
SESSION_SECRET=<openssl rand -hex 32>

S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=muse
S3_ACCESS_KEY_ID=<từ token R2>
S3_SECRET_ACCESS_KEY=<từ token R2>

GEMINI_TEXT_MODEL=...
GEMINI_IMAGE_MODEL=...
VIDEO_MODEL=gemini-omni-1.2-flash   # Gemini Omni (Veo đã bị Google tắt trên Gemini API từ 22/10/2026)
GEMINI_TTS_MODEL=...
AUDIO_MODE=veo        # veo = tiếng nói do mô hình video tự tạo; tts = lồng giọng riêng
SCENE_SECONDS=8       # 3–15 giây (giới hạn của Gemini Omni)
ADMIN_EMAILS=email-cua-anh@gmail.com   # ai được vào Quản trị (Văn phòng 3D, Mẫu dựng, Thuê bao), cách nhau dấu phẩy

# Thuê bao (docs/billing.md)
BANK_CODE=MB                # mã ngân hàng nhận tiền theo VietQR
BANK_ACCOUNT=<số tài khoản>
BANK_HOLDER=<TEN CHU TAI KHOAN>
SEPAY_WEBHOOK_SECRET=<khóa HMAC của webhook SePay>
SEPAY_API_TOKEN=<mã API SePay>   # để worker hỏi lại 10 phút một lần
```

Cài SePay theo [billing.md › Cài đặt bên SePay](billing.md#cài-đặt-bên-sepay): webhook trỏ về `https://app.muse.vn/api/billing/sepay`.

Chạy:

```bash
chmod +x scripts/*.sh
./scripts/deploy.sh
```

Caddy tự xin chứng chỉ HTTPS. Mở `https://app.muse.vn/dang-nhap` để kiểm tra.

## 3. Kiểm tra sau khi lên (bắt buộc lần đầu)

1. `docker compose -f docker-compose.prod.yml logs worker | grep ready` → thấy `[worker] ready`.
2. Đăng ký tài khoản, nhập API key Google ở **Cài đặt**.
3. Làm một video 1 cảnh từ đầu đến cuối.
4. **Bấm "Tải video"**: file tải về phải có tên tiếng Việt đúng dấu (kiểm tra R2 trả đúng tên file — phần này chưa thử được trên máy phát triển).
5. Xem video có phụ đề tiếng Việt đúng dấu.
6. Nếu dùng thư viện mẫu: tải một zip mẫu ở **Quản trị › Mẫu dựng**. Thanh tiến độ chạy hết và hiện "Đã thêm phiên bản …". Đây là lần đầu trình duyệt gửi file thẳng lên R2, nên phần này chưa thử được trên máy phát triển.

7. **Chuyển khoản thật 1 gói 1 tháng** từ một tài khoản ngân hàng khác, bằng một tài khoản Muse thường (không phải quản trị): quét QR ở **Cài đặt › Thuê bao**. Trong vòng một phút trang phải hiện "Đã gia hạn đến …", và giao dịch hiện "Đã khớp" ở **Quản trị › Thuê bao**. Nếu nó nằm ở "Cần xem tay", xem lại tiền tố `MUSE` trong SePay. Log worker có `[billing]` nếu chưa đặt `SEPAY_API_TOKEN`.
8. Nếu trước đây dùng `LIBRARY_EMAILS`, tặng họ 30 ngày một lần (xem billing.md):
   `docker compose -f docker-compose.prod.yml exec -e LIBRARY_EMAILS=a@x.vn,b@y.vn web npx tsx scripts/billing-gift-library-emails.ts`
   (trong image không có file `.env`, nên không dùng `npm run billing:gift-library-emails` ở đây).

## 4. Sao lưu cơ sở dữ liệu

```bash
crontab -e
# thêm dòng:
30 3 * * * /opt/muse/scripts/backup-db.sh >> /opt/muse/backups/backup.log 2>&1
```

Bản sao lưu nằm ở `/opt/muse/backups/`, giữ 14 ngày. Nên chép định kỳ ra nơi khác (ví dụ một bucket R2 riêng).
Sao lưu thêm file `.env` (đặc biệt `MUSE_MASTER_KEY`) ở nơi an toàn, tách khỏi VPS.

Khôi phục:

```bash
gunzip -c backups/muse-YYYY-MM-DD.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U muse muse
```

## 5. Cập nhật phiên bản mới

```bash
cd /opt/muse && ./scripts/deploy.sh
```

Script tự kéo code mới, build lại, chạy migration rồi khởi động lại.

## 6. Xem log, xử lý sự cố

```bash
docker compose -f docker-compose.prod.yml logs -f web      # giao diện, API
docker compose -f docker-compose.prod.yml logs -f worker   # tạo kịch bản, ảnh, video, ghép phim
```

- Video kẹt ở "Đang tạo" quá 15 phút → worker tự báo lỗi. Nếu worker bị khởi động lại giữa chừng, việc đang chạy có thể kẹt ở "Đang tạo": khách bấm "Tạo lại" sau khi trạng thái chuyển lỗi, hoặc báo cho quản trị.
- Ảnh/video tự xóa sau 30 ngày không chỉnh sửa (chạy lúc 03:00 hằng ngày).
