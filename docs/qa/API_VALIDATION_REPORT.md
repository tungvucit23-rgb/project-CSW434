# API và database
Suite `npm run test:api-contract` khởi động Express với DB test và gọi HTTP. Suite Firebase dùng Auth/Firestore Emulator, migrate bộ dữ liệu test, sau đó chạy cùng manifest. Cả hai xác minh 44 operation qua 57 lời gọi. Ba route place-activity, feedback, rating nay bắt buộc thành công trên Firestore; API không thể vượt bài kiểm tra bằng 501.

Chi tiết method, path, quyền, DTO, màn hình và lỗi cho từng API trong [hợp đồng](../team/API_CONTRACT.md). Đối chiếu bằng [runner](../../scripts/api-contract.mts) và [smoke](../../scripts/smoke.mjs).

| Ràng buộc | Bằng chứng | Giới hạn |
|---|---|---|
| Consistency | Đọc lại nhóm sau phiếu thứ hai; bình luận phân trang 20+3, không trùng ID; sao 5 và 3 trả trung bình 4, count 2. | Không phải thử tải đồng thời trên cloud. |
| Migration | Dùng ID ổn định, dry-run, kiểm tra quan hệ và readback. Tổng sao ghi cùng phiếu theo transaction. | Cần dry-run trên bản sao DB thật trước cutover. |
| Idempotence và retry | Kiểm tra duplicate wishlist/ballot, cùng user chấm lại, reconnect socket và refetch. | Chưa có key chống lặp cho mọi POST. |
| Error handling | Contract kiểm tra schema thành công và các response lỗi được khai báo; smoke kiểm tra outsider, sai thành phố, sai rating, tác giả comment. | Chưa thử timeout/duplicate/biên cho từng method trong số 44. |
| Rules/indexes | Catalogue public-read, dữ liệu còn lại đi qua Admin SDK và middleware Express. Có index comment theo nhóm/địa điểm/thời gian giảm dần. | Emulator không xác nhận index đã deploy lên production. |

## Final Release Sprint 07/12/2026

Thêm 6 personal itinerary operations, 3 membership/invitation operations và 2 push device operations. Bộ contract cũ tiếp tục bao phủ 44 operation. Smoke mở rộng thành 19 checks trên mỗi adapter, gồm CRUD database và membership ba client. Manifest 44 operation cũ chưa bao phủ các endpoint sprint mới. Hợp đồng bổ sung nằm ở docs/team/API_CONTRACT.md.
