# Bình luận và đánh giá địa điểm trong nhóm

Cập nhật 17/11/2026. Phạm vi đã chốt: **chỉ thành viên cùng nhóm chuyến đi**, không công khai cho toàn ứng dụng.

## Hành vi frontend

- Chọn marker → nút **Đánh giá** thay nút Muốn đi → chọn 1–5 sao hoặc viết bình luận. Trang chi tiết địa điểm có cùng giao diện.
- Hiển thị tên nhóm hiện tại. Chưa chọn nhóm hoặc nhóm khác thành phố thì hướng dẫn chọn nhóm, không lấy dữ liệu nhóm khác.
- Mỗi `(groupId, placeId, userId)` có một số sao nguyên 1–5. Gửi lại cập nhật điểm cũ; trung bình và số lượt chỉ tính trong nhóm đó.
- Bình luận và số sao độc lập: không bắt buộc chấm sao mới được bình luận. Tác giả được sửa/xóa bình luận của mình; thành viên khác chỉ xem.
- Không cần thêm địa điểm vào wishlist trước khi thảo luận. Điểm đến vẫn phải cùng thành phố với nhóm. Chức năng wishlist của planner vẫn có trong Khám phá/Danh sách.
- Mock Mode chỉ lưu trong một phiên JavaScript. Chia sẻ giữa thiết bị cần API Mode và cùng backend. Đổi tài khoản/nhóm/nguồn dữ liệu sẽ bỏ bản nháp và dữ liệu hiển thị của ngữ cảnh trước.

## API bổ sung cho Backend/Database

Base URL `/api`; tất cả cần Bearer token. Backend xác định UID từ token, không nhận UID hay vai trò từ body.

| Method | URL | Request / Response |
|---|---|---|
| GET | `/groups/:groupId/places/:placeId/feedback` | `PlaceFeedback`; query `cursor` tùy chọn lấy từ `nextCursor` |
| PUT | `/groups/:groupId/places/:placeId/rating` | `{rating: 1..5}` → `{ok:true,rating:number}` |
| GET | `/groups/:groupId/place-activity` | `{groupId, places: [{placeId,ratingAverage,ratingCount,commentCount}]}` |

`PlaceFeedback` trong `apps/mobile/src/types.ts`:

```ts
{
  groupId: string;
  placeId: string;
  rating: { average: number | null; count: number; mine: number | null };
  comments: Comment[];
  nextCursor: string | null;
}
```

Danh sách bình luận xếp mới nhất trước; mỗi trang tối đa 20. Cursor giữ đủ độ chính xác timestamp và ID để không bỏ sót bình luận cùng thời điểm.

Bình luận dùng **các endpoint nhóm đang có**, không tạo luồng bình luận công khai:

- POST `/groups/:id/comments` với `{placeId,content}`; nội dung trim 1–2.000 ký tự.
- PATCH `/comments/:id` với `{content}`; DELETE `/comments/:id`.
- Kiểm membership trước khi đọc/ghi; sửa/xóa còn kiểm tác giả. `placeId` XOR `planId` vẫn giữ.
- `validateCommentTarget()` hiện cho thảo luận mọi điểm cùng thành phố của nhóm; bỏ điều kiện điểm phải có trong wishlist/lịch trình. Quyền bình luận phương án không thay đổi.

Socket: sự kiện `place:feedback {groupId,placeId}` chỉ gửi vào room `group:<groupId>` đã kiểm membership khi rating thay đổi. Bình luận dùng `comment:created/updated/deleted` như trước. Client đọc lại REST sau event và reconnect; không phát sự kiện hoặc dữ liệu nội dung ra toàn bộ socket.

## Implementation hiện tại và phần Firebase cần tích hợp

Đã bổ sung cho **backend SQL/PGlite hiện tại**:

- `apps/server/src/routes/place-feedback.ts`: ba endpoint, xác thực nhóm/thành phố, tổng hợp điểm và phân trang.
- `apps/server/migrations/002_place_feedback.sql`: bảng `place_ratings` có khóa chính `(group_id,place_id,user_id)`, CHECK 1–5 và index bình luận theo nhóm/địa điểm. `db.migrate()` đọc thêm migration này; không xóa bảng/dữ liệu cũ.
- `apps/server/src/app.ts` gắn router sau auth. Điều kiện địa điểm cùng thành phố áp dụng trong `apps/server/src/repositories/collaboration/sql.ts`.

Backend/Database khi port Firestore cần giữ đúng DTO trên, dữ liệu và quyền theo `groupId`, cập nhật rating theo UID từ token để không tạo phiếu trùng, kiểm quyền phía API/Admin và Rules tương ứng. Không lưu dữ liệu đánh giá vào collection công khai toàn ứng dụng. Firebase vẫn chưa được triển khai bởi thay đổi này.

Sau khi ghép backend tháng 12, manifest cục bộ có **44 operation** (41 trên nhánh backend + 3 cho đánh giá địa điểm). Ba API đánh giá dùng SQL trong bản đang phát triển. Với `FIRESTORE_DOMAINS=catalogue,core`, thành viên nhóm nhận `501 PLACE_FEEDBACK_UNAVAILABLE` cho ba API này. Router bình luận Firestore hiện dùng các điều kiện của wishlist/lịch trình.

## Hội thoại và địa điểm nổi bật

Bình luận hiển thị như hội thoại: lời của mình ở bên phải, thành viên khác ở bên trái, kèm tên/thời gian và quyền sửa/xóa như trước. Tin cũ ở trên, tin mới ở dưới; có nút tải thêm tin cũ và vùng cuộn riêng. Nội dung vẫn chỉ trong nhóm hiện tại.

Endpoint `place-activity` tổng hợp dữ liệu của **một nhóm** trong một truy vấn, không tải từng hội thoại để tính thống kê. Chỉ đếm bình luận địa điểm chưa xóa; bình luận phương án không tính vào địa điểm. Kiểm membership trước khi đọc, không trả nội dung hoặc danh tính người bình luận trong thống kê.

Frontend kết hợp điểm sao, số người đánh giá và số bình luận để tăng mức độ nổi bật; số bình luận tăng theo hàm log và có giới hạn. Marker từ 36 đến 56 px. Tối đa ba điểm nổi bật nhất có nhãn tên và được tách khỏi cụm để dễ thấy; các điểm còn lại vẫn hiện đầy đủ khi phóng to. Danh sách bản đồ sắp xếp theo mức độ nổi bật, dùng chữ lớn hơn cho điểm nổi bật, và hiện sao/số bình luận. Thay đổi chỉ điều khiển cách hiển thị.

Khi có event đánh giá/bình luận hoặc reconnect, frontend đọc lại thống kê. Cache và request tách theo tài khoản, nguồn dữ liệu và nhóm; đổi nhóm không dùng số liệu nhóm cũ. Backend Firebase cần bổ sung DTO thống kê theo nhóm này cùng với ba endpoint đánh giá ở trên.

## Kiểm chứng

- Unit/contract frontend: cập nhật cùng phiên, số sao hợp lệ, cô lập nhóm, tác giả, phân trang trùng timestamp.
- `scripts/smoke.mjs`: hai thành viên qua API thật nhận cùng dữ liệu; người ngoài nhóm bị chặn; sự kiện rating không tới socket người ngoài; cập nhật không tăng số lượt; phân trang không bỏ sót; sửa/xóa đúng quyền.
- Browser journey: nút Đánh giá trong popup, hai thành viên chấm sao, bình luận/sửa/xóa, các luồng planner cũ.

APK API Mode dành cho emulator dùng `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`; cần backend chạy. Thiết bị thật cần địa chỉ LAN/HTTPS truy cập được.

Đã kiểm chứng trên Pixel 9 Android 15 / 4 KB: chọn marker Hồ Xuân Hương → Đánh giá → gửi 5 sao và bình luận qua API local. Client thành viên độc lập đọc được bình luận, gửi 3 sao; Pixel 9 tự nhận cập nhật **4/5, 2 lượt đánh giá** qua Socket.io. Đã sửa bảng đánh giá để giữ đủ chiều rộng và cuộn được trên Android. Bằng chứng local: `artifacts/pixel9/feedback-cross-client.json`, `feedback-fixed.png`, `feedback-final.png`.

Kết quả cập nhật hội thoại/độ nổi bật: TypeScript đạt; 77 tests frontend, 17 kiểm tra tích hợp và 18 kiểm tra hành trình web đạt. Bộ 35 tests backend đã đạt ở lần bổ sung đánh giá. Trên Pixel 9 đã thấy hai phía hội thoại và marker địa điểm được đánh giá cao lớn hơn, kèm nhãn tên. Ảnh local: `artifacts/pixel9/chat-final.png`, `artifacts/pixel9/popular-map-final.png`. APK mới: `artifacts/di-chung-chat-popularity-pixel9-x86_64.apk`. Firebase/cloud và điện thoại ARM64 chưa được kiểm chứng cho phần bổ sung này.
