# Ca kiểm thử theo nghiệp vụ

Tiền điều kiện chung: database QA đã seed, backend Express, ba danh tính độc lập, nguồn dữ liệu API. Test UI Mock được ghi riêng. DB verification qua GET là xác minh qua repository; các test repository có thể đọc document/hàng trực tiếp. PARTIAL là đã kiểm tra một phần, không phải PASS toàn bộ.

## TC01 — Tài khoản

- Thao tác và biên: Đăng ký → đăng nhập → đổi tên → đọc lại /me. Sai mật khẩu, email trùng, Bearer thiếu/hết hạn.
- Mong đợi và dữ liệu đối chiếu: Token xác thực đúng UID. SQL legacy và Auth Emulator có test đăng ký, đổi mật khẩu và thu hồi phiên. 401 đưa client về đăng nhập.
- Kết quả cho toàn bộ yêu cầu: **FAIL**. Không có refresh token tự động trên mobile, chưa kiểm tra email reset ngoài emulator.
- [Kịch bản thực thi](../../apps/server/test/auth-firebase.emulator.test.ts)

## TC02 — Khám phá

- Thao tác và biên: Đăng nhập, đổi thành phố, tìm có/không dấu, lọc tới tập rỗng, mở chi tiết rồi quay lại.
- Mong đợi và dữ liệu đối chiếu: 80 điểm Đà Lạt có nguồn trong seed mới, 40 bản ghi Vũng Tàu. ID cũ chưa xác minh tọa độ có thông báo và không tạo marker.
- Kết quả cho toàn bộ yêu cầu: **PARTIAL**. Chưa xác minh giờ mở cửa, ảnh và tình trạng kinh doanh ngoài thực địa.
- [Kịch bản thực thi](../../scripts/smoke.mjs)

## TC03 — Bản đồ

- Thao tác và biên: Chọn marker, tìm ga, ẩn rồi mở lại iframe, ép tile lỗi và thử lại.
- Mong đợi và dữ liệu đối chiếu: UI web hiển thị 80 marker, giữ lựa chọn, đọc lại rating qua API. Pixel 9 vào được bản đồ trong smoke trước đó.
- Kết quả cho toàn bộ yêu cầu: **PARTIAL**. GPS bị từ chối và mạng tile trên điện thoại thật chưa có bằng chứng.
- [Kịch bản thực thi](../../scripts/map-ui.mjs)

## TC04 — AI Discovery

- Thao tác và biên: Chọn ngân sách, sở thích và thành phố. Gửi ID sai, provider lỗi hoặc không có địa điểm đạt điều kiện.
- Mong đợi và dữ liệu đối chiếu: Chỉ trả địa điểm trong catalogue; ghi rõ engine và lý do fallback. Đọc lại nhóm xác nhận discovery không tự tạo plan.
- Kết quả cho toàn bộ yêu cầu: **PARTIAL**. Chưa nghiệm thu độ phù hợp của model thương mại.
- [Kịch bản thực thi](../../scripts/recommendation-contract.mts)

## TC05 — Lập lịch

- Thao tác và biên: Leader chọn điểm, đặt giờ/ngân sách, tạo đề xuất, kiểm tra timeline. Thử ID sai và cửa sổ không khả thi.
- Mong đợi và dữ liệu đối chiếu: Timeline được kiểm tra phía server và đọc lại qua plans/:id. Thao tác chỉnh sửa lịch cá nhân thủ công chưa có trong API.
- Kết quả cho toàn bộ yêu cầu: **FAIL**. Thiếu CRUD lịch cá nhân và sửa thứ tự thủ công.
- [Kịch bản thực thi](../../scripts/phase2-smoke.mjs)

## TC06 — Quản lý nhóm

- Thao tác và biên: A tạo nhóm, B/C tham gia bằng mã, sửa ngân sách; thử thành viên thực hiện tác vụ leader.
- Mong đợi và dữ liệu đối chiếu: Group detail đọc lại đủ ba thành viên; đổi constraint làm plan cũ mất hiệu lực. Luồng mời hiện dùng mã.
- Kết quả cho toàn bộ yêu cầu: **FAIL**. Thiếu rời nhóm, xóa thành viên, giải tán và từ chối lời mời.
- [Kịch bản thực thi](../../scripts/phase2-ui.mjs)

## TC07 — Wishlist và thảo luận

- Thao tác và biên: Thêm cùng điểm hai lần, sửa ghi chú; gửi điểm 0, 6, 1.5; hai thành viên chấm 5/3; sửa/xóa comment của mình, thử ở nhóm khác.
- Mong đợi và dữ liệu đối chiếu: Kiểm tra hai lượt, trung bình 4; bình luận phân trang 20+3, nhóm khác rỗng; đọc lại sau sửa/xóa.
- Kết quả cho toàn bộ yêu cầu: **PASS**. Nghiệm thu dữ liệu demo. Đã kiểm thử migration trên emulator; cutover dữ liệu production chưa nghiệm thu.
- [Kịch bản thực thi](../../scripts/smoke.mjs)

## TC08 — Biểu quyết

- Thao tác và biên: Ba thành viên, một YES gửi lại, thêm YES thứ hai; thử bỏ phiếu sau khi đóng.
- Mong đợi và dữ liệu đối chiếu: Một phiếu giữ nguyên lịch. Hai trên ba áp dụng đúng proposal, kết quả được đọc lại từ nhóm.
- Kết quả cho toàn bộ yêu cầu: **PASS**. Không có thao tác rời nhóm để kiểm tra phiếu sau khi rời trong UI.
- [Kịch bản thực thi](../../scripts/phase2-smoke.mjs)

## TC09 — Realtime

- Thao tác và biên: Kết nối hai socket, thay đổi wishlist, ngắt rồi nối lại. Kiểm tra phòng của người ngoài.
- Mong đợi và dữ liệu đối chiếu: Client nhận cập nhật sau khi vào lại phòng, REST trả trạng thái đã lưu; từ chối join trái quyền.
- Kết quả cho toàn bộ yêu cầu: **PARTIAL**. Chưa bao phủ mọi hoán vị event trễ/mất trong Android background.
- [Kịch bản thực thi](../../scripts/phase2-smoke.mjs)

## TC10 — Thời tiết

- Thao tác và biên: Tạo mưa DEMO, kiểm tra điều kiện tạo đề xuất, quá hạn dự báo, thiếu nguồn và GPS không đủ chính xác.
- Mong đợi và dữ liệu đối chiếu: Hệ thống tách thời tiết mô phỏng, giữ nguyên lịch đang áp dụng trước khi có đa số.
- Kết quả cho toàn bộ yêu cầu: **PARTIAL**. Chưa xác minh chất lượng và quota của mọi provider thực.
- [Kịch bản thực thi](../../apps/server/test/weather-sql.test.ts)

## TC11 — Thông báo

- Thao tác và biên: A tạo plan, B đọc danh sách, mở proposal và đánh dấu đã đọc; kiểm tra quyền người nhận.
- Mong đợi và dữ liệu đối chiếu: Có thông báo trong app và liên kết proposal. SQL/Firestore có kiểm tra owner và idempotence.
- Kết quả cho toàn bộ yêu cầu: **PARTIAL**. Chưa có bằng chứng push hệ điều hành, cold-start/tái cấp device token.
- [Kịch bản thực thi](../../apps/server/test/collaboration-firestore.emulator.test.ts)

## TC12 — Vòng đời

- Thao tác và biên: Đăng nhập, chuyển nền, mở lại, đổi nguồn, đăng xuất và thử mở route bảo vệ.
- Mong đợi và dữ liệu đối chiếu: Client xóa session khi đăng xuất, refetch khi kết nối lại. Tách cache theo nguồn, URL và thế hệ.
- Kết quả cho toàn bộ yêu cầu: **PARTIAL**. Chưa chứng minh mọi luồng restart/offline trên thiết bị vật lý.
- [Kịch bản thực thi](../../apps/mobile/tests/journey.mjs)

## Final Release Sprint 07/12/2026

Bổ sung smoke membership invitation accept/decline/revoke, transfer, leave/remove/dissolve, socket eviction và kiểm lịch đã duyệt còn hai phiếu. Personal test tạo, sửa thứ tự/thời lượng/ngân sách/giờ, đọc lại database, xung đột revision, ownership và xóa. Auth SDK test getIdToken(true) gọi protected route.
