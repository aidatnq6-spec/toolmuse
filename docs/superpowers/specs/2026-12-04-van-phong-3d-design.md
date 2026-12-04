# Văn phòng 3D — trang quản trị theo dõi job của toàn hệ thống

Ngày: 2026-12-04 · Trạng thái: chờ duyệt · Liên quan: đề xuất kaizen số 3 (bảng sản xuất), `2026-12-01-muse-design.md`

## 1. Mục đích
Chủ hệ thống muốn **nhìn một cái là biết** mỗi video trên server đang ở bước nào, và **mỗi "nhân sự A.I" đang làm hay đang chơi**. Hình thức là một văn phòng **3D thật**: xoay, phóng to được, có nhân vật hoạt hình. Ý tưởng lấy từ ảnh chụp NUSYCO Studio mà chủ hệ thống gửi, nhưng **không chép hình hay bố cục của NUSYCO**; Muse dùng phong cách riêng (nền tối, màu nhấn vàng).

Người xem: **chỉ chủ hệ thống (admin)**. Trang thấy hoạt động của *mọi* người dùng.

## 2. Mục tiêu / Không làm / Thất bại nếu
- **Mục tiêu**
  - Mỗi vai A.I là một phòng. Nhân vật **ngồi gõ máy** khi vai đó có job `running`, **đứng chơi** khi rảnh.
  - Bong bóng trên đầu nhân vật cho biết việc đang làm.
  - Mỗi phòng có số dự án đang ở bước đó và số job đang chờ.
  - Bấm vào phòng thì mở bảng bên, liệt kê các dự án ở bước đó.
  - Dữ liệu tự cập nhật vài giây một lần.
- **Không làm (lần này)**
  - Người dùng thường không có văn phòng riêng.
  - Admin không mở hay sửa Studio của người khác. Bảng bên chỉ hiện thông tin.
  - Không điều khiển job từ văn phòng: không huỷ, không thử lại.
  - Không lưu lịch sử hay vẽ biểu đồ năng suất.
- **Thất bại nếu**
  - Người không phải admin vào được trang hoặc gọi được API, hay đoán được là trang có tồn tại.
  - Dữ liệu gửi xuống trình duyệt lộ API key, prompt, nội dung lời thoại hay link media.
  - Thư viện 3D làm chậm các trang khác: three.js chỉ được tải ở trang này.
  - Trang đứng hình hoặc ngốn CPU khi để mở cả ngày.

## 3. Ràng buộc
- Next.js 15.5, React 19, Tailwind v4, Prisma 7, Postgres. Giao diện và thông báo đều bằng tiếng Việt.
- Hệ thống chưa có khái niệm admin, và bảng `User` không có cột vai trò.
- Mô hình 3D phải có giấy phép **CC0**. Ghi rõ nguồn trong `public/office/LICENSES.md`.
- Tên clip hoạt cảnh của bộ Quaternius chưa xác minh được trước khi tải về (xem mục 6).

## 4. Các cách đã cân nhắc
| Cách | Được | Mất | Kết luận |
|---|---|---|---|
| A. Three.js, tự dựng mọi thứ bằng khối hình học | Nhẹ, không cần file ngoài | Nhìn như đồ chơi, hoạt cảnh thô | Chỉ dùng làm **dự phòng** cho nhân vật |
| **B. Three.js + mô hình CC0 (nhân vật có hoạt cảnh, nội thất)** | Đẹp, nhìn là biết đang làm hay đang chơi | Thêm vài MB file, phải chọn và kiểm bộ mô hình | **Chủ hệ thống chọn** |
| C. Vẽ nghiêng giả 3D (CSS/SVG) | Rẻ nhất | Không xoay hay phóng to thật | Loại: chủ hệ thống cần 3D thật |

Tường và sàn dựng bằng khối hình học, vì như vậy đủ đẹp và nhẹ. Nhân vật và nội thất dùng mô hình CC0.

## 5. Quyền admin
- Biến môi trường mới `ADMIN_EMAILS`: danh sách email cách nhau bằng dấu phẩy, tuỳ chọn. So khớp không phân biệt hoa thường, bỏ khoảng trắng. Không khai báo thì không ai là admin. *(Quyết định của Claude: không cần migration, đổi admin bằng cách sửa `.env`.)*
- Helper `isAdmin(user)`. Trả **404 cho mọi người không phải admin, kể cả người chưa đăng nhập**, để không lộ là trang có tồn tại. Trang: `requireAdmin()` gọi `notFound()`, không chuyển hướng sang `/dang-nhap`. API: `withAdmin()` trả 404, không trả 401. *(Quyết định của Claude.)*
- Thanh điều hướng `AppShell` chỉ hiện link **"Văn phòng"** khi người đang đăng nhập là admin.

## 6. Vai, phòng và nguồn dữ liệu
Phòng xếp lưới 3 × 2. Mỗi phòng có biển tên nổi (HTML overlay) ghi tên, số dự án và hàng chờ.

| Phòng | Nhân vật | "Đang làm" khi | Số trên biển |
|---|---|---|---|
| Biên kịch | 1 A.I | có job `script` đang `running` | dự án ở bước Kịch bản · job `script` đang chờ (`queued`) |
| Hoạ sĩ | 1 A.I | có job `scene_image` đang chạy | dự án ở bước Ảnh · job ảnh đang chờ |
| Quay phim | 3 A.I (3 bàn) | mỗi bàn ứng với một job `scene_video` đang chạy, tối đa 3; vượt quá thì hiện "+n" | dự án ở bước Video · job video đang chờ |
| Dựng phim | 1 A.I | có job `render` đang chạy | dự án ở bước Ghép · job ghép đang chờ |
| Sếp duyệt | 1 người (chủ hệ thống) | không theo job: ngồi bàn khi có video chờ duyệt, rảnh thì đứng | Chờ duyệt n · Cần sửa m |
| Kho thành phẩm | không có nhân vật; kệ video và cúp | — | Đã duyệt n |

Kiểu job `scene_audio` hiện không được dùng (`AUDIO_MODE=veo`). Nếu có job loại này đang chạy thì tính vào phòng Quay phim.

**Bước của một dự án**, tính bằng hàm thuần `projectStage()` (có unit test), xét lần lượt từ trên xuống:
1. `status = scripting` → **Kịch bản**
2. chưa có cảnh → **Nháp**. Không thuộc phòng nào; hiện số ở góc màn hình, ví dụ "Nháp: n".
3. còn cảnh chưa có ảnh **và cũng chưa có video** (`imageStatus ≠ done` và `videoStatus ≠ done`) → **Ảnh**. Cảnh đã có video coi như đã qua bước ảnh, vì luồng Google Flow tải clip lên thẳng, không cần ảnh. *(Quyết định của Claude.)*
4. còn cảnh chưa có video → **Video**
5. bản ghép mới nhất đang `queued` hoặc `running`, hoặc chưa có bản ghép `done` → **Ghép**
6. bản ghép `done` mới nhất (còn file) có `reviewStatus`:
   - `pending` → **Chờ duyệt**
   - `changes_requested` → **Cần sửa** (đếm ở phòng Sếp duyệt)
   - `approved` → **Đã duyệt**
   - Bản ghép đã quá hạn và bị xoá file thì coi như chưa có, quay về bước Ghép.

Chỉ xét các dự án có `updatedAt` trong **30 ngày** gần nhất, để truy vấn nhẹ và văn phòng không đầy dự án cũ. *(Quyết định của Claude.)*

## 7. API `GET /api/admin/office`
Bọc bằng `withAdmin()`. Trả về một bản chụp trạng thái:
```ts
{
  generatedAt: string,
  rooms: Record<"script"|"image"|"video"|"render"|"review"|"done", {
    projectCount: number,        // review: số Chờ duyệt; Cần sửa tách riêng ở changesCount
    changesCount?: number,
    queued: number,              // job đang chờ của vai này (0 cho review/done)
    working: { jobId, userEmail, projectTitle, sceneIndex?: number, startedAt }[],  // job đang chạy
    projects: { id, title, userEmail, updatedAt }[],   // tối đa 50 mới nhất, cho bảng bên
  }>,
  draftCount: number,
}
```
- Email người dùng hiện dạng rút gọn, ví dụ `thuy…@gmail.com`. Tên dự án hiện đủ. **Không** gửi config, lời thoại, prompt, khoá lưu trữ hay URL ký sẵn.
- Truy vấn: một lần lấy job đang `running` hoặc `queued` (kèm user và project), một lần lấy dự án 30 ngày (kèm số cảnh theo trạng thái và bản ghép mới nhất). Cách viết truy vấn để người làm quyết.

## 8. Trang `/quan-tri/van-phong`
- Server component gọi `requireAdmin()` rồi hiển thị `<OfficeView>`. Component này nạp bằng `next/dynamic` với `ssr: false`, để three.js chỉ tải ở trang này.
- `OfficeView` (client) gọi API **3 giây một lần**, và dừng gọi khi tab bị ẩn (`document.visibilityState`).
- **Cảnh 3D** dùng `@react-three/fiber` cộng `@react-three/drei`:
  - `OrbitControls`: xoay, phóng to, kéo. Giới hạn khoảng cách và góc nghiêng để không chui xuống dưới sàn.
  - Nút **"Góc chuẩn"** đưa camera về góc nhìn chéo ban đầu.
  - Bấm vào phòng: camera bay tới phòng đó, kèm hiệu ứng mượt, và mở bảng bên.
  - Biển tên phòng và bong bóng việc dùng `Html` của drei, để chữ tiếng Việt sắc nét.
  - Bong bóng ghi ví dụ "Cảnh 3 · Dê nỉ Tết · thuy…" và số phút đã chạy.
  - Ánh sáng đơn giản (ambient cộng directional), có bóng đổ nhẹ hoặc không. Giới hạn `dpr` tối đa 1,5.
  - Khi tab ẩn thì `frameloop` chuyển sang `"never"`.
- **Nhân vật**:
  - Dùng một file GLB có khung xương chung, mỗi vai đổi màu áo để phân biệt.
  - Hai trạng thái hoạt cảnh: *làm* (ngồi gõ phím) và *chơi* (nhảy, vẫy tay, tâng bóng, hoặc động tác vui nào có trong bộ).
  - Khi đổi trạng thái, chuyển hoạt cảnh mượt (crossfade), nhân vật di chuyển từ ghế ra chỗ chơi.
  - Tên clip ghi trong một file cấu hình (`office/clips.ts`), để thay bộ mô hình thì chỉ cần sửa tên.
- **Bảng bên**: danh sách dự án ở phòng đó (tên, email rút gọn, cập nhật lúc), job đang chạy và số job đang chờ.
- Lỗi mạng: giữ cảnh cũ và hiện dòng nhỏ "Mất kết nối, đang thử lại…".

## 9. Mô hình 3D
- **Nội thất**: Kenney Furniture Kit (CC0), gồm bàn, ghế, máy tính, cây cảnh, sofa, kệ.
- **Nhân vật**: thân hình người, ví dụ từ Quaternius Ultimate Modular Men (CC0; trang ghi có glTF, nếu tải về là FBX thì chuyển sang GLB), cộng hoạt cảnh từ Quaternius Universal Animation Library (CC0, có GLB, có nhóm động tác "ngồi" và "biểu cảm"). Thay bằng bộ khác cũng được, miễn là CC0.
- **Việc của người làm**:
  - Tải về và mở file, liệt kê tên clip.
  - Chọn clip *làm* và *chơi*.
  - Kiểm khung xương của thân và hoạt cảnh có khớp nhau không.
  - Nén bằng `gltf-transform` (meshopt hoặc draco), tổng dung lượng **≤ 6 MB**.
  - Đặt file vào `public/office/` và ghi nguồn, giấy phép vào `LICENSES.md`.
- **Dự phòng**:
  - Nếu không có clip "ngồi gõ phím" dùng được: lấy clip ngồi, rồi nhún tay bằng code.
  - Nếu nhân vật không tải được, hoặc bộ mô hình không dùng được: nhân vật dựng bằng khối hình học (cách A), có hoạt cảnh nhún và lắc bằng code.
  - Trang vẫn phải chạy được.

## 10. Kiểm thử
- Unit test: `projectStage()` đủ các nhánh, `isAdmin()`, hàm rút gọn email, hàm dựng bản chụp trạng thái.
- API test (Postgres thật):
  - chưa đăng nhập trả 404, không phải admin trả 404, admin trả 200;
  - dự án làm bằng luồng Flow (có video, không có ảnh) nằm đúng phòng Video, Ghép hoặc Duyệt, không bị kẹt ở phòng Ảnh;
  - dữ liệu đúng phòng và đúng số đếm;
  - payload không chứa `dialogue`, `config`, `storageKey`, chuỗi `http`.
- Không viết test cho phần vẽ 3D. Thay vào đó: `npm run build` đạt, bundle của các trang khác không chứa three.js, và kiểm bằng mắt trên trình duyệt với dữ liệu giả (job `running` ở `MEDIA_MODE=mock`).

## 11. Để người làm quyết
Bố cục chi tiết và trang trí từng phòng, bảng màu áo của nhân vật, cách viết truy vấn, có hay không có bóng đổ, đường bay của camera, và cách bày bảng bên trên màn hình hẹp.
