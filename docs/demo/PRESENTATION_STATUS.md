# Đi Chung — trạng thái bàn giao ba LDPlayer

Ngày 08/12/2026, Asia/Saigon. **DEMO_RICH hoàn thành 10 scene trên đúng ba LDPlayer trong 438,89 giây (7 phút 18,89 giây), không lỗi automation và không retry scene.** Chín scene PASS; scene 05 FALLBACK vì phương án A dùng RULE_BASED sau khi model không qua validator.

Discovery và phương án Planner chính C đều là Gemini thật đã xác minh trong APK, model thực tế `gemini-3.5-flash-lite`. B/C dùng Gemini; A giữ đúng nhãn RULE_BASED. `REAL_AI_VERIFIED` áp dụng cho hai tính năng và phương án chính, không khẳng định cả ba phương án đều do model tạo. Discovery có bằng chứng HTTP 503 → 200 qua bounded retry. Lịch chính thức có năm điểm, do backend duyệt 2 YES/1 NO; phương án mưa vẫn chưa được áp dụng.

Corpus rich có 30 tài khoản, 564 đánh giá, 296 bình luận đang hiển thị, wishlist 14 điểm và ba phương án 6/5/5 điểm. Catalogue giữ 80 Đà Lạt + 40 Vũng Tàu, loại 17 marker Vũng Tàu chưa xác minh khỏi kịch bản chính. Reset trên bản sao, export/import, paging API/UI và ảnh cache 200/304 đều có evidence. Baseline được bảo toàn và vẫn là mặc định.

- [Hướng dẫn DEMO_RICH và giới hạn nghiệm thu](DEMO_RICH.md).
- Acceptance đầy đủ: `artifacts/demo-rich/acceptance.json` (chỉ có local, không xuất bản snapshot/tài khoản).
- [Khởi động rich](../../START_DEMO_RICH.bat), [chuẩn bị lượt mới](../../RESET_DEMO_RICH.bat).
- Report cập nhật: `artifacts/report/CSW434-DiChung-Report.pdf` (artifact local); [hướng dẫn build từ nguồn](../report/REPORT_BUILD.md).

## Baseline dự phòng — giữ nguyên evidence ngày 07/12/2026

Ngày 07/12/2026, Asia/Saigon. **Workflow ba thiết bị đã chạy; REAL_AI_BLOCKED. Chưa công nhận 3-DEVICE DEMO READY hoặc đủ rubric hai AI thật.**

Lượt Presenter mới nhất hoàn thành trong **375,48 giây (6 phút 15 giây)** tổng thời gian: **9 scene PASS, scene 05 FALLBACK**, 0 lỗi automation và 0 retry. Planner có phương án Gemini thật được biểu quyết và duyệt; Discovery và phương án Planner còn lại gặp upstream 503. Báo cáo giữ nguyên nguồn thực tế.

Đã kiểm chứng ba UID riêng, catalogue Firestore, wishlist/bình luận realtime, biểu quyết 2 YES/1 NO, backend tự áp dụng đa số, proposal mưa DEMO vẫn chờ vote và lịch cá nhân revision 2 sau mở lại app. Reset trên bản sao, khôi phục Auth/Firestore từ snapshot và phục hồi checkpoint đều có bằng chứng thật; không xóa dữ liệu demo tốt.

- [Báo cáo 10 scene, thời gian và AI audit](DEMO_REHEARSAL_REPORT.md).
- [Cách mở demo ngày thuyết trình](DEMO_GUIDE.md).
- [Kịch bản phân vai ba máy](THREE_DEVICE_SCRIPT.md).
- [Lời dẫn tiếng Anh từng scene](SPEAKER_CUES.md).

Kit tại `artifacts/demo-presentation/`. Chạy `PREPARE_PRESENTATION.bat`, kiểm tra health, Reset nếu là lượt cũ, giữ Presenter rồi Start. Nhấn Next sau mỗi scene khi sẵn sàng. Giữ ba app mở khi kết thúc; không tiếp tục mục tiêu năm máy.

Key chỉ dùng bởi backend từ `apps/server/.env.ai.local`, không đưa vào APK/kit. Dùng Firebase Emulator cục bộ, không phải production. Firebase Performance Monitoring chưa nghiệm thu. Source và tài liệu trên branch `release/final-sprint`; APK, snapshot, fixture và log là artifacts cục bộ.
