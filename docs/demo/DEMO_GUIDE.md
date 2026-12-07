# Đi Chung — mở demo ba máy

Giữ thư mục dự án tại `D:\CSW 437\PROJECT`. Bộ chạy nằm trong `artifacts/demo-presentation/`; đây là dữ liệu cục bộ được tạo bởi script, không phải file bí mật để đưa lên GitHub. Source điều khiển nằm ở [scripts/presentation](../../scripts/presentation/).

## Trước giờ trình bày

1. Cắm sạc, giữ kết nối Internet để gọi AI thật. Đóng bớt ứng dụng không dùng; bộ demo không tự đóng IDE hoặc tiến trình Java của bạn.
2. Chạy `artifacts\demo-presentation\PREPARE_PRESENTATION.bat`. Chờ đủ ba LDPlayer, Express, Firebase Auth và Firestore sẵn sàng. Không mở thêm instance 4–5.
3. Chạy `CHECK_PRESENTATION.bat`. Kiểm tra cả ba ADB phản hồi và Firestore sẵn sàng. Health PASS chưa có nghĩa là rehearsal PASS.
4. Nếu dashboard đang ở lượt đã hoàn thành hoặc có dữ liệu cũ, bấm **Reset Demo**, nhập `RESET`, chờ **READY**. Reset lưu checkpoint/snapshot rồi tạo mã lượt mới; giữ nguyên mọi nhóm và lịch trình cũ.
5. Giữ **Presenter** làm chế độ mặc định. Bấm **Start** để thực hiện scene 01. Sau mỗi scene hoàn thành, giải thích kết quả rồi bấm **Next Scene**. Đọc [SPEAKER_CUES.md](SPEAKER_CUES.md).

Lệnh chuẩn bị chính xác từ PowerShell:

```powershell
Set-Location 'D:\CSW 437\PROJECT'
& '.\artifacts\demo-presentation\PREPARE_PRESENTATION.bat'
```

Nếu cần tạo lại các launcher từ source:

```powershell
python scripts/presentation/package.py
python scripts/presentation/prepare.py --count 3
```

Máy cần Python 3, Node.js, JDK 21, dependencies đã cài và LDPlayer 9. APK trình diễn đã build cần khớp fingerprint source. Khi source mobile thay đổi, chạy `scripts/presentation/build-apk.ps1` trước Prepare.

## Trong lúc trình bày

Ba phiên đăng nhập độc lập: Minh Anh / `presentation-owner`, Hoàng Nam / `presentation-member-a`, Thảo Vy / `presentation-member-b`. Tài khoản fixture cục bộ nằm trong `DEMO_ACCOUNTS.md` của bộ chạy.

Mục tiêu 7 phút, tối đa khuyến nghị 8 phút. Scene chỉ chuyển khi kiểm chứng nghiệp vụ xong; Full Auto giảm phần chờ nếu thao tác đã lâu. Thời gian provider và thiết bị vẫn có thể thay đổi. Presenter có thêm thời gian do bạn chủ động dừng giải thích.

Chỉ owner gọi Discovery/Planner. Nguồn hiển thị đúng `GEMINI`, `OPENAI` hoặc `RULE_BASED`. Chỉ nghiệm thu `REAL_AI_VERIFIED` khi Discovery có audit model hợp lệ, địa điểm từ output hiện trên Android và các proposal Planner dùng kết quả LLM đã validation. Nếu fallback, scene 05 ghi `FALLBACK`, log `AI_PROVIDER_FAILED`, trạng thái `REAL_AI_BLOCKED`; workflow tiếp tục nhưng không được nhận đủ rubric AI.

Scene 06 giữ owner chưa vote: 1 YES, 1 NO, 1 pending. Scene 07 owner YES để backend tự duyệt 2/3. Scene 08 là mưa **DEMO**; phương án thay đổi vẫn chờ biểu quyết, không ghi đè lịch đã duyệt. Scene 09 đóng/mở app Member A và đọc lại lịch cá nhân revision 2.

## Dừng và phục hồi

- **Pause/Resume**: ngăn thao tác mới; thao tác đã gửi vẫn có thể commit.
- **Emergency Stop** hoặc `STOP_PRESENTATION.bat`: dừng automation, giữ backend, dữ liệu và ba app đang mở.
- **Retry**: đọc dữ liệu đã commit trước khi gửi lại. Không bấm liên tiếp nút tạo nhóm, tạo lịch hoặc bỏ phiếu.
- **Skip**: ghi `SKIPPED`, không phải PASS.
- Mất controller: mở lại bằng `python scripts/presentation/command.py dashboard`; checkpoint giữ scene, group/proposal IDs và các thao tác đã commit. Kiểm tra trạng thái trước Resume/Next/Retry.
- Một máy lỗi: dừng automation, kiểm tra `devices.json`, dùng `python scripts/presentation/recover.py --index N` cho đúng instance rồi Prepare. Không reset Firebase toàn cục.
- Chỉ dùng Reset sau khi đã dừng worker. Bản kiểm thử an toàn nằm trong `reset-safety-runtime.json`; Reset thực tế đã được thử trên bản sao dữ liệu trước bàn giao.

Sau scene 10, giữ nguyên ba app. Không tắt stack trước khi snapshot hoàn tất. `DEMO_REHEARSAL_REPORT.md`, `rehearsal-latest.json`, `captures/`, `execution.jsonl` và `metrics.json` chứa bằng chứng thực tế. Chỉ ảnh Android thật được dùng làm bằng chứng; ảnh dashboard là checkpoint, không phải video trực tiếp.

Độ trễ ghi nhận là từ tap native đến khi UI owner quan sát thấy thay đổi, gồm thời gian ADB polling và đối chiếu REST; không coi là độ trễ mạng Socket.io thuần. Firebase Performance Monitoring chưa được nghiệm thu và không được thay thế bằng các số đo này.

API key chỉ nằm trong `apps/server/.env.ai.local`, không gửi vào APK hoặc bộ demo. Hệ thống dùng Firebase Emulator cục bộ; không có tuyên bố triển khai production.
