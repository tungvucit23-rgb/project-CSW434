# Đi Chung Demo Studio — trạng thái kiểm chứng

Ngày kiểm tra: 07/12/2026 (Asia/Saigon). **3-DEVICE DEMO READY** theo phạm vi đã chốt: ba thiết bị làm kịch bản chính, không tiếp tục năm máy. Đọc [kịch bản phân vai ba thiết bị](THREE_DEVICE_SCRIPT.md). Bản phân vai mới đã chạy **10/10 scene**, gồm màn hình thông báo của Member B ở Scene 07. Lượt mới có 1 lỗi assertion do hai phương án AI đều trong nhà; đã bổ sung nhánh yêu cầu tối đa một phương án ngoài trời và retry thành công. Không mô tả lượt này là chạy sạch không lỗi. Bản trước đã chạy Full Auto sạch 457,25 giây, 0 lỗi/0 retry.

## Chạy từ checkout

Backend chỉ dùng Firebase Emulator project `demo-di-chung-ldplayer`. API key AI chỉ nằm trong `apps/server/.env.ai.local`, không được đưa vào APK hoặc thư mục bàn giao.

```powershell
python scripts/presentation/package.py
powershell -ExecutionPolicy Bypass -File scripts/presentation/build-apk.ps1
python scripts/presentation/build-helper.py
python scripts/presentation/prepare.py --count 3
```

Sau lần build đầu, mở `artifacts/demo-presentation/PREPARE_PRESENTATION.bat`. Dashboard: <http://127.0.0.1:4030>. `START_PRESENTATION.bat` chạy scene đầu; Presenter mặc định dừng sau mỗi scene, bấm Next Scene để tiếp tục. Launcher năm máy cũ đã vô hiệu hóa để tránh mở nhầm.

Python 3, Node.js 22+, JDK 21, Android SDK và LDPlayer 9 phải có sẵn; chạy `npm ci` từ root nếu chưa cài dependency. Các launcher sử dụng checkout hiện tại, không phải bộ cài độc lập. Trên môi trường Codex Windows có sandbox, LDConsole/ADB phải chạy ngoài sandbox để nhìn thấy đúng các VM; kết quả `list2` trong sandbox từng báo sai tất cả máy đã dừng.

## Bằng chứng đã có

| Hạng mục | Kết quả thực tế |
|---|---|
| Máy chủ | Ryzen 5 6600HS, 6 core/12 thread, khoảng 13,7 GB RAM khả dụng cho Windows |
| LDPlayer | 9.5.48.0, Android 9; instance gốc số 0 được giữ nguyên |
| VM chuyên dụng | Đã tạo năm instance; ba instance đầu đã chạy đồng thời |
| Profile ba máy | 480×854, DPI 160, 12 FPS; nâng lần lượt lên 1 GB RAM/2 CPU sau thử nghiệm 768 MB |
| APK presentation | Đã build và cài thành công trên ba instance đầu; fingerprint trong `build-info.json` |
| Native identity | Cả ba tài khoản riêng đã xác nhận email trên Profile trong Scene 01 |
| Nhập Unicode / navigation | Đã kiểm chứng trên Android; helper cục bộ, deep link chỉ điều hướng, không ghi nghiệp vụ |
| Window layout | Đã kiểm tra ba cửa sổ và thanh điều khiển ở vùng làm việc 2560×1528 trước reboot; bố trí hiện tại thích ứng vùng 1920×1032 |
| Controller safety | 14 test offline PASS; không tính là rehearsal |
| Mười scene | Presenter 10/10 sau sửa lỗi; Full Auto sạch 10/10 không lỗi/retry |
| Hai instance phụ | Giữ tắt; nằm ngoài phạm vi thuyết trình hiện tại |

Các file evidence cục bộ nằm tại `artifacts/demo-presentation/`: `PREPARE_RESULT.json`, `checkpoint.json`, `rehearsal-latest.json`, `execution.jsonl`, `metrics.json`, `captures/`, `diagnostics/`. Chỉ trạng thái PASS của scene đã chạy thật mới là bằng chứng nghiệm thu. Prepare thành công không chứng minh toàn bộ workflow thành công. Source và tài liệu được version control; artifact, tài khoản fixture runtime và log được ignore.

## Kết quả nghiệm thu ba thiết bị

| Scene | Nghiệp vụ | Presenter | Full Auto sạch |
|---|---|---|---|
| 01 | Ba tài khoản Firebase độc lập | PASS | PASS |
| 02 | Bản đồ 80 điểm, tìm thiên nhiên/ăn uống | PASS | PASS |
| 03 | Tạo nhóm, mời, chấp nhận, lưu sở thích | PASS | PASS |
| 04 | Wishlist realtime, bình luận tiếng Việt, không trùng | PASS | PASS |
| 05 | Discovery GEMINI và hai phương án Planner GEMINI | PASS | PASS |
| 06 | Phiếu NO/YES riêng, số phiếu cập nhật trên máy Owner | PASS | PASS |
| 07 | Phiếu Owner đạt đa số 2/3; A xem bản đồ, B nhận thông báo | PASS về phê duyệt | PASS, đã kiểm tra thêm native notification |
| 08 | Mưa DEMO tạo đề xuất, giữ nguyên lịch chính thức | PASS | PASS |
| 09 | Lịch cá nhân revision 2, đổi thứ tự, đóng/mở và đọc lại | PASS | PASS |
| 10 | Đối chiếu REST/Firestore, snapshot, giữ ba app mở | PASS | PASS |

Lượt Presenter `20261207-202722` là lượt chẩn đoán: 526,38 giây thực thi, 1.069,90 giây tính cả thời gian sửa lỗi/tạm dừng; 6 lượt retry và 5 lỗi runtime đã xử lý. Lượt Full Auto `20261207-204801` chạy sạch 457,25 giây. CPU cao nhất được lấy mẫu: 64,4%; RAM Windows cao nhất: 11.368 MB / 14.021 MB; 91 mẫu trong lượt Full Auto. Đây là số đo trên máy hiện tại, không phải cam kết hiệu năng trên mọi máy.

Lượt kịch bản chính mới `20261207-220031`: **518,95 giây thực thi (8 phút 39 giây)**, 683,69 giây tính cả khoảng chẩn đoán/sửa nhánh ngoài trời; 1 retry, 1 lỗi đã khắc phục, kết thúc đủ 10/10 PASS. CPU cao nhất được lấy mẫu 61,1%; RAM 12.096 MB / 14.021 MB, 135 mẫu. Reset không còn báo READY trước khi các màn hình native sẵn sàng. Sau reboot đã xử lý riêng hộp thoại “System UI isn't responding” trên Member B bằng Wait; không reset backend hay hai máy khác.

AI thật: `GEMINI`, model `gemini-3.5-flash-lite`. Ba phương án của lượt mới có execution time 2.699 ms, 4.517 ms và 4.174 ms, đều `validation=VALID`, `providerStatus=OK`. Phương án thứ ba là yêu cầu ngoài trời riêng cho cảnh mưa khi hai phương án đầu đều trong nhà; không sửa output model. Metadata và cả các lần fallback nằm trong `ai-evidence-<runId>.json` cùng `rehearsal-latest.json`; không đổi nhãn RULE_BASED thành AI. Đã kiểm tra 113 backend unit/HTTP test, 48 Firestore test, 8 Auth test, 87 mobile test và 14 controller safety test; typecheck hai workspace PASS. Auth regression dùng emulator riêng cổng 19430, đã tắt sau test; demo chính vẫn ở 19420/18420.

## Điều khiển và khôi phục

Space: Start/Pause/Resume; mũi tên phải: Next Scene; R: Retry; F: Full Screen; Escape: Emergency Stop. Phím chỉ có tác dụng khi dashboard được focus, không có global keyboard hook. Clicker vật lý chưa được thử.

Tile Devices/Focus ghim riêng các cửa sổ demo để editor không che điện thoại. **Release Windows** bỏ ghim các cửa sổ này để quay lại làm việc bình thường; không thay đổi chế độ cửa sổ của ứng dụng khác. Thanh điều khiển dùng profile Edge riêng dưới artifact và được đặt lại kích thước theo DPI thực.

Pause/Stop chặn dispatch mới; thao tác ghi đã dispatch có thể vẫn commit. Retry đối chiếu API/Firestore trước khi tap lại. Kết quả chưa rõ được giữ ở trạng thái DISPATCHED để tránh tạo trùng. Skip luôn ghi SKIPPED. Reset yêu cầu nhập RESET, chỉ giải tán nhóm thuộc lượt demo, giữ dữ liệu khác.

Nếu một Android guest không phản hồi, Stop automation trước rồi chạy:

```powershell
python scripts/presentation/recover.py --index 2
python scripts/presentation/prepare.py --count 3
```

Thay index bằng index thực trong `devices.json`. Recovery chỉ chấp nhận tên instance DiChung chuyên dụng, khởi động lại riêng máy đó, giữ backend/database và không tự phát lại thao tác ghi nghiệp vụ. Không dùng serial cũ làm giả định sau restart. Prepare có khóa tiến trình để từ chối chạy chồng; so SHA-256 APK trên guest trước khi quyết định cài lại.

RAM thấp: đóng ứng dụng không dùng rồi chạy lại Prepare. Automation không tự tắt IDE hoặc tiến trình không liên quan. Không gọi chế độ ba thiết bị là nghiệm thu thành công yêu cầu năm thiết bị.

## Giới hạn còn lại

Người dùng đã hủy hướng demo năm máy vì tài nguyên và rủi ro; bản chính chỉ dùng ba máy, ba thẻ thiết bị và đa số 2/3. Không công bố nghiệm thu năm máy.

Pause/Resume, Emergency Stop, tiếp tục checkpoint và Reset có xác nhận đã được thử trong runtime. Các fault injection riêng như ngắt Internet, mất ADB và khởi động chậm từng guest trong một lượt năm máy chưa được nghiệm thu đầy đủ. Clicker vật lý và màn hình phụ chưa kiểm thử. Ảnh desktop chẩn đoán có thể chứa cửa sổ cá nhân nên không được đưa lên GitHub; dùng ảnh native trong `captures/` cho báo cáo.
