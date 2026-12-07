# Truy xuất yêu cầu

| Requirement | Implementation | Test Case | Test Result | Evidence |
|---|---|---|---|---|
| WF01 Tài khoản | login/register/profile, auth/* | TC01 | FAIL | [auth-firebase.emulator.test.ts](../../apps/server/test/auth-firebase.emulator.test.ts) |
| WF02 Khám phá | discover/placeDetail, cities, places | TC02 | PARTIAL | [smoke.mjs](../../scripts/smoke.mjs) |
| WF03 Bản đồ | map/itineraryMap, places, groups/:id/place-activity | TC03 | PARTIAL | [map-ui.mjs](../../scripts/map-ui.mjs) |
| WF04 AI Discovery | recommendations, ai/recommendations | TC04 | PARTIAL | [recommendation-contract.mts](../../scripts/recommendation-contract.mts) |
| WF05 Lập lịch | aiSetup/timeline, groups/:id/plans/generate | TC05 | FAIL | [phase2-smoke.mjs](../../scripts/phase2-smoke.mjs) |
| WF06 Quản lý nhóm | groups/members/invite, groups, groups/join | TC06 | FAIL | [phase2-ui.mjs](../../scripts/phase2-ui.mjs) |
| WF07 Wishlist và thảo luận | wishlist/map, wishlist, comments, place feedback | TC07 | PASS | [smoke.mjs](../../scripts/smoke.mjs) |
| WF08 Biểu quyết | vote/proposal, plans/:id/votes | TC08 | PASS | [phase2-smoke.mjs](../../scripts/phase2-smoke.mjs) |
| WF09 Realtime | dashboard/wishlist, Socket.IO group:join, REST refetch | TC09 | PARTIAL | [phase2-smoke.mjs](../../scripts/phase2-smoke.mjs) |
| WF10 Thời tiết | weather/radar, weather/check, alerts, rain-reports | TC10 | PARTIAL | [weather-sql.test.ts](../../apps/server/test/weather-sql.test.ts) |
| WF11 Thông báo | notifications, notifications, notifications/:id/read | TC11 | PARTIAL | [collaboration-firestore.emulator.test.ts](../../apps/server/test/collaboration-firestore.emulator.test.ts) |
| WF12 Vòng đời | settings/profile, auth/me, GET groups | TC12 | PARTIAL | [journey.mjs](../../apps/mobile/tests/journey.mjs) |

| Release requirement | Implementation | Test Case | Test Result | Evidence |
|---|---|---|---|---|
| API production, HTTPS và signing | release-config.cjs và Android Gradle | RC1–7 | PASS cho logic validation; BLOCKED đối với deployment/signing | [Config tests](../../apps/mobile/tests/release-config.test.cjs) |
| APK mới | :app:assembleRelease | AND-01 | BLOCKED | [Checklist](RELEASE_CHECKLIST.md) |
| Đủ quy trình A–F | API/Socket.IO/React Native | E2E A–F | Xem kết quả từng hành trình | [Execution](TEST_EXECUTION_REPORT.md) |

## Đối chiếu PDF Advanced Mobile Programming 07/12/2026

PDF đã đọc từ thư mục môn học.

| Requirement | Implementation | Evidence | Status |
|---|---|---|---|
| Firebase database chính | Firestore catalogue,core qua Admin SDK | Emulator migration và smoke, Docker production env | Cloud BLOCKED |
| Firebase Auth | SDK renewal, SecureStore, backend verify revocation | Auth Emulator 8 tests | Android/cloud PARTIAL |
| Performance Monitoring | Native Firebase perf Gradle plugin, project match check | Production config source | Cloud BLOCKED |
| Ít nhất 20 màn hình | 41 route, 40 route kế thừa | Browser sweep 39 checks và inventory | PARTIAL Android sweep |
| Hai chức năng AI | Discovery và Planner | 4+8 HTTP contract checks | Live provider BLOCKED |
| Realtime hai chiều | Socket.IO room membership và typing, outbox | Multi-client SQL/Firestore smoke | PASS trong QA |
| Index, paging, cache | Firestore indexes và REST cursors, cache catalogue | Emulator regression, wishlist event 0 GET cities | PASS trong QA |
| Android hoạt động | PREVIEW hai ABI, bundled JS | Gradle, ADB cold start | PARTIAL |
| Thuyết trình 10–15 slides | Chưa kiểm chứng trong sprint phát hành | Cần bài thuyết trình của nhóm | UNVERIFIED |
