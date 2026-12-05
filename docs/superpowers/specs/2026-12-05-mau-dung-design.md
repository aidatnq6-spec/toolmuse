# Mẫu dựng: Muse giao việc, máy dựng chạy skill

Ngày: 05/12/2026 · Trạng thái: đã duyệt phác thảo · Phác thảo giao diện: https://claude.ai/artifact/Vp378uTZSQtp2bWXyKyM37 (hàng "Mẫu dựng")

## Ý định
Chủ hệ thống có các skill Claude Code dựng video theo mẫu đã duyệt: concept-01/02/10, podcast-dang-tu, video-ai-animation-dang-01/02/03, bai-giang-abm. Các skill này dựng từ cảnh quay thật hoặc vẽ hoạt hình trên máy Windows (DaVinci Resolve, Python + NVENC, Remotion, key ElevenLabs/Vbee ở `E:\API`). Pipeline của Muse (Gemini → ảnh → clip → ffmpeg) không làm lại được các skill này. Chủ hệ thống muốn chọn mẫu ngay trong Muse, đưa nguyên liệu, rồi nhận video về để duyệt như mọi video khác.

## Mục tiêu đợt 1
- Muse hiện thẻ nguồn **Mẫu dựng** ở trang Tạo Video. Thẻ mở danh sách mẫu do máy dựng báo lên. Mỗi mẫu có tên, mô tả, nhãn và cần gì.
- Có hai loại mẫu. **Từ cảnh quay**: nhập đường dẫn thư mục trên máy dựng, kèm kịch bản và ghi chú nếu có. **Từ kịch bản**: nhập kịch bản hoặc chủ đề, kèm ghi chú.
- Bấm "Gửi máy dựng" sẽ tạo một dự án và một **việc dựng** đang chờ.
- **Muse Runner** là một chương trình chạy trên máy dựng. Nó lấy việc, chạy `claude -p "<starter_prompt> …"` với skill giữ nguyên, báo bước đang làm và nhật ký, rồi tải MP4 lên.
- Video trả về thành một bản ghép (`Render`) ở trạng thái *Chờ duyệt*. Trang Dự án, trang Video, "Cần xử lý" và duyệt/yêu cầu sửa đều dùng lại phần có sẵn.
- Trang dự án của việc dựng hiện trạng thái, bước, nhật ký, nút Dừng, video và hộp duyệt.
- Cài đặt › Máy dựng: tạo mã kết nối, xem máy có online không (Claude Code, card đồ họa, Resolve đang mở), xem danh sách mẫu và bật/tắt từng mẫu.
- Chạy thật concept-02 từ đầu đến cuối trên máy này.

## Không làm trong đợt 1
- "Cần sửa → dựng v2" (dựng lại theo góp ý). Đợt 1 dùng hộp duyệt có sẵn. Muốn dựng lại thì tạo việc mới.
- Kiểm thư mục trước khi gửi (số video, dung lượng). Runner tự báo lỗi nếu thư mục thiếu hoặc rỗng.
- Thanh tiến độ phần trăm, bảng kiểm 24 khung hiện trong Muse, chip trạng thái máy dựng ở thanh trên cùng.
- Kiểm key Vbee/ElevenLabs của từng mẫu. Skill tự báo lỗi khi thiếu key.
- Nhiều máy dựng cho một tài khoản, phân quyền mẫu cho khách hàng, bán mẫu.
- Việc dựng lỗi chưa hiện trong "Cần xử lý" hay Văn phòng 3D.

## Thất bại nếu
- Runner nhận việc của tài khoản khác, hoặc mã kết nối bị lộ trong log hay trên giao diện sau lần hiện đầu tiên.
- Việc dựng treo mãi ở "Đang dựng" khi Runner chết hay máy khởi động lại.
- Skill dừng giữa chừng để hỏi lại, vì chạy tự động thì không có ai trả lời.
- Xóa dự án trong lúc máy đang dựng làm Runner báo lỗi khó hiểu.

## Các cách đã cân nhắc
1. **(Chủ hệ thống chọn) Runner gọi Muse qua HTTP, mã kết nối riêng cho từng tài khoản.** Chạy được khi Muse ở trên máy này, và vẫn đúng khi Muse lên VPS và mỗi khách có máy dựng riêng.
2. Đưa việc dựng vào hàng đợi pg-boss của worker. Làm nhanh hơn, nhưng gắn chặt với máy chạy worker, phải sửa lại khi thương mại. Cơ chế phục hồi job hiện tại cũng sẽ hủy nhầm các việc dựng chạy lâu.
3. Nhập DNA của skill thành lời nhắn cho Gemini. Không ra được nét riêng của từng mẫu.

## Quyết định thiết kế (của Claude)
- **Danh mục mẫu do Runner quét và báo lên.** Skill nằm trên máy dựng, không nằm trên máy chủ. Mỗi skill có `concept.json` thì đọc `id`, `name`, `subtitle`, `badge`, `version`, `order`, `starter_prompt`. Có `"enabled": false` thì bỏ qua. Skill chỉ có `SKILL.md` thì lấy `name` và `description` trong frontmatter, câu lệnh là `/<name>`.
- **Loại đầu vào:** `starter_prompt` chứa "thư mục" thì là *từ cảnh quay*, còn lại là *từ kịch bản*. **Cần Resolve:** `badge` có "Resolve" mà không có "Standalone".
- **Kết quả trả về:** Runner thêm vào cuối câu lệnh một đoạn hướng dẫn cố định. Đoạn này bắt skill không hỏi lại, in `MUSE_STEP: …` sau mỗi bước lớn, và khi xong ghi `muse-result.json` (`{"video": …}` hoặc `{"error": …}`) vào thư mục việc.
- **Quyền của Claude:** Runner chạy `claude` với `--permission-mode bypassPermissions`, vì skill cần chạy Python, ffmpeg và Resolve. Runner chỉ được chạy trên máy của chính chủ tài khoản. Lưu ý này phải ghi trong tài liệu.
- **Không treo:** mỗi việc có giới hạn thời gian (mặc định 120 phút). Runner khởi động lại thì các việc nó đang chạy dở bị đánh lỗi. Runner im lặng quá 5 phút thì Muse hiện "Máy dựng mất kết nối".
- **Dừng:** người dùng bấm Dừng thì việc đang chờ bị hủy ngay. Việc đang chạy được đánh dấu chờ dừng, Runner thấy ở lần báo tiến độ kế tiếp thì tắt Claude.
- Xóa dự án bị từ chối khi còn việc dựng đang chờ hoặc đang chạy, giống quy tắc job hiện có.

## Để người làm quyết
Câu chữ phụ, màu nhãn trạng thái, số dòng nhật ký hiện trên trang (mặc định 30 dòng cuối).
