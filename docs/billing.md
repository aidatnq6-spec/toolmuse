# Thuê bao và thanh toán

Thư viện mẫu dựng và cổng MCP cần thuê bao. Khách chuyển khoản theo mã QR, Muse tự đối soát qua SePay và tự gia hạn.

- **Gói:** 1 tháng 99.000đ, 3 tháng 279.000đ, 12 tháng 990.000đ. Sửa giá, số ngày, bật/tắt ở **Quản trị › Thuê bao**. Hai gói đang bật không được trùng giá.
- **Dùng thử:** 7 ngày, mỗi tài khoản một lần. Đang dùng thử thì dùng được mẫu chung nhưng chưa tải được mẫu riêng.
- **Gia hạn nối tiếp:** gói mới cộng sau ngày hết hạn hiện tại, kể cả khi đang dùng thử.
- **Hết hạn:** vẫn xem và xóa mẫu riêng, vẫn kết nối Claude, nhưng không bắt đầu dựng mới. Video đang dựng dở vẫn gửi về được.
- **Nhắc hạn:** 3 ngày cuối, mọi trang hiện một dải "Thuê bao còn N ngày · Gia hạn".

## Cách tiền đi

1. Khách bấm một gói ở **Cài đặt › Thuê bao**. Muse tạo đơn có mã riêng dạng `MUSEXXXXXX`, hiện QR kèm số tiền và nội dung, hạn 24 giờ.
2. Khách chuyển khoản. SePay đọc biến động số dư và gửi webhook về `/api/billing/sepay`.
3. Muse tìm mã đơn trong nội dung. Đúng số tiền thì đơn thành "đã trả" và khách được cộng ngày. Trang của khách tự cập nhật trong vòng 5 giây.
4. Nếu webhook bị lỡ, worker hỏi SePay 10 phút một lần (khi có `SEPAY_API_TOKEN`). Mỗi giao dịch chỉ được tính một lần, dù đến từ webhook hay từ lần hỏi.

Đơn đã quá 24 giờ hoặc đã bị hủy vẫn được nhận nếu đúng số tiền: khách đã trả tiền thật.

## Cài đặt bên SePay

1. Nối tài khoản ngân hàng nhận tiền vào SePay.
2. Ở **Cấu hình chung › Cấu trúc mã thanh toán**, thêm tiền tố `MUSE` với 6 ký tự.
3. Tạo webhook:
   - URL: `https://<muse>/api/billing/sepay`
   - xác thực: HMAC-SHA256. Chép khóa bí mật vào `SEPAY_WEBHOOK_SECRET`.
   - chỉ tiền vào
   - bật "Tự động gửi lại khi server trả lỗi"
4. Tạo mã API, nếu dùng việc hỏi định kỳ. Chép vào `SEPAY_API_TOKEN`.
5. Thử thật: chuyển khoản một gói 1 tháng từ tài khoản khác (xem [deploy.md](deploy.md), mục kiểm tra).

Nếu muốn chặn theo IP ở Caddy hoặc tường lửa, SePay gửi webhook từ các IPv4 sau (theo tài liệu SePay lúc viết; kiểm tra lại trên docs.sepay.vn trước khi bật):
`172.236.138.20`, `172.233.83.68`, `171.244.35.2`, `151.158.108.68`, `151.158.109.79`, `103.255.238.139`, `45.57.137.67`.
Không bắt buộc: chữ ký HMAC đã chặn webhook giả.

**Chi phí:** gói miễn phí của SePay có 50 giao dịch/tháng. Quá mức đó cần nâng gói SePay; xem bảng giá trên sepay.vn.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `BANK_CODE` | Mã ngân hàng nhận tiền theo VietQR, ví dụ `MB`, `VCB`, `TCB`. |
| `BANK_ACCOUNT` | Số tài khoản nhận tiền (chỉ chữ và số). |
| `BANK_HOLDER` | Tên chủ tài khoản, in hoa không dấu, hiện cho khách đối chiếu. |
| `SEPAY_WEBHOOK_SECRET` | Khóa HMAC của webhook SePay. Trống thì `/api/billing/sepay` trả 503. |
| `SEPAY_API_TOKEN` | Mã API SePay cho việc hỏi 10 phút một lần. Trống thì chỉ dùng webhook. |

Thiếu một trong ba biến `BANK_*` thì trang Thuê bao hiện "Chưa cấu hình thanh toán" thay cho các nút mua. Đừng commit các khóa; đừng dán chúng vào chat hay log.

## Thử khi phát triển

Không cần SePay hay địa chỉ công khai. Đặt các biến trên trong `.env` (giá trị giả được), chạy `npm run dev`, tạo đơn ở Cài đặt rồi:

```bash
npm run billing:fake-webhook -- <MÃ ĐƠN> <SỐ TIỀN> [MÃ GIAO DỊCH]
# ví dụ: npm run billing:fake-webhook -- MUSEAB23CD 99000 1001
```

Lệnh ký webhook bằng `SEPAY_WEBHOOK_SECRET` và gửi tới `MUSE_PUBLIC_URL` (mặc định `http://localhost:3100`). Gửi lại cùng mã giao dịch thì không cộng thêm ngày. Gửi số tiền khác giá đơn để thử hàng "cần xem tay".

## Giao dịch cần xem tay

**Quản trị › Thuê bao › Cần xem tay** liệt kê các khoản Muse không tự khớp được, kèm lý do; số trên menu là số khoản đang chờ.

| Lý do | Nên làm |
|---|---|
| Không tìm thấy mã đơn | Khách ghi sai hoặc thiếu nội dung. Tìm khách theo tên, số tiền, giờ chuyển; nhập email và chọn gói rồi bấm **Cộng ngày**. |
| Chuyển thiếu | Hỏi khách chuyển nốt, hoặc vẫn cộng ngày nếu chấp nhận. Nếu hoàn tiền, chuyển trả rồi bấm **Đã hoàn tiền**. |
| Chuyển dư | Cộng ngày theo gói phù hợp, hoàn phần dư nếu cần. |
| Đơn đã thanh toán, có thể chuyển hai lần | Hoàn tiền, hoặc cộng thêm một gói nếu khách muốn. |

Khoản không liên quan đến Muse (tiền vào tài khoản vì việc khác) thì bấm **Bỏ qua**. Mỗi khoản chỉ xử lý được một lần.

**Tặng ngày** cho đối tác hoặc bù cho khách: nhập email đã đăng ký và số ngày (1–3650).

## Chuyển từ `LIBRARY_EMAILS`

Phần 1 dùng danh sách `LIBRARY_EMAILS`; nay biến này không còn tác dụng. Tặng 30 ngày một lần cho những người trong danh sách cũ:

```bash
LIBRARY_EMAILS=a@x.vn,b@y.vn npm run billing:gift-library-emails
```

Lệnh in ba danh sách: đã tặng, đã tặng từ trước (bỏ qua), chưa có tài khoản. Chạy lại an toàn.
