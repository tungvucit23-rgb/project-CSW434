# Kế hoạch kiểm thử và tái lập
Mỗi suite dùng Node 22+, npm ci ở root. Cần SDK Android/JDK 21 cho build, Java và Firebase CLI cho emulator. Không chỉ định production project hoặc dữ liệu người dùng cho test. Test Firebase migration xóa dữ liệu của emulator demo riêng.

| Thứ tự | Thiết lập và lệnh | Bằng chứng cần giữ |
|---|---|---|
| 1 | npm ci; npm run typecheck; npm test; npm test -w @di-chung/mobile | Phiên bản lockfile, tổng pass/fail/skip. Các emulator test skip ở lượt mặc định được chạy riêng. |
| 2 | npm run test:api-contract; npm run test:integration; npm run test:phase2 | Đối chiếu schema, ghi rồi đọc lại, vote, phân quyền và reconnect. |
| 3 | Firebase Emulator project demo; chạy test:firestore và test:auth-firebase ở workspace server, sau đó test:api-contract:firebase và test:firebase tại root | Dùng cùng project ID cho CLI, GOOGLE_CLOUD_PROJECT và GCLOUD_PROJECT; không chạy song song các suite có reset dữ liệu. |
| 4 | npm run test:llm; npm run test:discovery-contract; chạy test/discovery.test.ts | Lưu seed, loại provider và trạng thái fallback. |
| 5 | Export web API với URL cổng 4000, chạy npm run preview:ui, sau đó test:ui, test:map, test:phase2-ui và node scripts/release-journeys.mjs | Preview có DB riêng trong bộ nhớ; suite tạo người dùng QA. Khi quota request được chạm, dùng preview mới hoặc chờ hết cửa sổ. |
| 6 | node scripts/release-perf.mjs trong preview trước/sau thay đổi | p50, max và số request trên một sự kiện. |
| 7 | Build preview bằng Gradle, cài APK bằng adb install -r, đăng nhập, mở map, vote, background/foreground, force-stop rồi mở lại | SHA-256 của đúng APK, ABI, Android version, log và kết quả native riêng. |
| 8 | Kiểm tra health và các luồng trên URL HTTPS đã triển khai; kiểm signing phân phối và thiết bị vật lý | Chỉ phê duyệt release nếu toàn bộ gate đạt. |

Các case từng nghiệp vụ nằm trong [Test cases](TEST_CASES.md). PASS của kịch bản test double không thay thế pass của provider thật.

## Final Release Sprint 07/12/2026

Chạy source cuối bằng unit server/mobile, Auth và Firestore Emulator riêng, API contracts SQL/Firestore, smoke ba client và UI browser. Android cần nghiệm thu trên APK PREVIEW dùng project demo-di-chung-device, API 4012 và Auth Emulator 19412.
