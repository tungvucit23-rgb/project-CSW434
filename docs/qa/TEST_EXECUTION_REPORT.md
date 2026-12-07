# Kết quả thực thi 05/12/2026
Mốc ban đầu 3de756f. Mã QA đang ở working tree. Các bộ có phạm vi giao nhau; không cộng số lời gọi HTTP, số route, số suite và số test thành một tỷ lệ coverage duy nhất.

| Bộ kiểm tra | PASS | FAIL ở lượt thành công cuối | Phạm vi / điểm chưa xác minh |
|---|---:|---:|---|
| Unit server ban đầu | 80 | 0 | 54 emulator test skip khi không bật emulator. |
| Firestore regression | 48 | 0 | Gồm kiểm tra mới migrate SQL rating, tổng điểm và phiếu cá nhân. |
| Firebase Auth Emulator | 7 | 0 | Lượt đầu 6 fail do project mismatch; chạy lại sau sửa cấu hình đã đạt. |
| Mobile unit | 78 | 0 | Chạy trước thay đổi cache cuối; 7 test release config được chạy riêng sau đó. |
| Release config | 7 | 0 | Kiểm tra cấu hình offline, chưa ký bản production. |
| Discovery unit | 34 | 0 | Gồm 21 case mới và 13 case cũ trùng với unit server. |
| Provider test double | 4 + 8 | 0 | Planner + Discovery. Model thương mại chưa được kiểm tra. |
| SQL / Firestore API contract | 44 / 44 operation | 0 | 57 lời gọi trên mỗi backend. |
| SQL / Firestore integration | 17 / 17 | 0 | Bao gồm đọc lại qua API, membership và Socket.IO. |
| Nghiệp vụ Phase 2 | 9 | 0 | Lượt chạy lại sau khi file repository đã có đầy đủ. |
| Web API, bản đồ, UI planner | 39 + 8 + 10 | 0 | Một lượt planner bị HTTP 429; lượt chạy lại đạt. |
| B và D bổ sung | 2 | 0 | Ba tài khoản, hai phương án, offline transport và readback. |

**Kịch bản A–F**

| Case | Kết quả | Đã kiểm / thiếu |
|---|---|---|
| A cá nhân | FAIL | Đăng ký, khám phá và bản đồ có test. Thiếu tạo, sửa, lưu lịch cá nhân theo đúng yêu cầu. |
| B nhóm | PASS | Hai phương án, hai phiếu hợp lệ của ba tài khoản; cả ba đọc lại cùng currentPlanId và notification. |
| C mưa | PARTIAL | Mưa dẫn đến cảnh báo/đề xuất. Test bảo vệ lịch chính thức; chưa test trọn vòng trên một điện thoại với forecast thật. |
| D offline | PARTIAL | Ngắt mạng trình duyệt khi ghi, khôi phục phiên, kiểm bình luận đã nhận lưu đúng một lần. Chưa test offline sau server commit nhưng trước khi có ACK. |
| E phân quyền | PARTIAL | Test phòng socket, group, quyền tác giả và voting. Chưa có UI thay role để kiểm toàn bộ chuỗi. |
| F AI lỗi | PARTIAL | Test double trả lỗi, output sai và disconnect; fallback rõ engine. Thiếu bước tiếp tục chỉnh lịch cá nhân thủ công. |

Theo **12 workflow**, 2 PASS, 3 FAIL, 7 PARTIAL. Các điều kiện **BLOCKED** gồm HTTPS triển khai, ký/phát hành và hồi quy có quyền hệ thống sau thay đổi cuối. **UNVERIFIED** gồm thiết bị vật lý, push hệ điều hành, billing/read-write cloud, pin, TalkBack và live AI. Chưa thu thập tỷ lệ line/branch coverage.

Evidence trên máy build trong `artifacts/`: release-{unit,ai-quality,llm,discovery,contract-sql,integration-sql,phase2,ui,map,voting-retest,journeys}.log, release-firebase-retest.log, release-db-regression.log, release-perf-before.log. Tệp log thô được ignore để tránh lộ dữ liệu phiên. [Test plan](TEST_PLAN.md) có cách tái lập.

## Final Release Sprint 07/12/2026

Source cuối đạt TypeScript cả hai workspace, server 102 PASS và 56 SKIP do emulator suite chạy riêng, mobile 87 PASS. Web export đạt. UI browser 39 PASS. Hành trình B/D ba tài khoản và offline đạt. Hiệu năng wishlist event đạt 0 GET cities, 1 GET group detail. Chi tiết Firebase/build/Android cuối ở FINAL_RELEASE_REPORT. Kết quả cũ giữ làm lịch sử, không cộng trùng số tests.
