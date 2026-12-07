# Final Release Sprint ngày 07/12/2026

Mục tiêu hiện tại chuyển sang [demo local LDPlayer](../demo/DEMO_TEST_REPORT.md) cho ngày 08/12/2026. Phần bên dưới ghi lại kết quả đánh giá production của sprint trước.

**NOT READY cho production.** Các thay đổi audit và sprint được giữ trên branch release/final-sprint. Bản PREVIEW dùng API/Firebase Emulator trên máy phát triển và debug signing.

## Nghiệp vụ

| Nghiệp vụ | Trước sprint | Sau sprint | Điều kiện còn thiếu |
|---|---|---|---|
| WF01 tài khoản | FAIL | PARTIAL | SDK refresh và Android restart đạt, email/cloud chưa nghiệm thu |
| WF02 khám phá | PARTIAL | PARTIAL | Danh mục có nguồn, dữ liệu giờ/giá ngoài thực địa còn thiếu |
| WF03 bản đồ | PARTIAL | PARTIAL | Browser 8 checks, GPS và native map sweep đầy đủ chưa nghiệm thu |
| WF04 AI Discovery | PARTIAL | BLOCKED live provider | Thiếu OPENAI_API_KEY |
| WF05 lập lịch | FAIL | PARTIAL | CRUD database và Android save đạt, edit/reopen toàn bộ native chưa đủ bằng chứng |
| WF06 quản lý nhóm | FAIL | PARTIAL | 19 integration SQL/Firestore có membership, native sweep còn thiếu |
| WF07 wishlist/thảo luận | PASS | PASS trong QA | Cloud cutover chưa nghiệm thu |
| WF08 biểu quyết | PASS | PASS trong QA | Giữ phiếu và lịch approved sau membership change |
| WF09 realtime | PARTIAL | PARTIAL | Socket eviction và reconnect QA đạt, Android background toàn bộ chưa nghiệm thu |
| WF10 thời tiết | PARTIAL | PARTIAL | Unit/integration đạt, provider cloud/quota chưa nghiệm thu |
| WF11 thông báo | PARTIAL | PARTIAL | FCM registration/outbox có code, OS delivery cloud chưa nghiệm thu |
| WF12 vòng đời | PARTIAL | PARTIAL | Android Firebase restore và browser offline đạt, handset chưa nghiệm thu |

## Kết quả kiểm thử source cuối

| Bộ kiểm thử | PASS | FAIL | Giới hạn |
|---|---|---|---|
| Server unit | 102 | 0 | 56 emulator cases SKIP trong lệnh này |
| Mobile unit | 87 | 0 | Gồm 7 release config và 2 session retry |
| Firestore Emulator | 48 | 0 | Chạy riêng, gồm migration personal ownership readback |
| Firebase Auth Emulator | 8 | 0 | SDK getIdToken(true), revocation và protected route |
| API contract Firestore | 44 operations / 57 calls | 0 | Manifest cũ, endpoint sprint có smoke riêng |
| Integration Firestore | 19 | 0 | Membership, CRUD, realtime, weather, notifications |
| Web UI source cuối | 39 | 0 | Browser |
| Browser map / planner | 8 / 10 | 0 | Bundle sprint, không thay Android testing |
| Hành trình B/D | 2 | 0 | Ba tài khoản, database readback và offline |
| TypeScript | 2 workspaces | 0 | Source cuối |
| Native build | APK, AAB, lintRelease | 0 | PREVIEW, hai ABI |

Tổng base unit/emulator là 245 PASS, 0 FAIL. Các số HTTP operations, browser checks và build được ghi riêng để tránh cộng trùng coverage. SQL/AI/phase2 regression cuối được lưu tại artifacts/sprint-final-test-*.log. API tests không xác nhận chất lượng model thật.

Đo loopback 10 mẫu mỗi endpoint trong phiên có emulator/build cùng chạy, p50/max ms lần lượt health 9,2/25,5, cities 11,8/24,3, places 31,1/53,0, group 80,8/360,9. Wishlist invalidation tạo 0 GET cities và 1 GET group detail. Chưa nghiệm thu tải cloud.

## Android

APK PREVIEW cài độc lập với JS bundle. Pixel 9 QA x86_64 chạy đăng nhập tài khoản Auth Emulator, khôi phục đúng tài khoản sau force-stop và lưu lịch qua giao diện, đọc lại từ Firestore bằng REST thành công. Logcat và UI dumps lưu ở artifacts/sprint-device. Emulator từng có System UI ANR trước khi mở lại. Kiểm thử toàn bộ nghiệp vụ native, mất mạng Android, quyền GPS, FCM và điện thoại ARM64 vật lý còn UNVERIFIED.

Artifact APK ở artifacts/release/DiChung-1.0.0-universal-preview.apk, 44,855,828 byte, versionName 1.0.0, versionCode 1, variant release, profile PREVIEW, ABI arm64-v8a và x86_64. SHA-256 38d25a065344d2fbcfb897f6992c807f4c89438cb38f705a5befc87c2d9aea0a.

AAB ở artifacts/release/DiChung-1.0.0-preview.aab. Build log artifacts/sprint-final-gradle.log đạt assembleRelease, bundleRelease và lintRelease. Chữ ký xác minh là Android Debug. API emulator-only http://10.0.2.2:4012, Auth Emulator http://10.0.2.2:19412, project demo-di-chung-device. APK này cần backend/emulator QA đang chạy.

## Blockers và điều kiện cần cung cấp

- Firebase cloud BLOCKED. Cần project được phép truy cập, cấu hình public Firebase app, google-services.json đúng vn.dichung.travel, Admin identity, Rules/indexes triển khai và quyền xem Performance Console.
- AI provider thật BLOCKED. Cần OPENAI_API_KEY trong server secret environment, model được cấp quyền và giới hạn chi phí. Key giữ ngoài Git/mobile bundle.
- Backend HTTPS BLOCKED. Cần host/deployment account được phép, public HTTPS URL, CORS và credentials server. Dockerfile và health check đã chuẩn bị. Docker engine local chưa chạy, container runtime UNVERIFIED.
- Signing production BLOCKED. Cần keystore distribution và biến ký trong môi trường riêng.
- SEC-DEP-01 P1 OPEN. npm audit có 29 findings gồm 10 high và 19 moderate. Gợi ý sửa yêu cầu đổi phiên bản lớn, gồm Expo/Firebase/Socket.IO, cần đánh giá tương thích. Source secret scan PASS không thay cho xử lý dependency.
- Kiểm thử thiết bị thật, FCM delivery, GPS và đầy đủ native workflows UNVERIFIED.

Rubric PDF yêu cầu Firebase chính, Performance Monitoring, ít nhất 20 màn hình, hai tính năng AI và Android. Source có 41 route, Firestore adapters và hai tính năng AI. Firebase cloud, Performance Console và hai model AI thật còn thiếu chứng cứ. Xem REQUIREMENTS_TRACEABILITY_MATRIX.md.

## Git và bàn giao

Remote https://github.com/tungvucit23-rgb/project-CSW434.git, repository root D:/CSW 437/PROJECT, branch release/final-sprint. Commit/push bằng lịch sử bình thường. Artifact, emulator data, signing và credentials được gitignore. Các API sprint bổ sung nằm trong docs/team/API_CONTRACT.md, env và deployment trong docs/team/ENV_SETUP.md. Bộ kiểm tra bàn giao đạt 8/8 sau cập nhật coverage 41 route và snapshot TypeScript.

Frontend tiếp tục UI/native acceptance và Auth adapter. Backend xử lý dependency high và nghiệm thu API/FCM trên HTTPS. Database phụ trách project Firebase thật, IAM, Rules/indexes, migration, seed và Performance Console. Chỉ xét READY khi các gate mở nêu trên có bằng chứng đạt.
