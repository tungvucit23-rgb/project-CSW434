# Ma trận chức năng

| Feature ID | Business Feature | Screen | API | Database | Test Case | Status | Evidence | Remaining Issues |
|---|---|---|---|---|---|---|---|---|
| WF01 | Tài khoản | login/register/profile | auth/* | users, Firebase Auth | TC01 | PARTIAL | [Test](../../apps/server/test/auth-firebase.emulator.test.ts) | Firebase SDK refresh và Auth Emulator đạt. Android restart/cloud còn cần nghiệm thu đầy đủ. |
| WF02 | Khám phá | discover/placeDetail | cities, places | cities, places | TC02 | PARTIAL | [Test](../../scripts/smoke.mjs) | Chưa xác minh giờ mở cửa, ảnh và tình trạng kinh doanh ngoài thực địa. |
| WF03 | Bản đồ | map/itineraryMap | places, groups/:id/place-activity | places, placeRatings | TC03 | PARTIAL | [Test](../../scripts/map-ui.mjs) | GPS bị từ chối và mạng tile trên điện thoại thật chưa có bằng chứng. |
| WF04 | AI Discovery | recommendations | ai/recommendations | places, aiExecutions | TC04 | PARTIAL | [Test](../../scripts/recommendation-contract.mts) | Chưa nghiệm thu độ phù hợp của model thương mại. |
| WF05 | Lập lịch | aiSetup/timeline | groups/:id/plans/generate | plans, plan_items | TC05 | PARTIAL | [Test](../../scripts/phase2-smoke.mjs) | Personal CRUD database đạt trên SQL, có Firestore storage. UI Android và AI cloud còn cần nghiệm thu. |
| WF06 | Quản lý nhóm | groups/members/invite | groups, groups/join | groups, members | TC06 | PARTIAL | [Test](../../scripts/phase2-ui.mjs) | Membership SQL/Firestore smoke đạt trước source cuối. Có invitation/leave/remove/transfer/dissolve. Android sweep còn thiếu. |
| WF07 | Wishlist và thảo luận | wishlist/map | wishlist, comments, place feedback | wishlist, comments, votes của rating | TC07 | PASS | [Test](../../scripts/smoke.mjs) | Nghiệm thu dữ liệu demo. Đã kiểm thử migration trên emulator; cutover dữ liệu production chưa nghiệm thu. |
| WF08 | Biểu quyết | vote/proposal | plans/:id/votes | ballots, plans, groups.currentPlanId | TC08 | PASS | [Test](../../scripts/phase2-smoke.mjs) | Không có thao tác rời nhóm để kiểm tra phiếu sau khi rời trong UI. |
| WF09 | Realtime | dashboard/wishlist | Socket.IO group:join, REST refetch | outbox, wishlist, ballots | TC09 | PARTIAL | [Test](../../scripts/phase2-smoke.mjs) | Chưa bao phủ mọi hoán vị event trễ/mất trong Android background. |
| WF10 | Thời tiết | weather/radar | weather/check, alerts, rain-reports | weatherSnapshots, weatherChecks, alerts | TC10 | PARTIAL | [Test](../../apps/server/test/weather-sql.test.ts) | Chưa xác minh chất lượng và quota của mọi provider thực. |
| WF11 | Thông báo | notifications | notifications, notifications/:id/read | users/*/notifications | TC11 | PARTIAL | [Test](../../apps/server/test/collaboration-firestore.emulator.test.ts) | Chưa có bằng chứng push hệ điều hành, cold-start/tái cấp device token. |
| WF12 | Vòng đời | settings/profile | auth/me, GET groups | SecureStore, localStorage, users | TC12 | PARTIAL | [Test](../../apps/mobile/tests/journey.mjs) | Chưa chứng minh mọi luồng restart/offline trên thiết bị vật lý. |
