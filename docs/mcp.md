# Cổng MCP và thư viện mẫu dựng

Muse giữ một **thư viện mẫu dựng**. Mỗi mẫu là một skill Claude Code đóng gói zip. Người dùng nối **Claude Code của họ** vào Muse qua cổng MCP `/api/mcp`. Từ đó, chỉ cần nói với Claude "dựng video theo mẫu … từ thư mục …":

1. Claude lấy mẫu từ Muse, tải zip về máy rồi dựng ngay trên máy người dùng.
2. Claude báo tiến độ lên Muse.
3. Claude gửi file MP4 về Muse để duyệt.

Chi phí Claude và Google Flow do người dùng tự trả bằng tài khoản của họ.

Khác với [Runner](runner.md): Runner chạy trên máy dựng của chủ hệ thống và tự nhận việc. Với cổng MCP, chính Claude của người dùng làm việc, trong phiên chat của họ.

## Ai được dùng

Quản trị (`ADMIN_EMAILS`) và người có thuê bao còn hạn (xem [billing.md](billing.md)):

- **dùng thử 7 ngày:** dùng mẫu chung, chưa tải được mẫu riêng;
- **gói trả tiền hoặc được tặng:** dùng đủ, kể cả mẫu riêng;
- **hết hạn:** vẫn kết nối, xem danh sách (kèm `het_han`) và xóa mẫu riêng, nhưng `bat_dau_dung` từ chối với lời nhắc gia hạn. Video đang dựng dở vẫn gửi về được;
- **chưa đăng ký:** Cài đặt hiện thẻ giá và link tới Thuê bao; không tạo được mã kết nối.

| Biến | Ý nghĩa |
|---|---|
| `MUSE_PUBLIC_URL` | Địa chỉ công khai của Muse, ví dụ `https://muse.example.vn`. Dùng để ghi địa chỉ `/api/mcp` trong lệnh kết nối và `du_an_url`. Không đặt thì lấy theo địa chỉ của request. |

## Nối Claude Code

1. Trong Muse, vào **Cài đặt › Kết nối Claude** và bấm **Tạo mã kết nối**. Muse hiện một lệnh dạng sau, **chỉ một lần**:
   ```
   claude mcp add --scope user --transport http muse https://<muse>/api/mcp --header "Authorization: Bearer mc_..."
   ```
   `--scope user` cho Claude Code thấy Muse ở mọi thư mục. Thiếu nó, Muse chỉ có khi mở Claude Code đúng thư mục đã chạy lệnh.
2. Mở PowerShell hoặc Terminal và dán lệnh. Nếu đã kết nối bằng mã cũ, chạy `claude mcp remove muse --scope user` trước, vì tên `muse` đã có thì lệnh thêm sẽ báo lỗi. Chạy `claude mcp list` để kiểm tra: dòng `muse` phải báo đã kết nối. Sau đó mở lại Claude Code.
3. Nói với Claude: *Dựng video theo mẫu "…" của Muse từ thư mục: D:\…*. Trang **Tạo Video › Mẫu dựng** có sẵn câu này cho từng mẫu, kèm nút "Sao chép câu lệnh".

Mỗi người có một mã. Tạo mã mới làm Claude đang dùng mã cũ mất kết nối. Muse chỉ lưu sha256 của mã. Đừng dán mã vào chat, log hay commit.

## Sáu công cụ

| Công cụ | Việc |
|---|---|
| `danh_sach_mau` | Các mẫu dùng được: mẫu chung đang bật và mẫu riêng của mình, kèm phiên bản, đầu vào và "máy cần". |
| `bat_dau_dung` | Tạo dự án và việc dựng. Đối số `thuong_hieu` (tùy chọn): tên hoặc id thương hiệu của người dùng; bỏ trống = thương hiệu mặc định, `"khong"` = không dùng thương hiệu; không tìm thấy thì báo "Không tìm thấy thương hiệu". Trả về link tải zip (sha256, link hết hạn sau vài phút), `thu_muc_cache` = `~/muse-mau/<slug>/<version>`, `lenh_mo_dau`, `may_can`, `buoc_tiep`, và `thuong_hieu` (tên, màu chính/nhấn/chữ, link font tiêu đề và nội dung, link logo; `null` nếu không dùng thương hiệu). Khi có `thuong_hieu`, `lenh_mo_dau` đã kèm khối thương hiệu. |
| `bao_tien_do` | Báo bước hiện tại và nhật ký. Nếu nhận `dung: true` thì người dùng đã bấm dừng trên Muse, Claude phải dừng lại. |
| `lay_link_gui_video` | Link PUT để gửi file MP4, tối đa 2 GB. |
| `xac_nhan_video` | Muse kiểm file đã lên kho, tạo bản dựng ở trạng thái "Chờ duyệt", việc dựng chuyển sang xong. |
| `bao_loi` | Việc dựng lỗi, kèm lý do ngắn hiện trên trang dự án. |

Hướng dẫn cho Claude, gồm 8 bước làm theo thứ tự, nằm trong `INSTRUCTIONS` của `src/lib/mcp/server.ts`.

Một việc dựng qua MCP bị coi là mất liên lạc khi Claude không báo gì trong 30 phút. Quá 6 giờ thì worker đánh dấu việc đó là lỗi. Người dùng bấm dừng trên Muse thì việc kết thúc ngay.

## Tải mẫu lên

- **Mẫu chung** (mọi người được dùng): quản trị vào **Quản trị › Mẫu dựng**.
- **Mẫu riêng** (chỉ người tải lên dùng): vào **Cài đặt › Mẫu của tôi**.

Cách tải:

1. Bấm **Tải zip mẫu** và chọn file zip. Trình duyệt gửi zip thẳng lên kho.
2. Muse kiểm zip:
   - tối đa 200 MB và 2000 file;
   - không có đường dẫn tuyệt đối hay `..`;
   - phải có `SKILL.md`; `SKILL.md` nông nhất quyết định thư mục gốc.
3. Muse đọc thông tin mẫu từ `concept.json`. Không có file đó thì đọc phần đầu `SKILL.md`.

`concept.json` có thể thêm danh sách `requirements`: tối đa 20 dòng, mỗi dòng tối đa 200 ký tự. Danh sách này hiện là "máy cần" và Claude kiểm máy theo nó trước khi dựng. Ví dụ:

```json
{ "requirements": ["Card NVIDIA", "Python 3.11 + numpy, opencv-python", "Font Montserrat"] }
```

**Phiên bản.** Phiên bản lấy từ `version` trong `concept.json`.

- Tải lại cùng phiên bản thì bị từ chối ("hãy tăng version").
- Tải lên thành công thì bản đó thành bản đang dùng. Bản thấp hơn bản hiện tại vẫn được nhận, kèm cảnh báo.
- Muse giữ zip của mọi phiên bản.
- Muốn quay lui thì chọn bản cũ ở ô phiên bản.
- Bỏ tick **Bật** thì mẫu biến khỏi danh sách của Claude.
- Mẫu riêng xóa được, kèm toàn bộ zip của nó. Mẫu chung thì chỉ tắt được.

Máy người dùng giữ bản tải về trong `~/muse-mau/<slug>/<version>`. Bản mới có thư mục mới, nên không lẫn với bản cũ.

## Lưu ý

- **Chỉ tải lên mẫu bạn có quyền bán hoặc chia sẻ.** Skill mua hoặc được tặng trong khóa học thường không cho phép phân phối lại.
- **Không chống sao chép được.** Zip được tải về và giải nén trên máy người dùng, nên ai dùng mẫu cũng đọc và chép được nội dung. Đừng đưa vào mẫu thứ bạn không muốn lộ, như key, mật khẩu hay dữ liệu khách.
- Mẫu chạy bằng Claude Code trên máy người dùng, với quyền mà họ cho Claude. Muse không chạy mã của mẫu trên máy chủ.
