# Lỗi và tình trạng xử lý

| Bug ID | Severity | Reproduction Steps | Expected | Actual | Root Cause | Fix | Regression Result |
|---|---|---|---|---|---|---|---|
| DB-01 | P1 | Chọn Firestore core, chấm sao và đọc tương tác một địa điểm đúng thành phố | Nhóm thấy rating và comment | Trước sửa trả 501 | Router chỉ có SQL | Firestore transaction ghi vote, count, sum và outbox; đọc comment theo cursor | PASS, 17 integration và 44 API trên Firestore |
| DB-02 | P1 | Dry-run SQL có hai đánh giá rồi đọc đích của migration | Có hai vote và tổng chính xác | Bảng place_ratings bị bỏ qua | Chưa có mapping | Map khóa tự nhiên và dựng lại tổng, không phát lại event | PASS, kiểm readback sum=8/count=2 và vote cá nhân |
| DB-03 | P2 | Bình luận điểm cùng thành phố, chưa lưu wishlist | Cùng hành vi giữa hai backend | Firestore yêu cầu wishlist/plan | Hai quy tắc target khác nhau | Kiểm thành phố + membership, giữ kiểm quyền đối với plan | PASS, outsider và sai thành phố vẫn bị từ chối |
| QA-01 | P2 | Dùng project emulator riêng | Auth và CLI cùng project | 6 ca Auth fail ở lượt đầu | Test đặt mặc định trước khi dùng GCLOUD_PROJECT | Nhận project từ CLI hoặc GOOGLE_CLOUD_PROJECT tường minh | PASS, 7/7 sau sửa |
| QA-02 | P2 | Nhiều bộ UI dùng chung preview | Các hành trình hoàn thành | Nhận 429 khi tạo phương án | Dùng hết ngân sách request chung trong cửa sổ giới hạn | Tách lần chạy hoặc đợi hết cửa sổ; giữ limiter | PASS 10/10 khi chạy lại |
| NET-01 | P2 | Ghi chú wishlist qua client khác, đo request | Dashboard đồng bộ, catalogue còn hạn dùng lại được | Thêm một GET cities cho mỗi đợt refresh | Promise.all luôn tải lại danh mục | Cache 5 phút theo token/nguồn, hủy GET khi effect hết hiệu lực, đồng bộ khi foreground | Typecheck PASS; chưa đo lại trên bundle cuối |
| AUTH-01 | P2 | Request phiên cũ trả 401 sau khi đổi tài khoản | Chỉ phiên phát request được kết thúc | Listener trước đây không biết token nguồn | Callback không truyền session | So sánh token phát lỗi; gắn token mới với origin lưu trữ | Typecheck PASS; runtime regression pending |
| REL-01 | P1 | Build với profile production thiếu HTTPS, dùng mock hoặc thiếu keystore | Dừng build | Cấu hình cũ cho phép dùng debug signing/HTTP | Profile phát hành chưa phân biệt preview | Validate env ở Expo/Gradle; domain cố định trong app; signing distribution tách riêng | 7/7 config tests; Gradle cuối BLOCKED |
| WF-01 | P1 | Tạo → sửa thứ tự → lưu lịch cá nhân | Lịch cá nhân có persistence | API chỉ có planner theo nhóm | Thiếu model và CRUD | OPEN | FAIL |
| WF-02 | P1 | Rời nhóm, loại thành viên, giải tán | Quyền và phiếu được xử lý nhất quán | API chỉ có tạo/join/edit | Thiếu lifecycle membership | OPEN | FAIL |
| AUTH-02 | P2 | Duy trì session Firebase quá thời hạn ID token | Refresh được session hợp lệ | Yêu cầu đăng nhập lại khi nhận 401 | Thiếu refresh-token lifecycle | OPEN | FAIL về yêu cầu refresh |

## Final Release Sprint 07/12/2026

WF-01 đã có personal CRUD và HTTP/database regression. WF-02 đã có membership management trên SQL/Firestore và smoke nhiều client. AUTH-02 đã có Firebase SDK renewal, SecureStore và Auth Emulator test. Nghiệm thu Android/cloud còn giới hạn. SEC-DEP-01 mở mức P1 do 10 cảnh báo dependency high. System UI emulator từng ANR, đã mở lại app thành công.
