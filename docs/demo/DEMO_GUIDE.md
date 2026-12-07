# Đi Chung trên LDPlayer

AI thật được cấu hình riêng trong apps/server/.env.ai.local; không đặt key trong Android. Xem [cấu hình và nghiệm thu AI](../team/REAL_AI_SETUP.md). Khi provider lỗi/quota hoặc output không đạt kiểm định, màn hình hiển thị RULE_BASED; đây không phải kết quả AI thật. Chỉ trưởng nhóm chạy scene Planner, thành viên chờ proposal và biểu quyết.

Chạy START_DEMO.bat ở root hoặc artifacts/demo. Giữ cửa sổ đến khi xuất hiện DEMO STARTED. Script kiểm tra Node, Java, Firebase CLI, dependencies và APK trước khi chạy. Dùng [tài khoản demo](DEMO_ACCOUNTS.md) để đăng nhập. [Kết quả nghiệm thu](DEMO_TEST_REPORT.md) ghi phạm vi đã kiểm tra trên LDPlayer và browser.

Backend ở http://127.0.0.1:4020, Auth Emulator 19420, Firestore 18420. LDPlayer dùng ADB reverse cho API và Auth. Socket.IO dùng cùng API origin. Script chọn instance LDPLAYER_INDEX, mặc định 0. Có thể đặt LDPLAYER_HOME nếu LDPlayer nằm ngoài vị trí tự phát hiện.

Mở http://127.0.0.1:8086 trên Edge để đăng nhập tài khoản thứ hai. Dùng hai client độc lập để trình bày wishlist, comment, biểu quyết và đồng bộ. Browser tải bundle tĩnh, APK có bundle riêng. Cả hai dùng API và Firestore Emulator.

## Hành trình trình diễn

1. Đăng nhập trưởng nhóm, mở Đà Lạt, tìm điểm, chọn marker và xem chi tiết.
2. Mở Find My Perfect Trip, chọn ngày/giờ/ngân sách/sở thích và tạo gợi ý RULE_BASED.
3. Mở lịch cá nhân, tạo thủ công hoặc tự động, thêm/bỏ điểm, đổi thứ tự/thời gian, lưu rồi mở lại.
4. Tạo nhóm hoặc mở Demo Đà Lạt mới. Mời member@dichung.demo. Tài khoản B nhận lời mời trong Chuyến đi.
5. Thêm wishlist và comment. Quan sát client thứ hai cập nhật. Tạo hai phương án, mở biểu quyết, dùng hai tài khoản bỏ YES.
6. Kiểm tra lịch chính thức và thông báo. Chạy kiểm tra thời tiết DEMO để mô phỏng cảnh báo mưa có nhãn.
7. Chuyển trưởng nhóm trước khi rời. Xóa thành viên hoặc giải tán nhóm với xác nhận.
8. Đóng/mở app, kiểm tra phiên và lịch đã lưu.

Weather DEMO là dữ liệu mô phỏng. Thiếu nguồn live hiển thị UNKNOWN/MISSING. RULE_BASED được hiển thị khi không cấu hình AI provider. In-app notifications được dùng trong demo.

Catalogue hiển thị 80 điểm Đà Lạt và 40 điểm Vũng Tàu. Vũng Tàu có 23 điểm đã đối chiếu tọa độ OpenStreetMap để hiện marker và gợi ý; 17 điểm còn lại chỉ có trong danh sách. Giá vé, giờ mở cửa và lối vào chưa xác minh được ghi rõ trên giao diện. Dùng Đà Lạt cho hành trình trình diễn chính.

## Dừng và chạy lại

Chạy STOP_DEMO.bat sau khi các thao tác đã lưu xong. Script đóng ứng dụng Đi Chung, export dữ liệu rồi dừng backend và emulator do bộ công cụ quản lý. START_DEMO nhập lại snapshot mới nhất. Các snapshot ở artifacts/demo/runtime/exports, giữ ngoài Git. CHECK_DEMO kiểm tra từng dịch vụ và Socket.IO.

Sau khi dừng cả Firebase Auth Emulator và khởi động lại, ứng dụng có thể yêu cầu đăng nhập lại. Tài khoản và dữ liệu đã lưu được khôi phục. Đóng/mở riêng ứng dụng khi backend đang chạy giữ được phiên đăng nhập.

Phương án biểu quyết có hạn 30 phút. Khi trình diễn ngày hôm sau, tạo phương án mới bằng Tạo lịch thông minh rồi biểu quyết trên phương án vừa tạo. Các phương án cũ được giữ trong lịch sử.

Khi dùng nhóm mẫu có ngày đi cũ, trưởng nhóm mở Trợ lý lập lịch, sửa Ngày cho lịch trình thành 2026-12-08 và bấm Lưu thiết lập chuyến đi trước khi tạo phương án. Demo Đà Lạt mới đã chuẩn bị ngày 2026-12-08. Ứng dụng giữ dữ liệu đã lưu khi khởi động, không tự đổi ngày hoặc thay lịch chính thức.

RESET_DEMO yêu cầu nhập RESET, lưu snapshot hiện tại rồi chuyển lần khởi động kế tiếp sang seed mới. Các snapshot cũ vẫn giữ để khôi phục. Không xóa dữ liệu LDPlayer hay các project Firebase khác.

Máy cần Node 22+, dependencies npm ci, JDK 21, Firebase CLI trong node_modules hoặc npm cache, LDPlayer 9 và quyền ADB. Java có thể chọn qua DEMO_JAVA_HOME. Firebase CLI có thể cài bằng npm install --save-dev firebase-tools khi chuẩn bị máy. Lần chạy đầu cần tải emulator nếu máy chưa có cache.

Log dịch vụ ở artifacts/demo/runtime/services.log. Nếu khởi động lỗi, đọc dòng FAIL và log trước khi thử lại. Tránh đóng máy khi STOP chưa hoàn tất export.
