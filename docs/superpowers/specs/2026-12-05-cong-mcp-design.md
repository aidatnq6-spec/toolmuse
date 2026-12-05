# Cổng MCP và thư viện mẫu dựng (phần 1/3)

Ngày: 05/12/2026 · Trạng thái: chờ duyệt bản viết · Xây trên: `2026-12-05-mau-dung-design.md` (Build, Render chờ duyệt, Runner)

## Ý định
Chủ hệ thống muốn bán Muse theo thuê bao, khoảng 99.000đ/tháng, mục tiêu 1.000 người dùng mỗi tháng. Khách làm video trên máy bàn hoặc laptop của họ, trong ứng dụng Claude Code bản desktop, và tự trả phí Claude và Google Flow. Thứ khách mua là **dựng video theo các mẫu dựng (skill) chủ hệ thống đã tải lên Muse**. Khách cũng có thể tải skill riêng lên, và chỉ họ dùng được skill đó.

Phần 1 làm cho việc này chạy được, trước mắt cho chính chủ hệ thống: đang trò chuyện trong Claude Code thì nói "dựng video theo mẫu X từ thư mục Y". Claude nối vào Muse qua cổng MCP, lấy mẫu, dựng trên máy đang chạy Claude, báo tiến độ, rồi gửi video về Muse ở trạng thái *Chờ duyệt*.

Thứ tự chủ hệ thống đã duyệt: **(1) cổng MCP + thư viện mẫu** → (2) thu phí thuê bao → (3) đưa lên VPS cho 1.000 người. Phần 1 phải được thiết kế sẵn cho nhiều người dùng, để phần 2 và 3 chỉ cần gắn thêm vào.

## Mục tiêu phần 1
- **Thư viện mẫu trên Muse:**
  - *Mẫu chung* do quản trị viên (`ADMIN_EMAILS`) tải lên, mọi người dùng đều thấy.
  - *Mẫu riêng* do một người dùng tải lên, chỉ người đó thấy.
  - Mẫu tải lên dạng zip. Mỗi lần tải là một **phiên bản** mới, không sửa đè. Có bật/tắt từng mẫu.
- **Cổng MCP** tại `/api/mcp` (HTTP), đăng nhập bằng **mã kết nối Claude** riêng của từng người. Cài đặt › Kết nối Claude tạo mã và hiện sẵn lệnh để dán vào Claude Code.
- **Việc dựng đi qua MCP** dùng lại bảng `Build`, trang tiến độ, `Render` chờ duyệt, "Cần xử lý" và hộp duyệt.
- **Video gửi thẳng lên kho lưu trữ** (S3/R2) bằng link ký sẵn, không đi qua máy chủ Muse. Việc này giải luôn giới hạn 20 MB của Caddy và chuyện tốn RAM mà phần trước còn để lại.
- **Mỗi mẫu ghi "máy cần gì".** Claude kiểm máy trước khi dựng và báo ngay cái còn thiếu.
- Chạy thật trên máy này: tải một mẫu lên, dựng qua Claude Code, video về Muse.

## Không làm trong phần 1
- Thu phí, gói thuê bao, khóa tài khoản hết hạn: thuộc phần 2. Phần 1 chỉ chừa một chỗ duy nhất `canUseLibrary(user)` (xem "Ai được dùng").
- VPS, tên miền, giới hạn dung lượng mỗi người: thuộc phần 3.
- Runner lấy mẫu từ thư viện Muse. Runner vẫn quét skill trên máy như hiện nay.
- Sửa nội dung skill ngay trên Muse.
- Chống sao chép mẫu (DRM). Không làm được vì mẫu phải nằm trên máy khách mới chạy được.
- Claude Desktop hoặc claude.ai nối vào bằng OAuth. Khách dùng Claude Code, chỉ cần mã kết nối.

## Thất bại nếu
- Một người thấy, tải được hay dựng được bằng **mẫu riêng của người khác**, hoặc nhìn thấy việc dựng, video của người khác qua MCP.
- Mã kết nối bị lộ trong log, trong nội dung trả cho Claude, hay trên giao diện sau lần hiện đầu.
- Video hoặc zip lớn đi xuyên qua máy chủ Muse.
- Khách tắt Claude giữa chừng làm việc dựng kẹt mãi ở "Đang dựng", không dừng được, không xóa được dự án.
- Claude dựng bằng một bản mẫu khác với bản Muse ghi là đã dùng.
- Zip độc hại (đường dẫn `../`, quá lớn) ghi được ra ngoài chỗ giải nén hoặc làm sập máy chủ.

## Các cách đã cân nhắc
1. **(Chủ hệ thống chọn) Tải mẫu về lúc dựng.** Claude gọi `bat_dau_dung`, Muse trả link tải bộ mẫu của đúng phiên bản. Claude giải nén vào `~/muse-mau/<mã mẫu>/<phiên bản>/`, đã có sẵn thì dùng lại. Sau đó Claude đọc SKILL.md và dựng. Mẫu luôn mới, mẫu chung và mẫu riêng đi cùng một đường, Muse biết video nào dựng bằng bản nào, hết hạn thuê bao thì không lấy được mẫu mới. Cái giá: mẫu không thành lệnh `/tên-mẫu` có sẵn trong Claude Code, người dùng nói bằng lời.
2. Cài mẫu vào `~/.claude/skills` của khách qua lệnh đồng bộ. Dùng như skill bình thường, nhưng bản cũ nằm lại trên máy, danh sách skill của khách bị lẫn, Muse không biết bản nào đã dùng, hết hạn thì mẫu vẫn còn.
3. Biến Muse thành chợ plugin của Claude Code. Chợ plugin dựa trên kho git, khó tách mẫu riêng cho từng người và khó khóa khi hết hạn.

## Quyết định thiết kế (của Claude)

**Ai được dùng (chủ hệ thống chọn)**
- `canUseLibrary(user)` trả `true` cho quản trị viên và cho các email trong biến môi trường mới `LIBRARY_EMAILS` (danh sách cách nhau bằng dấu phẩy, không phân biệt hoa thường, giống `ADMIN_EMAILS`).
- Người khác: các trang Cài đặt › Kết nối Claude, Cài đặt › Mẫu của tôi và phần "Mẫu trên Muse" ở Tạo Video hiện "Sắp ra mắt". API tải mẫu lên và tạo mã trả 403. Cổng MCP từ chối mã của họ, và cũng không tạo được mã.
- Phần 2 thay danh sách email bằng kiểm tra thuê bao, ở đúng một chỗ này.

**Mẫu và phiên bản**
- Bảng `Template` gồm: `id`, `slug`, `ownerUserId` (null là mẫu chung), `enabled`, phiên bản hiện dùng. Bảng `TemplateVersion` gồm: `version`, khóa zip trên kho, `sha256`, kích thước, thông tin đọc từ skill, ngày tải. `slug` là duy nhất trong mỗi phạm vi (chung, hoặc riêng của một người). Mẫu riêng trùng `slug` với mẫu chung thì vẫn được, MCP hiện cả hai và ghi rõ "của bạn".
- **Phiên bản đang dùng:** tải lên thành công là bản đó thành bản đang dùng. Quản trị viên (mẫu chung) hoặc chủ mẫu (mẫu riêng) có thể chọn lại một bản cũ để quay lui. Bật/tắt áp cho cả mẫu, không áp cho từng bản. Version thấp hơn bản hiện tại vẫn nhận, kèm cảnh báo. Giữ zip mọi phiên bản, không tự xóa. `bat_dau_dung` luôn đưa bản đang dùng.
- **Chạy đúng bản đã ghi:** zip giải nén vào cache không phải skill đã cài, nên `/tên-skill` ở đầu câu lệnh mở đầu không dùng được. Trên máy đã cài skill trùng tên, lệnh đó còn chạy nhầm bản khác. Muse bỏ lệnh `/…` ở đầu câu lệnh mở đầu và thay bằng "Làm theo `<thư mục cache>/SKILL.md`". Lời dặn nói rõ: không dùng skill cùng tên đã cài trong `~/.claude/skills`, và tải lại nếu `sha256` không khớp. Muse không đòi Claude chứng minh, vì Claude có báo sai thì Muse cũng không kiểm được.
- Thông tin mẫu đọc bằng `templateFromSkill()` có sẵn. `concept.json` có thể thêm `requirements` (mảng chuỗi, ví dụ "Card NVIDIA", "Python 3.11 + numpy, opencv-python", "Font Montserrat"). Không có thì để trống.
- `version` lấy từ `concept.json`. Không có thì lấy ngày giờ tải lên. Tải lên trùng một version đã có thì bị từ chối ("Phiên bản này đã có, hãy tăng version").
- **Kiểm zip khi tải lên:**
  - Tối đa 200 MB, tối đa 2.000 file.
  - Không có đường dẫn tuyệt đối hay `..`.
  - Phải có `SKILL.md` ở gốc, hoặc trong đúng một thư mục con duy nhất (zip của khóa học có dạng này).
  - Đọc được thông tin hợp lệ theo `TemplateInfoSchema`.
- Zip được lưu nguyên khối trên kho, không giải nén trên máy chủ, chỉ đọc mục lục và hai file thông tin.
- Tải lên cũng dùng link ký sẵn: trình duyệt PUT thẳng lên kho, rồi gọi một API "xác nhận" để Muse đọc và kiểm zip.

**Cổng MCP**
- Dùng `@modelcontextprotocol/sdk`, kiểu Streamable HTTP, không giữ phiên, trong một route Next ở `/api/mcp`.
- Đăng nhập bằng `Authorization: Bearer mc_…`: 32 byte ngẫu nhiên, chỉ lưu sha256, mỗi người một mã, tạo mã mới thì mã cũ hết hiệu lực. Dùng lại cách của `runner-auth`, nhưng là loại mã riêng.
- Cài đặt › Kết nối Claude hiện lệnh để sao chép:
  ```
  claude mcp add --transport http muse <địa chỉ Muse>/api/mcp --header "Authorization: Bearer <mã>"
  ```
- **Các công cụ** (tên không dấu, mô tả tiếng Việt):

  | Công cụ | Việc làm |
  |---|---|
  | `danh_sach_mau` | Các mẫu đang bật mà người dùng được dùng: mã, tên, mô tả, loại đầu vào, phiên bản, "máy cần", "chung" hoặc "của bạn" |
  | `bat_dau_dung(mau, thu_muc?, kich_ban?, ghi_chu?)` | Tạo dự án và `Build` (đang chạy, nguồn `mcp`, ghi phiên bản). Trả mã việc, link tải zip (hết hạn sau 1 giờ), `sha256`, thư mục cache đề xuất, câu lệnh mở đầu của mẫu và hướng dẫn làm tiếp |
  | `bao_tien_do(viec, buoc?, nhat_ky?)` | Như API progress của Runner. Trả `{dung: true}` nếu người dùng đã bấm Dừng trên web |
  | `lay_link_gui_video(viec, kich_thuoc)` | Link PUT ký sẵn, tối đa 2 GB, chỉ cho MP4 |
  | `xac_nhan_video(viec)` | Muse kiểm tra file đã lên kho (HEAD, đúng kích thước). Tạo `Render` *Chờ duyệt*, việc chuyển sang xong, trả link trang dự án |
  | `bao_loi(viec, ly_do)` | Việc chuyển sang lỗi, kèm lý do |

- **Lời dặn của máy chủ MCP** (instructions) và mô tả công cụ chỉ Claude làm theo thứ tự: kiểm "máy cần" trước, tải zip, so `sha256`, giải nén vào cache, đọc SKILL.md, làm theo câu lệnh mở đầu với đầu vào của người dùng, gọi `bao_tien_do` sau mỗi bước lớn, xong thì lấy link gửi video, PUT file, rồi xác nhận. Khác với Runner, ở đây có người dùng ngồi trò chuyện, nên Claude được hỏi lại người dùng khi thiếu thông tin.
- Mọi công cụ lọc theo người dùng của mã. Việc của người khác hoặc không tồn tại thì trả cùng một lỗi "Không tìm thấy việc dựng".
- `canUseLibrary(user)` được gọi ở `danh_sach_mau` và `bat_dau_dung`. Phần 2 sẽ thay bằng kiểm tra thuê bao.

**Việc dựng qua MCP**
- `Build` thêm `source` ("runner" | "mcp"), `templateVersion`, `lastReportAt`. `runnerId` để trống với việc MCP.
- Không có tim đập (heartbeat): việc MCP im lặng quá **30 phút** thì hiện "Claude mất liên lạc", và bấm Dừng thì kết thúc ngay. Việc MCP chạy quá **6 giờ** thì tiến trình phục hồi 5 phút/lần của worker đánh lỗi. Như vậy không việc nào kẹt mãi.
- Bấm Dừng trên web với việc MCP thì việc chuyển sang *Đã dừng* ngay: không có tiến trình nào để Muse tắt. Lần `bao_tien_do` kế tiếp trả `{dung: true}`, và mọi lời gọi sau đó trả "việc đã kết thúc", để Claude ngừng.
- Mọi kết thúc không ra video đều đưa dự án về nháp (`releaseProjects`). Xóa dự án vẫn bị từ chối khi việc đang chạy, như phần trước.

**Giao diện**
- **Quản trị › Mẫu dựng** (chỉ quản trị viên): tải zip mẫu chung, danh sách mẫu và các phiên bản, bật/tắt. Có một dòng nhắc: "Chỉ tải lên mẫu bạn có quyền bán".
- **Cài đặt › Mẫu của tôi**: tải zip mẫu riêng, danh sách, bật/tắt, xóa. Xóa thì xóa luôn các zip; việc dựng đã có vẫn giữ.
- **Cài đặt › Kết nối Claude**: tạo mã, lệnh sao chép, lần dùng gần nhất.
- **Tạo Video › Mẫu dựng**: thêm phần "Mẫu trên Muse". Mỗi mẫu có nút "Sao chép câu lệnh cho Claude Code", ví dụ `Dựng video theo mẫu "Concept 02" của Muse từ thư mục: `. Phần gửi cho máy dựng (Runner) giữ nguyên.
- Trang dự án của việc MCP dùng lại `BuildView`. Thay chữ "Máy dựng" bằng "Claude" ở các câu trạng thái.

## Ràng buộc
- Toàn bộ chữ cho người dùng và thông báo lỗi bằng tiếng Việt, kể cả lỗi trả cho Claude qua MCP.
- Không bao giờ ghi mã kết nối vào log, vào nhật ký việc dựng hay vào câu trả lời của công cụ.
- Link ký sẵn để tải hoặc gửi video hết hạn trong tối đa 1 giờ và chỉ dùng được cho đúng một khóa.
- Dev dùng s3rver hoặc MinIO, và phải chạy được PUT ký sẵn. Kiểm điều này sớm.

## Để người làm quyết
Câu chữ phụ, bố cục các trang quản lý mẫu, cách hiện danh sách phiên bản, thư mục cache mặc định khi Claude không đọc được `~`.
