# Dự án từ ý tưởng — thiết kế

Ngày: 04/12/2026 · Nhánh: `feat/du-an-tu-y-tuong`

## 1. Ý định và lý do

Chủ hệ thống làm video ngắn đăng TikTok và Facebook để kiếm tiền từ lượt xem và từ hoa hồng affiliate (gắn link bán hàng của người khác). Nhiều video không xoay quanh một sản phẩm cụ thể: chỉ là một khoảnh khắc cuốn hút (ví dụ "cô gái 20 tuổi xinh đẹp dắt con mèo đi dạo trên bãi biển"). Có video thì khéo cài một món hàng affiliate vào câu chuyện.

Hiện Muse được thiết kế cho video bán hàng:
- lập kịch bản bắt buộc có ít nhất 1 ảnh sản phẩm (`checkInputs`);
- cấu hình bắt buộc có tên sản phẩm (`productName` min 1);
- prompt ảnh, prompt video, prompt Flow và caption đều chèn câu "Sản phẩm: …".

Muốn làm một video chỉ từ ý tưởng thì người dùng không có đường nào.

Chủ hệ thống muốn **tiết kiệm chi phí**: ảnh và video làm trong Google Flow bằng gói AI Pro của họ (thủ công, hoặc nhờ Claude in Chrome thao tác trên trình duyệt của chính họ). Muse **không tự điều khiển Flow** (quyết định trước đó: rủi ro khoá tài khoản, vi phạm điều khoản). Kịch bản và caption vẫn do Muse gọi Gemini Flash qua API, chi phí khoảng 0,001 USD mỗi lần; người dùng đã chọn cách này.

## 2. Mục tiêu

1. Từ trang Dự án, người dùng gõ **một câu ý tưởng** và bấm tạo. Muse tạo dự án và chạy lập kịch bản ngay, không cần tải ảnh nào.
2. **Sản phẩm thành tuỳ chọn** ở mọi dự án:
   - Không có sản phẩm: mọi prompt và caption không nhắc sản phẩm.
   - Có sản phẩm (video affiliate): kịch bản cài món hàng tự nhiên vào câu chuyện, caption có lời kêu gọi kiểu "link ở giỏ hàng/bio".
3. **Nhân vật đồng nhất giữa các cảnh khi không có ảnh tham chiếu.** Kịch bản phải mô tả cố định nhân vật, trang phục và bối cảnh. Mô tả này được chèn vào mọi prompt ảnh và video.
4. **Làm ảnh cảnh bằng Flow**, ngang hàng với cách làm clip hiện có:
   - mỗi cảnh có nút chép **prompt ảnh Flow**;
   - có nút **chép tất cả prompt** của dự án (ảnh hoặc video);
   - có nút **tải nhiều ảnh lên một lần**, khớp ảnh vào cảnh theo thứ tự tên file (giống `assignClipsToScenes`).
5. Sau khi có ảnh và clip, dự án đi tiếp quy trình Muse như bình thường: ghép phim, phụ đề, nhạc, logo, duyệt, caption, văn phòng 3D.

## 3. Không làm (non-goals)

- Muse **không** đăng nhập hay điều khiển Google Flow, không lưu mật khẩu Google.
- Không thêm "loại dự án" riêng. Đây vẫn là dự án thường, chỉ là sản phẩm thành tuỳ chọn.
- Không đổi cách tạo ảnh và video qua API (Gemini, OpenRouter). Dự án ý tưởng vẫn **có thể** dùng nút tạo ảnh/video qua API như cũ nếu người dùng muốn.
- Không tự đăng lên TikTok hay Facebook.
- Không tự gắn link affiliate. Người dùng tự gắn khi đăng.

## 4. Điều không được xảy ra (anti-goals)

- **Dự án bán hàng hiện có thay đổi hành vi.** Dự án có tên sản phẩm phải cho kịch bản, prompt và caption như trước (so khớp bằng test).
- **Prompt hoặc caption có chữ "Sản phẩm:" để trống** hoặc nhắc một sản phẩm không tồn tại khi dự án không có sản phẩm.
- **Video ý tưởng mang giọng quảng cáo lộ liễu**: đó là video lấy view, quảng cáo lộ sẽ làm hỏng mục đích.
- **Kịch bản chèn chữ hay phụ đề vào hình** (Muse đã cấm sẵn, phải giữ).

## 5. Ràng buộc

- Mọi chữ người dùng thấy đều bằng tiếng Việt.
- Cấu hình dự án đi qua `ProjectConfigSchema` và `upgradeConfig`. Cấu hình cũ (có `productName`) phải tiếp tục hợp lệ.
- `MEDIA_MODE`:
  - `google` và `mock`: kịch bản và caption gọi Gemini, phải chạy được với dự án ý tưởng.
  - `offline`: kịch bản lấy theo mẫu trong `src/lib/project/offline.ts`, hiện dựa trên `productName`. Phải có mẫu cho dự án không có sản phẩm để chạy được không cần key.
- Lập kịch bản vẫn cần Google API key (`requireApiKey`), trừ khi `MEDIA_MODE=offline` như hiện tại.
- Test chạy với Postgres thật, không gọi Google. Client Gemini được giả lập như các test hiện có.

## 6. Hướng làm đã chọn

**Đã cân nhắc:**
- **(Đã chọn) Sản phẩm thành tuỳ chọn trong dự án hiện có, thêm lối tạo "Từ ý tưởng".** Dùng lại toàn bộ quy trình. Video affiliate là dải liền từ thuần nội dung tới có cài sản phẩm, nên một kiểu dự án linh hoạt hợp hơn hai kiểu tách rời. Đổi lại phải sửa các chỗ đang ngầm hiểu "luôn có sản phẩm".
- **Loại dự án "Ý tưởng" riêng** có cấu hình, form và mẫu riêng. Tách bạch nhưng sinh ra hai nhánh song song, sửa quy trình phải sửa hai nơi. Video affiliate có món hàng không rõ thuộc loại nào. Không chọn.
- **Điền "tên sản phẩm giả"** cho dự án ý tưởng. Nhanh nhưng prompt vẫn ra giọng quảng cáo, đi ngược mục đích. Loại.

## 7. Thiết kế

### 7.0 "Có sản phẩm" nghĩa là gì (quyết định của Claude)
- Dự án **có sản phẩm** khi có `productName` không rỗng **hoặc** có ít nhất 1 ảnh sản phẩm.
- Dự án **không có sản phẩm** khi không có cả hai. Chỉ dự án không có sản phẩm mới dùng các nhánh "không sản phẩm" ở mục 7.4, 7.5, 7.7.
- Viết một hàm thuần duy nhất (ví dụ `hasProduct(config, assets)`) và mọi nơi đều dùng hàm này.
- Có ảnh sản phẩm nhưng không có tên: prompt ghi "sản phẩm trong ảnh tham chiếu" thay cho tên sản phẩm.
- Có tên nhưng không có ảnh: prompt ảnh không được nói "dùng đúng sản phẩm trong ảnh tham chiếu". Chỉ ghi tên sản phẩm.

### 7.0b Giọng bán hàng theo mẫu kịch bản (quyết định của chủ hệ thống)
- **Mẫu kịch bản quyết định giọng bán, không phải chuyện có sản phẩm hay không.**
- **Mẫu "Ý tưởng tự do" (`y_tuong`): nội dung là chính.**
  - Không có sản phẩm: video thuần nội dung.
  - Có sản phẩm: món hàng chỉ xuất hiện tự nhiên trong cảnh, không giới thiệu, không kêu gọi mua trong video.
  - Caption có một câu kêu gọi nhẹ kiểu "link ở giỏ hàng/bio".
- **Các mẫu bán hàng cũ** (Review, Đập hộp, Trước–sau, Kể chuyện, POV dùng thử): giữ nguyên giọng bán thẳng như hiện nay, chỉ dùng được khi có sản phẩm.
- **Quy tắc "dự án cũ giữ nguyên từng chữ"** áp dụng cho dự án có sản phẩm dùng mẫu bán hàng cũ. Đó là mọi dự án đang có trong hệ thống.

### 7.1 Đầu vào hợp lệ
- `productName` trong schema: cho phép rỗng (trim, tối đa 300).
- Dự án đủ đầu vào để lập kịch bản khi **có ít nhất 1 ảnh sản phẩm, hoặc có ý tưởng** (`idea` không rỗng).
  - Thay `checkInputs(assets)` bằng phép kiểm tra nhận cả cấu hình.
  - Lỗi khi thiếu cả hai: "Nhập ý tưởng hoặc tải ít nhất 1 ảnh sản phẩm".
- Có ảnh sản phẩm nhưng không có tên sản phẩm: hợp lệ, xử lý theo mục 7.0. Không chặn người dùng hiện có.

### 7.2 Lối tạo "Từ ý tưởng" ở trang Dự án
- Trang `/du-an` có thêm ô nhập và nút **"Tạo từ ý tưởng"**, đặt cạnh nút tạo dự án hiện có.
- Ô nhập gồm: câu ý tưởng (bắt buộc, tối đa 2000 ký tự), số cảnh (mặc định 4), khung hình (mặc định 9:16), có lời thoại hay không (mặc định không).
- Bấm tạo, API mới (ví dụ `POST /api/projects/from-idea`):
  1. Kiểm tra key như bước lập kịch bản. Thiếu key thì báo lỗi ngay, **chưa tạo dự án**.
  2. Tạo dự án: tiêu đề lấy từ đầu câu ý tưởng (tối đa ~60 ký tự), cấu hình đầy đủ hợp lệ với mặc định cho video lướt (mẫu "Ý tưởng tự do", phong cách "Vlog thực tế", thần thái "Tự nhiên, điềm đạm", hook "auto", giọng mặc định miền Nam, `videoProvider` "google", `autoRetry` 0).
  3. Đưa job lập kịch bản vào hàng đợi, giống `POST /api/projects/[id]/script`.
  4. Chuyển người dùng tới Studio của dự án.
- Trong Studio, người dùng vẫn sửa được mọi cấu hình như dự án thường, kể cả thêm tên và ảnh sản phẩm rồi lập lại kịch bản.

### 7.3 Mẫu kịch bản "Ý tưởng tự do"
- Thêm một mẫu vào `config/templates.json`, id `y_tuong`. Hướng dẫn: video ngắn lấy view, câu móc trong 1–2 giây đầu, mỗi cảnh một khoảnh khắc đẹp hoặc bất ngờ, kết có dư âm; nếu có sản phẩm thì để nó xuất hiện tự nhiên trong cảnh, không quảng cáo lộ liễu.
- Dự án tạo từ ý tưởng dùng mẫu này. Dự án thường vẫn chọn được.
- **Không có sản phẩm thì chỉ dùng được mẫu `y_tuong`** (quyết định của Claude). Lý do: các mẫu bán hàng luôn bảo A.I giới thiệu và kêu gọi mua, nên sẽ sinh ra kịch bản về một món hàng không tồn tại.
  - Trong Studio, các mẫu bán hàng bị khoá kèm dòng giải thích "Cần tên hoặc ảnh sản phẩm".
  - Kiểu mở đầu "Giá sốc/ưu đãi" bị ẩn.
  - Phía máy chủ, bước lập kịch bản từ chối kết hợp "không sản phẩm + mẫu bán hàng" và báo lỗi tiếng Việt, phòng trường hợp giao diện bị vượt qua.
  - Người dùng xoá hết sản phẩm khỏi một dự án đang dùng mẫu bán hàng: lần lập kịch bản tiếp theo báo lỗi đó và gợi ý đổi sang "Ý tưởng tự do". Không tự đổi mẫu ngầm.

### 7.4 Prompt khi không có sản phẩm
Áp dụng cho `buildScriptPrompt`, `buildImagePrompt`, `buildVideoPrompt`, `buildFlowPrompt`, prompt rút gọn lời thoại trong `script.ts` và prompt caption:
- **Có `productName`:** giữ nguyên chữ như hiện tại.
- **Không có `productName`:**
  - Bỏ dòng "Sản phẩm: …".
  - Câu vai trò kịch bản đổi thành "biên kịch video ngắn lấy lượt xem trên TikTok/Facebook tại Việt Nam".
  - Bỏ câu về ảnh đính kèm khi không có ảnh nào.
  - `FIXED_CONSTRAINT` bỏ chữ "sản phẩm", vẫn giữ nhân vật và bối cảnh.
- **Mẫu `y_tuong` có sản phẩm:** câu vai trò là "biên kịch video ngắn lấy lượt xem". Có thêm yêu cầu cho món hàng (tên hoặc "món trong ảnh tham chiếu") xuất hiện tự nhiên trong ít nhất một cảnh, không giới thiệu, không kêu gọi mua trong lời thoại.
- **Ý tưởng:**
  - Dự án có sản phẩm dùng mẫu bán hàng: giữ nguyên câu `Ý tưởng của người bán: …`.
  - Dự án dùng mẫu `y_tuong`: ghi `Ý tưởng: …` và coi đó là nội dung chính của video.
- **Nhân vật đồng nhất:** khi không có ảnh nhân vật, kịch bản phải trả `globalStyle` gồm mô tả **cố định** của nhân vật chính và vật nuôi hoặc đồ vật quan trọng (tuổi, dáng, tóc, trang phục, màu sắc), bối cảnh và ánh sáng. Prompt ảnh, video và Flow đã chèn `globalStyle` nên không cần đổi chỗ chèn, chỉ đổi yêu cầu trong prompt kịch bản.

### 7.5 Caption
- **Không có sản phẩm:** caption gây tò mò, hợp nội dung, hashtag theo chủ đề video. Không bắt nhắc tên sản phẩm.
- **Có sản phẩm, mẫu bán hàng:** như hiện tại.
- **Có sản phẩm, mẫu `y_tuong`:** caption hợp nội dung, cuối có một câu kêu gọi nhẹ kiểu "link ở giỏ hàng/bio", không bắt buộc lặp tên sản phẩm nhiều lần.
- Thêm một dòng nhắc trong UI caption (không chèn vào caption): "Video có người do A.I tạo — nhớ bật nhãn nội dung A.I khi đăng." Hiện chân trang đã có câu nhắc chung; dòng này đặt cạnh caption cho rõ.

### 7.6 Làm ảnh cảnh bằng Flow
- `buildFlowImagePrompt(scene, config, globalStyle)` trong `src/lib/project/flow.ts`, đặt cạnh `buildFlowPrompt`: prompt ảnh tĩnh tiếng Việt theo khung hình đã chọn, chèn `globalStyle`, mô tả, góc máy, phong cách, ràng buộc giữ nhân vật, không chữ.
- Ở mỗi cảnh trong `SceneColumns`: nút "📋 Prompt ảnh Flow", cạnh nút "📋 Prompt Flow" (video) hiện có.
- Thanh Flow (`FlowBar`) thêm:
  - "📋 Chép tất cả prompt ảnh" và "📋 Chép tất cả prompt video". Mỗi cảnh một khối, có tiêu đề "Cảnh N", cách nhau một dòng trống, để dán từng khối vào Flow.
  - "↑ Tải nhiều ảnh từ Flow": chọn nhiều ảnh, khớp vào cảnh theo thứ tự tên file tự nhiên (dùng lại `assignClipsToScenes`), tải từng ảnh qua `POST /api/scenes/[id]/upload` với `kind=image` như nút ↑ từng cảnh. Thừa ảnh thì bỏ qua và báo số ảnh bị bỏ; thiếu thì các cảnh còn lại giữ nguyên.
- Ảnh tải lên được cắt theo khung hình như hiện tại; trạng thái ảnh của cảnh thành "done", video của cảnh về "idle".

### 7.7 Chế độ offline
- `offline.ts` có thêm kịch bản và caption mẫu cho dự án không có sản phẩm: dùng câu ý tưởng làm mô tả cảnh, không nhắc sản phẩm.
- **Ảnh cảnh khi không có ảnh tham chiếu** (quyết định của Claude):
  - Chế độ `offline` và `mock` tạo một ảnh khung trơn đúng tỉ lệ (nền màu, không chữ) làm ảnh cảnh, để chạy thử trọn quy trình không cần key.
  - Hai chế độ này chỉ dùng khi phát triển.
  - `mockSceneImage` hiện báo lỗi khi không có ảnh nào. Nó sẽ chuyển sang ảnh khung trơn thay vì báo lỗi.

### 7.8 Ảnh hưởng tới phần khác
- **Thẻ kết thúc (CTA) khi ghép phim** dùng ảnh sản phẩm đầu tiên. Không có ảnh sản phẩm thì tắt tuỳ chọn CTA ảnh hoặc chỉ hiện chữ CTA (người xây dựng chọn cách đơn giản hơn, ghi lại).
- **Ảnh cảnh tạo qua API hoặc mock khi không có ảnh tham chiếu:**
  - Chế độ `google`: tạo ảnh chỉ từ chữ.
  - Chế độ `mock`: dùng ảnh khung trơn (mục 7.7).
- **Văn phòng 3D, dọn dữ liệu cũ, duyệt video:** không cần đổi. Dự án không có asset vẫn được dọn theo cảnh, video và bản ghép.

## 8. Kiểm thử
- Schema: cấu hình không có `productName` hợp lệ; cấu hình cũ có `productName` vẫn hợp lệ và giữ nguyên.
- Đầu vào: chỉ có ý tưởng → hợp lệ; chỉ có ảnh sản phẩm → hợp lệ; không có gì → lỗi "Nhập ý tưởng hoặc tải ít nhất 1 ảnh sản phẩm".
- Prompt:
  - Không có sản phẩm thì không có chuỗi "Sản phẩm" trong prompt kịch bản, ảnh, video, Flow ảnh, Flow video, caption.
  - Có sản phẩm thì chuỗi giống hệt bản cũ (snapshot hoặc so sánh trực tiếp).
- API "Tạo từ ý tưởng":
  - Tạo dự án và job script.
  - Thiếu key → 4xx và không tạo dự án.
  - Ý tưởng rỗng → 400.
  - Người chưa đăng nhập → 401 như các API khác.
- Khớp ảnh Flow theo tên file, kể cả "cảnh 2" xếp trước "cảnh 10".
- `hasProduct`: chỉ có tên → có; chỉ có ảnh → có; không có cả hai → không.
- Mẫu bán hàng + không sản phẩm → bước lập kịch bản trả lỗi 400 tiếng Việt.
- Mẫu `y_tuong` + có sản phẩm:
  - prompt kịch bản có yêu cầu "xuất hiện tự nhiên" và không có lời "kêu gọi mua";
  - caption có câu "link ở giỏ hàng/bio".
- Offline hoặc mock, không có ảnh nào → ảnh cảnh là ảnh khung trơn đúng tỉ lệ, không lỗi.
- Offline: dự án ý tưởng lập được kịch bản và caption mà không gọi Google.

## 9. Để lại cho người xây dựng
- Bố cục chính xác của ô "Tạo từ ý tưởng" trên trang Dự án (gọn, một hàng hoặc một khối nhỏ).
- Cách cắt tiêu đề từ câu ý tưởng.
- Cách hiện CTA khi không có ảnh sản phẩm (mục 7.8).
- Có tách prompt caption thành hai hàm hay một hàm có nhánh.
