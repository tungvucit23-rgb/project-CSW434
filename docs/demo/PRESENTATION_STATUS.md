# Đi Chung — trạng thái bàn giao ba LDPlayer

Ngày 07/12/2026, Asia/Saigon. **Workflow ba thiết bị đã chạy; REAL_AI_BLOCKED. Chưa công nhận 3-DEVICE DEMO READY hoặc đủ rubric hai AI thật.**

Lượt Presenter mới nhất hoàn thành trong **375,48 giây (6 phút 15 giây)** tổng thời gian: **9 scene PASS, scene 05 FALLBACK**, 0 lỗi automation và 0 retry. Planner có phương án Gemini thật được biểu quyết và duyệt; Discovery và phương án Planner còn lại gặp upstream 503. Báo cáo giữ nguyên nguồn thực tế.

Đã kiểm chứng ba UID riêng, catalogue Firestore, wishlist/bình luận realtime, biểu quyết 2 YES/1 NO, backend tự áp dụng đa số, proposal mưa DEMO vẫn chờ vote và lịch cá nhân revision 2 sau mở lại app. Reset trên bản sao, khôi phục Auth/Firestore từ snapshot và phục hồi checkpoint đều có bằng chứng thật; không xóa dữ liệu demo tốt.

- [Báo cáo 10 scene, thời gian và AI audit](DEMO_REHEARSAL_REPORT.md).
- [Cách mở demo ngày thuyết trình](DEMO_GUIDE.md).
- [Kịch bản phân vai ba máy](THREE_DEVICE_SCRIPT.md).
- [Lời dẫn tiếng Anh từng scene](SPEAKER_CUES.md).

Kit tại `artifacts/demo-presentation/`. Chạy `PREPARE_PRESENTATION.bat`, kiểm tra health, Reset nếu là lượt cũ, giữ Presenter rồi Start. Nhấn Next sau mỗi scene khi sẵn sàng. Giữ ba app mở khi kết thúc; không tiếp tục mục tiêu năm máy.

Key chỉ dùng bởi backend từ `apps/server/.env.ai.local`, không đưa vào APK/kit. Dùng Firebase Emulator cục bộ, không phải production. Firebase Performance Monitoring chưa nghiệm thu. Source và tài liệu trên branch `release/final-sprint`; APK, snapshot, fixture và log là artifacts cục bộ.
