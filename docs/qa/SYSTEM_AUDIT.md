# Kiểm tra hệ thống Đi Chung
Ngày 05/12/2026. Mốc so sánh `3de756f`, 276 tệp tracked. Phạm vi gồm source mobile, native Android, server, migration, rules, indexes, tài liệu và các bộ kiểm thử trong repository.

| Thành phần | Đường đi của dữ liệu và điểm kiểm chứng |
|---|---|
| Giao diện | 40 route trong `apps/mobile/App.tsx`. Context giữ session và nhóm đang chọn. Web dùng URL/hash và localStorage, Android dùng SecureStore. Ma trận từng màn hình nằm trong [API contract](../team/API_CONTRACT.md). |
| API | 44 thao tác qua ApiDataAdapter, Express middleware và các router trong `apps/server/src/routes`. Contract runner kiểm tra DTO trên dây. MockDataAdapter có trạng thái riêng trong bộ nhớ. |
| Lưu trữ | SQL mặc định qua PostgreSQL hoặc PGlite. Firestore được bật theo domain catalogue/core. Firebase Auth dùng ID token qua Express. Profile đi theo repository được chọn. |
| Cộng tác | Socket.IO xác minh token và membership trước khi vào phòng. Firestore ghi sự kiện vào outbox trong transaction. Client nhận sự kiện rồi đọc lại REST. |
| AI và thời tiết | Discovery giới hạn tập địa điểm và kiểm tra fact ID. Planner tạo đề xuất để nhóm bỏ phiếu. Dịch vụ thời tiết tách dự báo live và dữ liệu demo. Bản đồ Leaflet dùng marker có tọa độ, nguồn tile ngoài và đường nối các điểm theo thứ tự. |
| Toolchain | npm workspaces, Expo 55, React Native 0.83, Express 5, firebase-admin 14, TypeScript, Node test/tsx, Playwright, Firebase Emulator và Android Gradle. |

| Ưu tiên | Phát hiện ban đầu | Ảnh hưởng |
|---|---|---|
| P1 | Bản mobile mặc định dùng Mock nếu thiếu biến nguồn. URL lưu cũ được đọc khi khởi động. Android manifest cho HTTP và Gradle ký release bằng debug key. | Build nhầm cấu hình có thể được coi là bản phát hành. |
| P1 | Chưa có endpoint production và chứng cứ signing phân phối trong cấu hình bàn giao. | Chưa thể nghiệm thu trên điện thoại độc lập. |
| P1 | Ba API tương tác địa điểm trả 501 trên Firestore core. | Đánh giá hoạt động trong SQL nhưng mất trên stack Firestore. |
| P1 | Danh mục API không có CRUD lịch cá nhân/thủ công và rời nhóm/xóa thành viên/giải tán. | Không thể nghiệm thu các bước này bằng API hiện có. |
| P2 | Flow phiên Firebase nhận ID token, client xử lý 401 bằng đăng xuất. | Cần refresh trước khi token hết hạn. |
| P2 | Vũng Tàu có bản ghi địa điểm nhưng discovery có thể trả danh sách trống do thiếu tọa độ đã xác minh. | Cần bổ sung dữ liệu có nguồn. |
| P3 | README nói Firestore chỉ là thiết kế dù source có implementation. | Thành viên mới có thể chạy sai chế độ. |

Chưa xác lập lỗi P0 qua phạm vi đã kiểm tra. Ma trận phân quyền, yêu cầu theo nghiệp vụ và giới hạn nghiệm thu được ghi trong các báo cáo cùng thư mục.

## Final Release Sprint 07/12/2026

Source sprint bổ sung Firebase SDK Auth, SecureStore Android, lịch cá nhân có revision, invitation/membership transactions, push device registration và FCM outbox. Đã giữ SQL adapter. Số route hiện tại là 41, gồm 40 route có sẵn và personal. Các API mới được mô tả trong API_CONTRACT.md.
