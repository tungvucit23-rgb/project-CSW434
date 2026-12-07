# Đi Chung — kịch bản chính cho 3 máy

Phạm vi chốt theo yêu cầu mới: **3 LDPlayer, 3 tài khoản Firebase độc lập**. Không khởi động thêm máy số 4–5. Dùng Presenter Mode khi thuyết trình; Full Auto dùng để chạy thử hoặc trình diễn liền mạch.

| Thiết bị | Nhân vật | Trách nhiệm |
|---|---|---|
| Máy 1 — Owner | Minh Anh | Tạo nhóm, mời thành viên, gọi AI, quan sát realtime, bỏ phiếu cuối để đạt 2/3 |
| Máy 2 — Member A | Hoàng Nam | Khám phá thiên nhiên, góp wishlist/bình luận, xem bản đồ lịch chung, tạo lịch cá nhân |
| Máy 3 — Member B | Thảo Vy | Khám phá ăn uống, góp địa điểm trong nhà, bỏ phiếu độc lập, nhận thông báo và xem thời tiết |

Ba cửa sổ đặt cạnh nhau; thanh Demo Studio ở phía trên. Bấm Tile Devices để bố trí lại, Focus để ưu tiên vị trí của một máy với kích thước tối đa vừa màn hình. Release Windows bỏ ghim khi cần dùng desktop.

## Trước khi thuyết trình

Mở `artifacts/demo-presentation/PREPARE_PRESENTATION.bat`. Chờ backend, Firebase và đủ ba serial ADB sẵn sàng. Không mở thêm máy ảo thủ công. Dashboard tại <http://127.0.0.1:4030>.

Để tạo lượt demo sạch sau một lượt đã hoàn thành: dùng Reset Demo, nhập `RESET`, chờ READY, chọn Presenter rồi Start. Reset lưu checkpoint và snapshot rồi tạo mã lượt mới, giữ nguyên mọi nhóm và lịch trình; tài khoản chưa đăng nhập vẫn ở Login để Scene 01 xử lý. Không reset database toàn cục.

## Mười scene

| Scene | Máy 1 — Owner | Máy 2 — Member A | Máy 3 — Member B | Điều cần chứng minh |
|---|---|---|---|---|
| 01. Đăng nhập | Đăng nhập Minh Anh | Đăng nhập Hoàng Nam | Đăng nhập Thảo Vy | Ba email/UID riêng, không mirror một phiên |
| 02. Khám phá | Mở bản đồ 80 điểm Đà Lạt | Tìm thiên nhiên bằng tiếng Việt | Tìm cafe/ăn uống | Cùng catalogue thật, mỗi máy thao tác khác nhau |
| 03. Tạo nhóm | Tạo chuyến đi ngày hợp lệ, ngân sách 500.000đ/người; mời hai thành viên | Nhận và chấp nhận lời mời; lưu sở thích | Nhận và chấp nhận lời mời; lưu sở thích | Nhóm có đúng ba thành viên trong REST và Firestore |
| 04. Wishlist | Giữ nguyên màn hình để quan sát danh sách cập nhật | Đề xuất Hồ Xuân Hương; gửi bình luận tiếng Việt | Đề xuất Bảo tàng Lâm Đồng làm lựa chọn trong nhà | Cộng tác thật, dữ liệu không trùng, đúng tác giả |
| 05. AI thật | Chạy AI Discovery, tạo hai phương án để so sánh | Giữ giao diện nhóm và xem phương án mới | Giữ giao diện nhóm và xem phương án mới | Chỉ trưởng nhóm gọi Planner; hiện đúng GEMINI/OPENAI/RULE_BASED |
| 06. Biểu quyết | Mở màn hình vote và chưa bỏ phiếu | Bỏ NO | Bỏ YES | Owner thấy số phiếu đổi realtime; 1 YES/1 NO chưa đạt đa số |
| 07. Phê duyệt | Bỏ YES cuối cùng; mở timeline chính thức | Xem bản đồ lịch chung | Mở thông báo nhận lịch đã duyệt | Đủ 2/3 YES; backend tự áp dụng theo quy tắc, không dùng nút duyệt giả |
| 08. Mưa DEMO | Kích hoạt Giả lập mưa; mở phương án điều chỉnh | Xem cảnh báo thời tiết | Xem cảnh báo thời tiết của cùng nhóm | Mưa có nhãn DEMO; đề xuất mới vẫn chờ vote, không thay lịch chính thức |
| 09. Lịch cá nhân | Giữ trạng thái nhóm | Tạo, thêm điểm, đổi thứ tự, lưu revision 2; đóng/mở app và đọc lại | Giữ trạng thái nhóm | Lịch riêng tồn tại độc lập, lịch chung không đổi |
| 10. Kết thúc | Hiện tổng quan nhóm ba thành viên | Hiện bản đồ lịch đã duyệt | Hiện kết quả 2 YES/1 NO | Cùng itinerary ID; lưu snapshot, giữ ba app mở |

## Lời dẫn ngắn

01: “Ba máy đại diện cho ba người dùng khác nhau, cùng kết nối một backend và Firebase.”

02–04: “Mỗi người khám phá và đóng góp riêng; trưởng nhóm nhận thay đổi trên màn hình đang mở.”

05: “AI dùng sở thích, ngân sách, thời gian, thời tiết và địa điểm trong database để tạo gợi ý và lịch trình. Nguồn kết quả được ghi rõ; khi provider lỗi, ứng dụng công khai fallback.”

Nếu cả hai phương án ban đầu đều trong nhà, automation yêu cầu thêm **tối đa một** phương án chỉ từ các điểm ngoài trời đã có trong wishlist để chuẩn bị phần mưa DEMO. Đây là yêu cầu mới có chủ đích qua UI, không sửa kết quả model hoặc gửi lặp một thao tác chưa rõ đã commit.

06–07: “Một phiếu đồng ý chưa đủ. Phiếu cuối của trưởng nhóm đưa tổng số lên hai trong ba, backend mới áp dụng lịch chính thức.”

08: “Đây là mưa mô phỏng có nhãn DEMO. Hệ thống chỉ đề xuất thay đổi, không tự ghi đè quyết định của nhóm.”

09–10: “Lịch cá nhân vẫn còn sau khi mở lại ứng dụng và không ảnh hưởng lịch nhóm.”

## Nhịp trình bày và xử lý lỗi

Mục tiêu mới là **7 phút**, tối đa khuyến nghị **8 phút**. Đọc [kết quả rehearsal](DEMO_REHEARSAL_REPORT.md) để biết thời gian thực đo của đúng APK và phiên bản controller đang dùng. Với Presenter, thời gian dừng để giải thích phụ thuộc người trình bày; chỉ bấm Next Scene khi sẵn sàng.

Space: Start/Pause/Resume; mũi tên phải: Next; R: Retry; F: Full Screen; Escape: Emergency Stop. Phím chỉ áp dụng khi dashboard được focus. Không cần cả ba máy gọi AI cùng lúc.

Nếu một scene lỗi: Pause hoặc Stop, đọc log/ảnh chẩn đoán, kiểm tra dữ liệu đã commit rồi Retry. Không bấm liên tiếp Tạo nhóm, Gửi lời mời hoặc Tạo phương án. Không dùng Skip như một kết quả PASS. `CHECK_PRESENTATION.bat` kiểm tra chuẩn bị; báo cáo nghiệm thu nằm ở `DEMO_REHEARSAL_REPORT.md`.

Lời dẫn tiếng Anh cho từng scene: [SPEAKER_CUES.md](SPEAKER_CUES.md). Hướng dẫn vận hành và bằng chứng mới nhất: [DEMO_GUIDE.md](DEMO_GUIDE.md), [DEMO_REHEARSAL_REPORT.md](DEMO_REHEARSAL_REPORT.md).
