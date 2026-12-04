# Văn phòng 3D — dải "Cần xử lý"

Ngày: 05/12/2026 · Trạng thái: chờ duyệt · Bổ sung cho `2026-12-04-van-phong-3d-design.md`

## Ý định
Khi mở văn phòng 3D, chủ hệ thống muốn biết ngay **video nào đang lỗi hoặc chờ duyệt**. Hiện video chờ duyệt phải bấm vào phòng mới thấy danh sách, còn lỗi thì không hiện.

## Mục tiêu
- Dải "Cần xử lý" nằm ngay trên cảnh 3D, luôn hiện, tự cập nhật 3 giây một lần như phần còn lại.
- Lỗi xếp trước, chờ duyệt xếp sau; trong mỗi nhóm, mới nhất lên đầu. Mỗi dòng có tên dự án, lý do lỗi hoặc thời điểm ghép xong, và nút "Mở" vào dự án.
- Robot ở phòng có lỗi hiện dấu đỏ.
- Không có gì cần xử lý thì hiện một dòng "Không có video nào lỗi hay chờ duyệt".

## Không làm
- Duyệt, thử lại hay xem video ngay tại văn phòng. Các nút đó đã có trong dự án.
- Mở dự án của tài khoản khác. Dự án đó chỉ hiện tên, email rút gọn và lỗi, không có nút "Mở".
- Trạng thái "Chờ clip từ Flow", thông báo qua email hay điện thoại.

## Thất bại nếu
- Báo lỗi đã được xử lý xong, làm người xem không còn tin vào dải này.
- Lộ prompt, lời thoại, API key hay link media (giữ quy tắc của văn phòng hiện tại).

## Các cách đã cân nhắc
1. **(Chủ hệ thống chọn) Thấy ở văn phòng, xử lý trong dự án.** Nhanh, ít rủi ro. Đổi lại phải rời trang để xử lý.
2. Xử lý ngay tại văn phòng. Tiện hơn, nhưng tốn công hơn và admin xem được video của mọi người dùng.

## Thế nào là "đang lỗi" (quyết định của Claude)
Chỉ tính lỗi còn hiệu lực, không đếm mọi job từng hỏng:

| Lỗi | Điều kiện | Phòng có dấu đỏ |
|---|---|---|
| Kịch bản | job `script` mới nhất của dự án bị `failed` | Biên kịch |
| Ảnh cảnh | `imageStatus = failed` và cảnh chưa có video | Họa sĩ |
| Video cảnh | `videoStatus = failed` | Quay phim |
| Ghép phim | bản ghép mới nhất bị `failed` | Dựng phim |

- "Chờ duyệt" dùng đúng quy tắc `projectStage()` hiện có (bước `review`).
- Mỗi dự án một dòng. Nhiều lỗi thì hiện lỗi ở bước sớm nhất kèm "+n lỗi khác". Dự án vừa lỗi vừa chờ duyệt thì hiện là lỗi.
- Chỉ xét dự án cập nhật trong 30 ngày, như văn phòng hiện tại.

## Cách làm
- `src/lib/admin/office.ts`: `buildOfficeSnapshot()` nhận thêm id người xem, trả thêm danh sách `attention` và số lỗi của từng phòng. Quy tắc lỗi là một hàm thuần có unit test.
- `OfficeView` vẽ dải; `OfficeScene` vẽ dấu đỏ. Không đổi cơ sở dữ liệu.
- Test: từng loại lỗi, lỗi cũ đã chạy lại thành công thì không hiện, cảnh lỗi ảnh nhưng đã có clip Flow thì không hiện, dự án người khác không có nút "Mở", payload không lộ dữ liệu cấm.

## Để người làm quyết
Màu sắc, số dòng hiện trước khi cuộn, hình dạng dấu đỏ.
