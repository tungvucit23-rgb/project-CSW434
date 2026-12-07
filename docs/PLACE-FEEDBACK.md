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

Ba API tương tác địa điểm có cùng hợp đồng trên SQL và Firestore. Mỗi nhóm lưu tổng số sao và số người chấm ở `groups/{gid}/placeRatings/{pid}`, mỗi thành viên có một `votes/{uid}`. Transaction ghi phiếu, tổng và outbox cùng lúc. Bình luận cũ đọc từ collection comments. Migrate-core chuyển cả đánh giá cũ và tổng theo từng nhóm. Chạy dry-run và đối chiếu readback trên staging trước cutover.
