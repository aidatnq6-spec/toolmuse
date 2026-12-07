# Muse Runner (máy dựng)

Runner là một tiến trình Node chạy trên **máy dựng**: máy có Claude Code, các skill dựng video và (tùy mẫu) DaVinci Resolve. Nó báo cho Muse danh sách mẫu, nhận việc dựng, chạy Claude Code với skill tương ứng rồi gửi video MP4 về Muse để duyệt. Runner chỉ nói chuyện với Muse qua HTTP, không cần cơ sở dữ liệu hay S3.

> **Cảnh báo.** Runner chạy Claude Code với `--permission-mode bypassPermissions`: Claude được tự chạy lệnh, đọc và ghi file mà không hỏi. Chỉ chạy Runner trên máy của chính bạn, với skill bạn tin, và chỉ nối nó với Muse của chính bạn.

## 1. Cài skill

Mỗi mẫu là một skill của Claude Code, nằm trong `~/.claude/skills/<tên-skill>/` (trên Windows: `C:\Users\<bạn>\.claude\skills\`).

- Skill dạng zip: giải nén sao cho **mỗi skill là một thư mục** chứa `SKILL.md` ngay bên trong, ví dụ `~/.claude/skills/concept-02-lam-phat-long/SKILL.md`.
- Nếu thư mục có `concept.json`, Muse lấy tên, mô tả, nhãn, thứ tự và câu lệnh mở đầu từ đó; `"enabled": false` thì không hiện. Không có `concept.json` thì Muse đọc phần đầu `SKILL.md`.
- Chạy phần kiểm máy mà `SKILL.md` của skill yêu cầu (Python, thư viện, key) trước lần dựng đầu tiên.

Runner quét lại thư mục skill mỗi 30 giây, nên skill mới hiện trong Muse mà không cần khởi động lại.

## 2. Nối máy dựng với Muse

1. Trong Muse, vào **Cài đặt › Máy dựng**, bấm **Tạo mã kết nối**. Mã chỉ hiện một lần.
2. Trên máy dựng, thêm vào file `.env` ở thư mục Muse:
   ```
   MUSE_RUNNER_TOKEN=mr_...
   ```
3. Chạy `npm run runner` (hoặc mở Muse bằng lối tắt trên desktop: launcher tự bật Runner khi `.env` có `MUSE_RUNNER_TOKEN`).
4. Trong vòng 30 giây, Cài đặt › Máy dựng hiện **Sẵn sàng** cùng danh sách mẫu. Bỏ tick **Hiện** để ẩn mẫu khỏi Tạo Video.

Tạo mã mới sẽ làm máy đang dùng mã cũ mất kết nối. Không dán mã vào chat, log hay commit.

## 3. Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `MUSE_RUNNER_TOKEN` | (bắt buộc) | Mã kết nối từ Cài đặt › Máy dựng |
| `MUSE_URL` | `http://localhost:3100` | Địa chỉ Muse |
| `SKILLS_DIR` | `~/.claude/skills` | Thư mục skill |
| `RUNNER_WORK_DIR` | `~/muse-runner` | Mỗi việc dựng có thư mục riêng `<RUNNER_WORK_DIR>/<mã việc>` |
| `CLAUDE_BIN` | `claude` | Lệnh Claude Code. Trên Windows Runner tự tìm `claude.exe` sau `claude.cmd`; nếu không tìm được, đặt đường dẫn tới `claude.exe` |
| `RUNNER_MAX_MINUTES` | `120` | Quá thời gian này thì dừng việc dựng và báo lỗi |
| `RUNNER_NAME` | tên máy | Tên hiện trong Cài đặt › Máy dựng |

## 4. Một việc dựng chạy thế nào

- Runner nhận từng việc một. Claude Code được chạy với câu lệnh mở đầu của mẫu cộng thư mục cảnh quay / kịch bản / ghi chú người dùng nhập; câu lệnh đi qua stdin, không qua shell.
- Khi nhận việc, Muse gửi kèm `build.brand` trong payload của `/api/runner/claim`: thương hiệu của dự án (`ten`, `mau_chinh`, `mau_nhan`, `mau_chu`, `font_tieu_de`, `font_noi_dung`, `logo`, link tải hết hạn sau 1 giờ) hoặc `null` nếu dự án không dùng thương hiệu. Runner thêm khối thương hiệu vào cuối câu lệnh mở đầu để skill dùng làm gợi ý (màu, font, logo). Muse cũ không gửi trường này.
- Skill in `MUSE_STEP: <bước>` để Muse hiện bước đang làm; nhật ký hiện 30 dòng cuối trên trang dự án.
- Khi xong, skill ghi `muse-result.json` trong thư mục việc: `{"video": "<đường dẫn MP4>"}` hoặc `{"error": "<lý do>"}`. Runner gửi video (tối đa 2 GB) về Muse; video ở trạng thái **Chờ duyệt**.
- Bấm **Dừng việc dựng** trên trang dự án: Runner dừng Claude và các tiến trình con trong vòng vài giây.
- Runner tắt giữa chừng: lần bật sau, việc đang dở thành **Dựng lỗi** ("Máy dựng khởi động lại giữa chừng, vui lòng gửi lại").

## 5. Xem log

- Bật bằng launcher: `storage-dev/logs/runner.log` (và `runner.err.log` cho lỗi).
- Bật bằng `npm run runner`: log in thẳng ra cửa sổ.

Log ghi việc nào bắt đầu, kết thúc ra sao và lỗi kết nối; không bao giờ ghi mã kết nối.
