# Thu phí thuê bao (phần 2/3)

Ngày: 05/12/2026 · Trạng thái: chờ duyệt bản viết · Xây trên: `2026-12-05-cong-mcp-design.md` (thư viện mẫu, cổng MCP, `canUseLibrary`)

## Ý định
Chủ hệ thống bán Muse theo thuê bao, mục tiêu 1.000 người dùng hoạt động mỗi tháng. Khách tự trả phí Claude và Google Flow. Thứ khách mua là quyền dùng thư viện mẫu dựng và cổng MCP:
- dựng video theo mọi mẫu chung chủ hệ thống tải lên;
- tải skill riêng lên để chỉ mình dùng.

Phần 1 khóa tất cả những thứ này sau một chỗ duy nhất, `canUseLibrary(user)`, với danh sách `LIBRARY_EMAILS`. Phần 2 thay danh sách đó bằng **thuê bao còn hạn**, và thêm cách thu tiền mà khách Việt quen: **chuyển khoản QR, Muse tự đối soát qua SePay**.

## Mục tiêu
- **Các gói thuê bao.** Giá do chủ hệ thống chốt:

  | Gói | Giá | Số ngày |
  |---|---|---|
  | 1 tháng | 99.000đ | 30 |
  | 3 tháng | 279.000đ | 90 |
  | 12 tháng | 990.000đ | 365 |

  Quản trị sửa được giá và bật/tắt từng gói, không cần sửa code.
- **Dùng thử 7 ngày.** Mỗi tài khoản một lần. Khách bấm nút để bắt đầu, không cần trả tiền.
- **Thanh toán bằng chuyển khoản QR.**
  - Mỗi đơn có mã nội dung riêng (`MUSE` + 6 ký tự) và số tiền đúng bằng giá gói.
  - SePay báo giao dịch về Muse qua webhook có ký HMAC. Muse khớp mã và số tiền, rồi tự gia hạn.
  - Worker hỏi API giao dịch của SePay mỗi 10 phút để bù những giao dịch webhook bị lỡ.
- **Gia hạn cộng nối tiếp.** Mua khi còn hạn (kể cả đang dùng thử) thì số ngày được cộng thêm vào ngày hết hạn hiện tại, không mất ngày nào.
- **Nhắc hạn trong Muse.** Từ 3 ngày trước khi hết hạn, Muse hiện một dòng báo ở thanh trên, kèm nút Gia hạn.
- **Hàng "cần xem tay" cho quản trị.** Gồm giao dịch không khớp: thiếu tiền, dư tiền, sai hoặc thiếu mã. Quản trị gán giao dịch vào một đơn hoặc tài khoản để gia hạn, hoặc đánh dấu đã hoàn tiền/bỏ qua.
- **Quản trị tặng ngày** cho một email. Dùng cho người dùng thử nội bộ, thay cho `LIBRARY_EMAILS`.

## Không làm trong phần 2
- Tự trừ tiền định kỳ, thanh toán thẻ, VNPay hay MoMo.
- Gửi email: nhắc hạn, hóa đơn, xác minh tài khoản. Muse chưa có hệ thống gửi email; đây là hạng mục riêng.
- Hóa đơn điện tử và kê khai thuế.
- Mã giảm giá, giới thiệu bạn bè, gói gia đình hay nhóm.
- Chặn một người tạo nhiều tài khoản để dùng thử nhiều lần (xem "Dùng thử").
- Hoàn tiền tự động. Hoàn tiền do chủ hệ thống tự chuyển khoản, Muse chỉ ghi lại.
- Khóa phần làm video bằng Google trong Studio. Phần đó vẫn mở như hiện nay.
- VPS và tên miền: thuộc phần 3. Webhook chỉ chạy thật khi Muse có địa chỉ công khai.

## Thất bại nếu
- **Một giao dịch được cộng ngày hai lần.** Ví dụ webhook gửi lại, hoặc webhook và lượt hỏi định kỳ cùng thấy một giao dịch.
- **Khách đã chuyển đúng mã và đúng tiền mà không được gia hạn**, và không có gì báo cho quản trị.
- **Người ngoài giả webhook để tự gia hạn**: chữ ký sai, thiếu chữ ký, hoặc gửi lại một yêu cầu cũ.
- **Khóa bí mật SePay hay mã API lộ** trong log, trong giao diện, hoặc trong nội dung trả về.
- **Khách hết hạn mà vẫn dựng mới được qua MCP**, hoặc còn hạn mà bị chặn.
- **Việc đang dựng dở bị cắt ngang** vì thuê bao hết hạn giữa chừng.
- **Mẫu riêng hay video đã dựng bị xóa** khi thuê bao hết hạn.

## Các cách đã cân nhắc
Cách thu tiền (chủ hệ thống chọn **chuyển khoản QR, tự đối soát**):
- *Cổng PayOS*: có trang thanh toán sẵn, nhưng phải đăng ký thêm một tài khoản cổng.
- *VNPay/MoMo có thẻ*: thường cần đăng ký kinh doanh và phí cao hơn. Ở Việt Nam, tự trừ tiền hàng tháng vẫn ít phổ biến.

Cách nhận giao dịch (chủ hệ thống chọn **cách 2**):
1. *Chỉ dùng webhook*: đơn giản nhất. Nhưng nếu Muse sập quá 33 phút (giới hạn gửi lại của SePay) thì giao dịch bị lỡ và phải xử lý tay.
2. **(Đã chọn) Webhook, kèm worker hỏi API SePay mỗi 10 phút.** Cả hai đường cùng đi vào một hàm xử lý, dựa trên `id` giao dịch nên không cộng ngày hai lần. Khách thấy gia hạn ngay; khi Muse vừa sập dậy thì chậm nhất khoảng 10 phút.
3. *Chỉ hỏi định kỳ*: không cần địa chỉ công khai. Nhưng khách phải chờ tới khoảng 1 phút, và tài liệu không nói SePay giới hạn số lần gọi API ra sao.

Dịch vụ đọc biến động số dư: **SePay** (đề xuất của Claude). Webhook ký HMAC-SHA256, mỗi giao dịch có `id` riêng, có API liệt kê giao dịch, có dịch vụ tạo ảnh QR. Mã được viết sau một lớp chuyển đổi nhỏ (xem "Nguồn giao dịch"), để sau này đổi sang Casso dễ dàng.

**Chi phí cần biết trước:** gói miễn phí của SePay có 50 giao dịch/tháng; vượt mức vẫn chạy nhưng bị tính thêm. Với 1.000 khách cần gói trả phí, từ khoảng 120.000đ/tháng theo bảng giá SePay tại thời điểm viết.

## Thiết kế

### Quyền dùng
`canUseLibrary` đổi thành `libraryAccess(user)`. Hàm này bất đồng bộ, đọc cơ sở dữ liệu, và trả về:

```
{ allowed: boolean, kind: "admin" | "trial" | "paid" | "gift" | "expired" | "none", until: Date | null, canUploadPrivate: boolean }
```

- **Quản trị** (`ADMIN_EMAILS`) luôn được dùng và tải mẫu riêng, không cần thuê bao.
- **`allowed`** đúng khi còn hạn: `until > now`.
- **`kind`** là `paid` hoặc `gift` khi người dùng có một khoản `paid` hoặc `gift` chưa kết thúc, kể cả khi khoản đó bắt đầu sau ngày hết dùng thử. Nếu không, `kind` là `trial`, `expired` hoặc `none`.
- **`canUploadPrivate`** đúng với quản trị, `paid` và `gift`. Sai với `trial`, và sai khi đã hết hạn.
- *Quyết định của Claude.* Người đang dùng thử mà trả tiền thì có ngay quyền của người trả tiền, kể cả tải mẫu riêng. Số ngày đã mua vẫn được cộng sau ngày hết dùng thử, nên không mất ngày nào.

Mọi chỗ đang gọi `canUseLibrary` chuyển sang hàm mới: trang Cài đặt, các API thư viện, `/api/library/usable`, `/api/mcp-key` và `userFromMcpToken`. Các trang server đọc hàm này một lần cho mỗi lần tải trang.

`LIBRARY_EMAILS` bị bỏ khỏi `env.ts` và `.env.example`. Người đang thử không bị khóa đột ngột nhờ một script chạy một lần, `npm run billing:gift-library-emails`:
- đọc `LIBRARY_EMAILS` hiện có trong `.env`;
- tặng 30 ngày (`gift`, `grantedBy = "LIBRARY_EMAILS"`) cho mỗi email đã có tài khoản và chưa được tặng theo cách này;
- in ra các email chưa có tài khoản để chủ hệ thống tặng tay sau.

Chạy lại script không tặng thêm lần nữa. *Quyết định của Claude.* Migration SQL không đọc được `.env`, và một khoản tặng cần gắn với một tài khoản có thật.

### Hết hạn và cổng MCP
Khi hết hạn:
- Mẫu riêng, mã kết nối, dự án và video được giữ nguyên, không xóa gì.
- **`bat_dau_dung`** báo: "Thuê bao Muse đã hết hạn. Gia hạn tại <MUSE_PUBLIC_URL>/cai-dat#thue-bao".
- **`danh_sach_mau`** vẫn trả danh sách, kèm dòng báo hết hạn, để Claude giải thích được cho người dùng.
- **Việc dựng đang chạy vẫn đi tiếp đến cuối:** `bao_tien_do`, `lay_link_gui_video`, `xac_nhan_video` và `bao_loi` vẫn dùng được cho các việc dựng đã bắt đầu.

Vì vậy cổng MCP không còn chặn ở bước xác thực khi hết hạn. Mã kết nối hợp lệ thì vào được; quyền được kiểm trong từng công cụ. Riêng người dùng đã bị xóa thì vẫn bị chặn ở xác thực.

Ở giao diện, người hết hạn:
- vẫn thấy và xóa được mẫu riêng của mình, nhưng không tải bản mới;
- vẫn thấy mục "Mẫu trên Muse", nhưng thay câu lệnh sao chép bằng nút Gia hạn.

### Dữ liệu (Prisma)
- **`Plan`**: `{ id, code ("1m" | "3m" | "12m"), name, priceVnd Int, days Int, enabled Boolean, sort Int }`. Migration tạo sẵn ba gói theo bảng giá ở trên.
- **`Order`**: `{ id, userId, planId, code String @unique, amountVnd Int, days Int, status ("pending" | "paid" | "expired" | "cancelled"), createdAt, expiresAt, paidAt?, paymentId? }`.
  - `amountVnd` và `days` được chép từ gói lúc tạo đơn, nên đổi giá sau đó không ảnh hưởng đơn cũ.
  - `code` là `MUSE` + 6 ký tự từ bộ 32 ký tự dễ đọc (bỏ 0/O, 1/I/L), không trùng với đơn khác.
- **`Payment`** (một giao dịch ngân hàng nhận được):
  - Trường: `{ id, provider ("sepay"), providerTxId String, amountVnd Int, content String, code String?, bankRef String?, txAt DateTime, receivedAt, via ("webhook" | "poll" | "manual"), status ("matched" | "review" | "ignored" | "refunded"), orderId?, note? }`.
  - Ràng buộc `@@unique([provider, providerTxId])`: đây là chỗ chống cộng ngày hai lần.
- **`Entitlement`** (một khoản thời gian được dùng):
  - Trường: `{ id, userId, kind ("trial" | "paid" | "gift"), startsAt, endsAt, orderId? @unique, paymentId?, grantedBy?, createdAt }`.
  - Ngày hết hạn của một người là `max(endsAt)` trong các khoản của họ.
  - Gia hạn thêm một khoản mới: `startsAt = max(now, ngày hết hạn hiện tại)`, `endsAt = startsAt + days`.
  - Mỗi người chỉ có tối đa một khoản `trial`. Ràng buộc này nằm trong cơ sở dữ liệu: một partial unique index trên `userId` với điều kiện `kind = 'trial'`.
- `User` có thêm các quan hệ: `orders`, `entitlements`.

### Đơn và mã QR
- Người dùng tạo đơn bằng **`POST /api/billing/orders { plan: "1m" | "3m" | "12m" }`**.
  - Mỗi người tối đa 3 đơn `pending` cùng lúc. Đơn cũ nhất bị hủy nếu vượt.
  - Đơn hết hạn sau 24 giờ.
  - Muse trả về:

    ```
    { orderId, code, amountVnd, qrUrl, bank: { name, account, holder }, expiresAt }
    ```

- `qrUrl` là ảnh VietQR theo trang "Tạo QR code VietQR động" của SePay (`docs.sepay.vn/tao-qr-code-vietqr-dong.html`). Trang đó ghi máy chủ ảnh là `vietqr.app`; `qr.sepay.vn` chỉ là trang tạo QR bằng tay. Người làm mở thử ảnh với tài khoản thật trước khi xong. `BANK_CODE` phải là một giá trị `code`, `bin` hoặc `short_name` trong `vietqr.app/banks.json`.

  ```
  https://vietqr.app/img?acc=<BANK_ACCOUNT>&bank=<BANK_CODE>&amount=<amountVnd>&des=<code>&template=compact
  ```

  Nội dung chuyển khoản chỉ là `code`.
- Trang Cài đặt › Thuê bao hỏi lại **`GET /api/billing/orders/<id>`** mỗi 5 giây khi đang mở một đơn. Đơn chuyển `paid` thì trang hiện "Đã gia hạn đến …".

### Nguồn giao dịch (SePay)
Webhook và lượt hỏi định kỳ đều đổi giao dịch về một dạng chung, rồi gọi cùng một hàm:

```
recordPayment({ provider, providerTxId, amountVnd, content, code, bankRef, txAt, via })
```

Chỉ giao dịch tiền vào được xử lý (`transferType = "in"` hoặc `amount_in > 0`).

**Webhook: `POST /api/billing/sepay`.**
- Xác thực bằng **HMAC-SHA256** theo tài liệu SePay:
  - header `X-SePay-Signature: sha256=<hex>`, tính bằng `HMAC_SHA256(SEPAY_WEBHOOK_SECRET, "<X-SePay-Timestamp>.<raw body>")`;
  - so chữ ký bằng phép so sánh thời gian hằng (`timingSafeEqual`), trên đúng chuỗi body thô nhận được;
  - từ chối với 401 khi chữ ký sai hoặc thiếu.
  - *Quyết định của Claude.* **Không giới hạn thời điểm ký.** Tài liệu SePay không nói lần gửi lại có ký lại hay không. Nếu giới hạn 300 giây, các lần gửi lại muộn (tới 33 phút) có thể bị chặn nhầm. Gửi lại đúng một yêu cầu thật cũng vô hại, vì `recordPayment` dựa trên `id` giao dịch nên không cộng ngày hai lần.
  - Người làm phải kiểm lại cách ký với trang "Xác thực" của SePay. Tài liệu ghi 4 cách: API Key, HMAC-SHA256, OAuth 2.0 và không xác thực; Muse chọn HMAC-SHA256.
- Hợp lệ thì gọi `recordPayment` (kể cả khi giao dịch đã có), rồi trả 200 với `{"success": true}`.
- Lỗi của Muse, ví dụ không ghi được vào cơ sở dữ liệu, thì trả 500. Phải bật tùy chọn "Tự động gửi lại khi server trả lỗi" của SePay.

**Hỏi định kỳ: việc `muse.billing-poll` của worker, chạy mỗi 10 phút.**
- Gọi `GET https://my.sepay.vn/userapi/transactions/list?account_number=<BANK_ACCOUNT>&since_id=<id lớn nhất đã thấy>`, với mã API SePay (`SEPAY_API_TOKEN`).
- `id lớn nhất đã thấy` lưu trong một bảng nhỏ `BillingCursor { provider @id, lastTxId }`.
- Chưa cấu hình `SEPAY_API_TOKEN` thì bỏ qua việc này, và ghi một dòng log cảnh báo lúc worker khởi động.
- Ghi chú cho người làm: tài liệu đọc được chưa nói rõ cách xác thực của API này. Theo quy ước chung của SePay là header `Authorization: Bearer <token>`. Phải kiểm lại với trang "Tạo API Token" của SePay trước khi viết.

**Ánh xạ trường** (theo tài liệu SePay; thời gian là giờ Việt Nam, không ghi múi giờ, nên đọc theo `Asia/Ho_Chi_Minh`):

| `recordPayment` | Webhook | API `transactions/list` |
|---|---|---|
| `providerTxId` | `id` (số) | `id` (chuỗi) |
| `amountVnd` | `transferAmount` khi `transferType = "in"` | `amount_in` (chuỗi số) |
| `content` | `content` | `transaction_content` |
| `code` | `code` | `code` |
| `bankRef` | `referenceCode` | `reference_number` |
| `txAt` | `transactionDate` | `transaction_date` |

Hai đường đều dùng `id` giao dịch của SePay, và tài liệu ghi id này không đổi khi gửi lại. Đó là khóa chống ghi trùng.

Để phòng trường hợp hai đường trả id khác nhau, `recordPayment` kiểm thêm một lớp: nếu đã có `Payment` cùng `bankRef` (khác rỗng), cùng số tiền và cùng `txAt`, thì coi là trùng và không xử lý lại. Ngoài ra, test và lần thử thật đầu tiên phải so id của một giao dịch ở cả hai đường. *Quyết định của Claude.*

**`recordPayment` khớp giao dịch:**
1. **Ghi `Payment`.** Ghi đè lên chính nó thì không làm gì thêm (`P2002` → trả về giao dịch đã có).
2. **Tìm mã.** Lấy `code` từ SePay. Nếu trống, tìm mẫu `MUSE[A-Z2-9]{6}` trong `content`, không phân biệt hoa thường; ngân hàng hay chèn dấu cách hoặc gạch, nên bỏ chúng trước khi tìm.
3. **Tìm đơn theo mã:**
   - không có đơn → `review` ("Không tìm thấy mã đơn");
   - đơn đã `paid` → `review` ("Đơn đã thanh toán, có thể chuyển hai lần");
   - `amountVnd` khác số tiền của đơn → `review` ("Chuyển thiếu" hoặc "Chuyển dư").
4. **Khớp:** trong một transaction:
   - đơn chuyển `paid`;
   - thêm `Entitlement` `paid`;
   - `Payment` chuyển `matched`.

   Đơn đã quá 24 giờ hoặc đã bị hủy vẫn được nhận nếu đúng mã và đúng tiền. Hạn 24 giờ chỉ để ẩn mã QR cũ, không để từ chối tiền của khách.

### Dùng thử
- Gọi **`POST /api/billing/trial`**: tạo khoản `trial` 7 ngày nếu người dùng chưa từng có.
- Không cho dùng thử khi đang còn hạn `paid` hoặc `gift`.
- Đã dùng thử rồi thì trả 409 "Bạn đã dùng thử rồi".
- Một người tạo nhiều tài khoản vẫn dùng thử lại được. Chấp nhận điều này vì:
  - khách tự trả tiền Claude và Google Flow;
  - khi dùng thử không tải được mẫu riêng, nên không làm đầy kho;
  - Muse chưa gửi được email để xác minh.

### Giao diện
**Cài đặt › Thuê bao** (`id="thue-bao"`, đặt trên cùng):

```
┌ Thuê bao Muse ───────────────────────────────┐
│ Trạng thái: Còn hạn đến 05/01/2027 (31 ngày) │
│ [1 tháng 99.000đ] [3 tháng 279.000đ]         │
│ [12 tháng 990.000đ]  [Dùng thử 7 ngày]       │
│                                              │
│ [ QR ]  Ngân hàng: …  STK: …  Chủ TK: …      │
│         Số tiền: 99.000đ                     │
│         Nội dung: MUSE7K3QX9  (bắt buộc)     │
│         Đơn hết hạn sau 24 giờ               │
│ Đang chờ chuyển khoản… (trang tự cập nhật)   │
│                                              │
│ Lịch sử: 05/12 · 1 tháng · 99.000đ · Đã nhận │
└──────────────────────────────────────────────┘
```

- **Trạng thái** hiện một trong các dòng: "Dùng thử đến …", "Còn hạn đến …", "Hết hạn từ …", "Chưa đăng ký".
- **Nút "Dùng thử 7 ngày"** chỉ hiện khi người dùng chưa từng dùng thử.
- **Thanh trên:** hiện "Thuê bao còn N ngày, gia hạn" khi còn từ 3 ngày trở xuống. Người chưa có thuê bao không thấy dòng này.
- **"Sắp ra mắt" được thay** bằng thẻ "Dùng mẫu dựng trong Claude Code: 99.000đ/tháng, dùng thử 7 ngày" kèm nút tới `#thue-bao`.

**Quản trị › Thuê bao** (`/quan-tri/thue-bao`, chỉ quản trị):
- **Các gói:** sửa giá, số ngày, bật/tắt. Giá phải lớn hơn 0; hai gói đang bật không được trùng giá.
- **Cần xem tay:** các `Payment` ở trạng thái `review`, kèm số tiền, nội dung chuyển khoản, thời gian và lý do. Với mỗi giao dịch, quản trị có thể:
  - "Gán cho email…": nhập email; nếu người đó có đơn `pending` (hoặc đơn khớp mã trong nội dung), quản trị chọn đơn đó, nếu không thì chọn gói hoặc nhập số ngày.
    - Chọn đơn: đơn chuyển `paid`, giao dịch chuyển `matched` với `orderId`, khoản `paid` mới có `orderId` và `paymentId`. Dùng cho trường hợp khách chuyển thiếu hoặc dư mà quản trị vẫn chấp nhận.
    - Chọn gói hoặc nhập số ngày: thêm khoản `paid` gắn `paymentId`, giao dịch chuyển `matched`.
    - *Quyết định của Claude.*
  - "Đã hoàn tiền";
  - "Bỏ qua".
- **Tặng ngày:** nhập email và số ngày (1–3650) → thêm `Entitlement` `gift`, ghi lại người tặng. Email chưa có tài khoản thì báo "Email này chưa đăng ký"; Muse không giữ khoản tặng chờ cho email chưa đăng ký (*quyết định của Claude*).
- **Danh sách gần đây:** 50 đơn mới nhất và 50 giao dịch mới nhất.
- Thanh bên thêm mục quản trị "Thuê bao", kèm số giao dịch đang chờ xem tay.

### Biến môi trường
| Biến | Ý nghĩa |
|---|---|
| `BANK_CODE` | Mã ngân hàng theo danh sách `vietqr.app/banks.json`, ví dụ `MB`, `VCB`. |
| `BANK_ACCOUNT` | Số tài khoản nhận tiền (tài khoản đã nối với SePay). |
| `BANK_HOLDER` | Tên chủ tài khoản hiện cho khách. |
| `SEPAY_WEBHOOK_SECRET` | Khóa HMAC của webhook SePay. Không bao giờ in ra hay ghi log. |
| `SEPAY_API_TOKEN` | Tùy chọn. Mã API để hỏi giao dịch định kỳ; thiếu thì chỉ dùng webhook. |

Thiếu `BANK_*` thì các nút mua bị ẩn, và trang Thuê bao báo "Chưa cấu hình thanh toán". Dùng thử vẫn hoạt động.

### Cài đặt bên SePay (đưa vào `docs/billing.md`)
1. Nối tài khoản ngân hàng nhận tiền vào SePay.
2. Ở Cấu hình chung › Cấu trúc mã thanh toán, thêm tiền tố `MUSE` với 6 ký tự.
3. Tạo webhook:
   - URL: `https://<muse>/api/billing/sepay`
   - xác thực: HMAC-SHA256
   - chỉ tiền vào
   - bật "Tự động gửi lại khi server trả lỗi"
4. Tạo mã API, nếu dùng việc hỏi định kỳ.
5. Thử thật: chuyển khoản một gói 1 tháng từ tài khoản khác.

### Thử khi phát triển
- **`npm run billing:fake-webhook -- <code> <amount>`** ký và gửi một webhook giả tới `localhost:3100`, dùng `SEPAY_WEBHOOK_SECRET` trong `.env`.
- Việc hỏi định kỳ được test bằng một client SePay giả, truyền vào hàm. Test không bao giờ gọi SePay thật.

## Phần để người làm quyết
- Cách khóa để hai lần gia hạn cùng lúc không làm mất ngày. Gợi ý: transaction khóa hàng `User` bằng `SELECT … FOR UPDATE` trước khi tính `startsAt`.
- Chia nhỏ `editableTemplate`, để người hết hạn vẫn xóa được mẫu riêng của mình.
- Tên file và cách chia module (gợi ý: `src/lib/billing/`).
- Cách làm trang hỏi lại trạng thái đơn.
- Chữ trên giao diện, miễn là ngắn và rõ.
- Định dạng ngày giờ: theo cách các trang khác của Muse đang dùng.
