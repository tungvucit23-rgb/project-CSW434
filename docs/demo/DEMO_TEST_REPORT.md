# Kết quả nghiệm thu LDPlayer ngày 07/12/2026

Ghi chú cập nhật AI: bảng và checksum dưới đây là baseline trước tích hợp Gemini. APK hiện tại đối chiếu artifacts/demo/APK_METADATA.json; nghiệm thu model thật và giới hạn xem [REAL_AI_ACCEPTANCE](../qa/REAL_AI_ACCEPTANCE.md). Không dùng các ảnh RULE_BASED cũ làm chứng cứ Gemini.

**DEMO READY cho một LDPlayer và một browser client cộng tác trên máy Windows hiện tại.**

## Môi trường và artifact

LDPlayer 9 tại C:/LDPlayer/LDPlayer9, Android 9, serial emulator-5554. ABI được đọc qua ADB gồm x86_64, x86, arm64-v8a và các ABI tương thích. APK cuối có arm64-v8a và x86_64, JS bundle nhúng, version 1.0.0/code 1, variant release, profile local-demo và Android Debug signing.

APK ở artifacts/demo/DiChung-1.0.0-LDPlayer-Demo.apk, 44.855.816 byte. SHA-256 f8b60fba3fa36144a0ae8901ce78744aa3c1ec132797636e1ad694aedac7808d. apksigner verify trả 0.

API và Socket.IO dùng http://127.0.0.1:4020. Firebase Auth Emulator dùng 127.0.0.1:19420, Firestore 127.0.0.1:18420, project demo-di-chung-ldplayer. ADB reverse đã được thực thi và kiểm chứng bằng đăng nhập, đọc catalogue và ghi dữ liệu từ APK. Các dịch vụ chỉ bind loopback.

## Kết quả đã thực thi

| Kiểm tra | Kết quả | Bằng chứng local |
|---|---|---|
| Build APK cuối | PASS | artifacts/demo/final-build.log |
| ABI, bundle và chữ ký | PASS | APK_METADATA.json và apksigner |
| CHECK_DEMO | PASS 7 nhóm kiểm tra | final-start.log, final-restart.log |
| Tài khoản demo | PASS | Ba Firebase Auth accounts và Firestore profiles |
| Đăng ký, đăng xuất, sửa hồ sơ, đổi mật khẩu và đăng nhập lại | PASS trên LDPlayer, tài khoản .test riêng | native/registered-final.xml, profile-saved-final.xml, password-changed-final.xml, password-relogin-final.xml; account-verification.log |
| Khôi phục mật khẩu | PASS gửi yêu cầu từ LDPlayer, Auth Emulator có PASSWORD_RESET OOB | native/forgot-native-final.xml; account-verification.log |
| Đăng nhập và mở lại riêng APK | PASS trên LDPlayer | native/session-reopen.xml |
| Bản đồ Đà Lạt, marker, bộ lọc, tìm Xuan | PASS trên LDPlayer | native/map.xml, search.xml, place.xml |
| Vũng Tàu: 40 bản ghi, 23 marker có nguồn | PASS trên LDPlayer và API | native/vungtau-list.xml, vungtau-map.xml, vungtau-map.png |
| Chi tiết địa điểm | PASS trên LDPlayer | native/detail.xml |
| AI Discovery | PASS trên LDPlayer, RULE_BASED, 6 gợi ý | native/final-recommendations.xml |
| Discovery Vũng Tàu | PASS trên LDPlayer, RULE_BASED, 6 gợi ý | native/vungtau-ai-result.xml |
| Planner và bản đồ timeline | PASS trên LDPlayer | native/planner-result.xml, proposal.xml |
| Cá nhân tạo/sửa/lưu | PASS trên LDPlayer và đọc lại Firestore | persistence-before.log, persistence-after.log |
| Tạo nhóm và gửi lời mời | PASS từ LDPlayer A | native/invite-sent.xml |
| Nhận lời mời | PASS browser B | invitation-ui.log |
| Comment và bỏ phiếu | PASS từ LDPlayer A | native/voted.xml |
| Phê duyệt qua hai client | PASS A trên LDPlayer, B trên browser | cross-client.log, cross-client.json |
| Cập nhật APPROVED và thông báo | PASS trên LDPlayer | native/approved.xml, notifications.xml |
| Xóa, chuyển trưởng nhóm, rời nhóm | PASS trên LDPlayer | native/remove-confirm.xml, transfer-confirm.xml, left-group.xml |
| Giải tán và thu hồi quyền | PASS browser B và REST 404 | membership-ui.log |
| Thời tiết DEMO | PASS trên LDPlayer, có nhãn giả lập | native/weather.xml |
| Tám hành trình API, gồm Discovery Vũng Tàu | 8 PASS, 0 FAIL | demo-api-tests.log |
| 80 Đà Lạt, 40 Vũng Tàu | PASS, đọc qua API Firestore | demo-api-tests.log |
| 41 route | 41 PASS render trên browser dùng API local | browser-final.log, browser-routes.json |
| Browser SDK persistence | PASS sau reload | browser-final.log |
| Unit mobile source cuối | 87 PASS, 0 FAIL | mobile-final.log |
| Unit server source cuối | 104 PASS, 0 FAIL; 56 emulator tests bỏ qua trong lệnh unit | server-final.log |
| Firestore và Firebase Auth Emulator | 48 + 8 PASS, 0 FAIL, chạy riêng trên emulator | firebase-final.log |
| TypeScript | PASS mobile và server | Lệnh npm run typecheck |
| Seed lặp lại | PASS, không trùng IDs | seed-idempotence.log, seed-idempotence.json |
| STOP/START | PASS, Auth identity, nhóm và lịch cá nhân không đổi | final-stop.log, final-restart.log, persistence-after.log |
| Logcat AndroidRuntime/ReactNativeJS | Không có dòng crash trong log đã thu | native/logcat-final.log |

Bộ unit/emulator cuối gồm 247 test đạt (104 server, 87 mobile, 48 Firestore, 8 Auth); tăng hai test nguồn tọa độ Vũng Tàu so với sprint trước. Các test được ghi theo từng bộ, không cộng route render và HTTP journeys vào một số coverage tổng.

41 route đã được kiểm tra bằng browser. Kiểm thử native tập trung các luồng chính nêu trong bảng, chưa có checklist thao tác riêng cho mọi nút của cả 41 route trên LDPlayer.

## Sửa lỗi trong đợt demo

- Dùng ADB reverse cho endpoint loopback đã kiểm chứng trên LDPlayer. APK được build riêng theo network này.
- Seed lịch cá nhân dùng địa điểm còn hiển thị trong catalogue, xử lý lỗi 422 do wishlist cũ chứa điểm đã retired.
- Export qua Emulator Hub và kiểm manifest Auth/Firestore để xử lý Firebase CLI trên Node 24 bị assertion khi thoát sau export thành công.
- Browser dùng persistence chính thức của Firebase SDK để phục hồi phiên sau reload.
- AI Discovery chuyển sang kết quả từ đầu danh sách, giữ nhãn RULE_BASED và DEMO.
- Catalogue Vũng Tàu giữ nguyên 40 IDs, sửa tọa độ cho 23 điểm đối chiếu được với OpenStreetMap. Nguồn được lưu offline trong apps/server/data/vungtau-osm-sources.json, có script tái tạo; metadata được giữ khi ghi sang Firestore. Seed không sửa dữ liệu nghiệp vụ đã lưu.
- START kiểm checksum, sức khỏe dịch vụ, ABI, ADB reverse và Socket.IO. STOP lưu snapshot, chờ emulator dừng và quản lý riêng các tiến trình demo.

## Giới hạn khi trình bày

- Sau khi dừng cả Auth Emulator rồi khởi động lại, có thể cần đăng nhập lại. Đã xác minh tài khoản và dữ liệu Firestore được nhập lại đúng. Đóng/mở riêng APK khi backend đang chạy giữ được phiên.
- Auth Emulator không gửi email thật. Đã kiểm chứng yêu cầu khôi phục tạo mã OOB, chưa nghiệm thu mở email và hoàn tất reset qua hộp thư thật. Mã OOB tạm thời không được export/import; gửi lại yêu cầu nếu đã khởi động lại emulator. Tài khoản, mật khẩu mới và hồ sơ đã được kiểm chứng giữ nguyên. Ba địa chỉ @dichung.demo được bảo vệ, không cho tự đăng ký hoặc đổi mật khẩu; dùng tài khoản .test riêng để kiểm thử các thao tác này.
- Dùng một LDPlayer cùng browser B để cộng tác. Chưa mở nhiều instance LDPlayer cùng lúc.
- AI dùng RULE_BASED. Thời tiết nhóm DEMO có nhãn mô phỏng. Thông báo trong ứng dụng là luồng trình diễn.
- Một số địa điểm thiếu ảnh, giá vé hoặc giờ mở cửa có fallback và nhãn chưa có thông tin. Tiles bản đồ và ảnh từ Internet cần mạng.
- Vũng Tàu còn 17 điểm chưa có tọa độ đối chiếu, vẫn có trong danh sách nhưng không đặt marker và không đưa vào gợi ý cần tọa độ. Tâm bounding box OSM không phải cổng vào; sourceTimestamp của snapshot này là thời điểm truy xuất nguồn, không phải ngày khảo sát. Chưa xác minh thực địa, giá vé và giờ hoạt động.
- Phương án có hạn 30 phút. Tạo phương án mới khi biểu diễn ngày hôm sau.
- RESET yêu cầu người dùng gõ RESET. Đã kiểm nhánh hủy và xác nhận snapshot không đổi; chưa thực thi nhánh reset thật trên bộ dữ liệu bàn giao. Snapshot cũ vẫn được lưu.
- APK và snapshot giữ tại máy, được gitignore. Source, BAT và tài liệu được bàn giao trong repository.

Mở [hướng dẫn demo](DEMO_GUIDE.md) và [tài khoản](DEMO_ACCOUNTS.md). Mục tiêu nghiệm thu ở đây là demo local cho ngày 08/12/2026.

Nguồn tọa độ: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), dữ liệu theo [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Snapshot đã lưu được dùng offline; ứng dụng không gọi Nominatim để tìm kiếm trực tiếp.
