# Final three-device demo — kết quả thực tế

Ngày **07/12/2026**, Asia/Saigon. Chạy trên **ba LDPlayer Android thật**, Backend và Firebase Emulator; không dùng browser hoặc mock để thay thế rehearsal.

**Workflow vận hành đã kiểm chứng; REAL_AI_BLOCKED. Chưa công nhận 3-DEVICE DEMO READY hoặc đáp ứng đầy đủ rubric hai AI thật.**

## Những lượt đã chạy trong đợt này

| Run ID | Chế độ | Kết quả | Thực thi | Tổng thời gian | Lỗi / retry |
|---|---|---|---:|---:|---:|
| 20261207-230515-734666 | Auto, có phục hồi | 9 PASS, 1 FALLBACK; hoàn thành workflow | 493,26 s | 703,02 s | 1 / 1 |
| 20261207-232512-630446 | Presenter, chẩn đoán | Dừng ở scene 04; đã sửa lỗi cuộn tìm ô bình luận | Không phải lượt hoàn chỉnh | Không tính nghiệm thu | 1 / 0 |
| **20261207-233107-039209** | **Presenter** | **9 PASS, 1 FALLBACK; hoàn thành workflow** | **343,38 s** | **375,48 s — 6 phút 15 giây** | **0 / 0** |

Đã hoàn thành hai lượt full workflow và lưu riêng lượt chẩn đoán bị dừng. Cả hai lượt full workflow chưa đạt hai AI thật. Lượt cuối dưới mục tiêu 7 phút và mức khuyến nghị 8 phút. Harness gửi Next sau khoảng 3 giây ở mỗi checkpoint; người trình bày giải thích thêm sẽ làm thời gian thay đổi. Không gán số đo của lượt trước cho APK hoặc lượt mới.

## Mười scene của lượt cuối

| Scene | Trạng thái | Giây | Bằng chứng |
|---|---|---:|---|
| 01 — Authentication | PASS | 11,59 | Ba profile email và Firebase UID riêng |
| 02 — Catalogue | PASS | 14,06 | 80 điểm Đà Lạt; tìm Hồ/cafe; REST và Firestore cùng catalogue |
| 03 — Group | PASS | 51,89 | Ngày 08/12/2026, 500.000 VND/người, giờ 08–20; hai lời mời được chấp nhận; sở thích và đúng ba thành viên |
| 04 — Wishlist | PASS | 35,64 | Hồ Xuân Hương, Bảo tàng Lâm Đồng; đúng tác giả, không trùng; bình luận tiếng Việt; owner không refresh |
| 05 — AI | **FALLBACK / REAL_AI_BLOCKED** | 70,91 | Có loading trên Android; Discovery gặp hai lỗi 503. Một proposal Planner dùng Gemini thật, proposal còn lại fallback |
| 06 — Voting | PASS | 25,89 | Cùng proposal ID; 1 YES, 1 NO, 1 pending; chưa phê duyệt; owner quan sát hai bộ đếm |
| 07 — Approval | PASS | 12,61 | Owner YES; backend tự áp dụng đa số 2/3; timeline / map / thông báo trên ba máy |
| 08 — Rain | PASS | 19,64 | Nhãn DEMO; thành viên xem cảnh báo; proposal ưu tiên trong nhà vẫn VOTING; lịch chính thức không đổi |
| 09 — Persistence | PASS | 87,05 | Thêm điểm, đổi thứ tự, lưu revision 2; force-stop/mở lại và đọc Firestore; lịch nhóm không đổi |
| 10 — Showcase | PASS | 13,81 | Dashboard / map chính thức / phiếu 2–1; screenshot, snapshot, log; giữ ba app mở |

## Danh tính và dữ liệu cuối

| Máy | Người dùng | Email | Firebase UID |
|---|---|---|---|
| Owner | Minh Anh | owner@presentation.test | presentation-owner |
| A | Hoàng Nam | member-a@presentation.test | presentation-member-a |
| B | Thảo Vy | member-b@presentation.test | presentation-member-b |

Firebase project cục bộ: `demo-di-chung-ldplayer`. Các thao tác của những luồng này ghi/đọc Firestore Emulator, không phải Firebase production.

- Group: `64d11f6c-93a3-4e73-8859-ff5f2c467d19`.
- Approved itinerary: `890c7185-918d-4362-8375-afac21ae5978`, `APPROVED`; hai YES, một NO. Cả ba tài khoản đọc cùng ID.
- Proposal mưa: `e5c85d91-7abd-4e4b-ba1c-1b55d7eb595e`, vẫn `VOTING`; tám điểm trong nhà. Đây là phương án RULE_BASED sau lỗi provider 503, không được gọi là kết quả model thật.
- Personal: `b1566806-ae0a-4534-9d9c-b1d15edb1fd7`, revision **2**, thứ tự `dalat-03 → dalat-01 → dalat-04`.

Đối chiếu cuối độc lập với UI: `artifacts/demo-presentation/final-live-verification.json`.

## AI thật và blocker

Provider cấu hình **GEMINI**; model thực tế của proposal LLM hợp lệ **gemini-3.5-flash-lite**. Cấu hình/key chỉ ở `apps/server/.env.ai.local`, không ở APK hoặc kit.

| Nghiệp vụ | Kết quả lượt cuối | Metadata thời gian backend |
|---|---|---:|
| Discovery attempt 1 | INVALID / LLM_HTTP_503; fallback | 2.700 ms |
| Discovery attempt 2 | INVALID / LLM_HTTP_503; fallback | 4.244 ms |
| Planner proposal 1 | GEMINI / LLM / VALID / OK; được biểu quyết và trở thành lịch chính thức | 4.731 ms |
| Planner proposal 2 | RULE_BASED / FALLBACK / LLM_HTTP_503 | 4.031 ms |
| Rain proposal | RULE_BASED / FALLBACK / LLM_HTTP_503 | 5.469 ms |

Đây là thời gian backend ghi nhận, không phải toàn scene hoặc network RTT thuần. Chỉ owner gọi Planner. Audit giữ mọi attempt và mã lỗi an toàn; Discovery providerStatus đã được sửa để giữ `LLM_HTTP_503` thay vì che bằng một lỗi chung. Không ghi key vào log.

Đã kiểm tra danh sách model của tài khoản. Probe structured output riêng trả 404 cho `gemini-2.5-flash-lite`, 503 cho `gemini-3.1-flash-lite`; không dùng các probe này làm bằng chứng nghiệp vụ và không đổi sang model chưa chứng minh khả dụng. Giữ model 3.5 hiện có. Tài liệu chính thức đã đối chiếu: [Flash-Lite](https://deepmind.google/models/gemini/flash-lite/), [model 3.1](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite), [model 2.5](https://aistudio.google.com/docs/models/gemini-2.5-flash-lite), [pricing](https://aistudio.google.com/docs/pricing). Model có trong danh sách không bảo đảm generate thành công.

**Blocker:** Gemini trả 503. Khi provider ổn định, Reset tạo lượt sạch mới rồi nghiệm thu lại scene 05 với request mới. Không sửa badge, dùng mock hoặc lấy kết quả cũ gán cho lượt mới.

## Realtime, Reset và phục hồi

| Phép đo lượt cuối | Giá trị | Định nghĩa |
|---|---:|---|
| Wishlist | 2.437 ms | Tap đóng góp cuối → owner thấy đủ hai địa điểm, không refresh |
| Vote NO | 4.110 ms | Tap của A → owner quan sát cả bộ đếm YES/NO đúng trạng thái |
| Vote YES | 3.687 ms | Tap của B → owner quan sát cả bộ đếm YES/NO đúng trạng thái |

Số đo gồm REST reconciliation và/hoặc ADB/UI polling tùy phép đo; **không phải** độ trễ Socket.io thuần hoặc Firebase Performance Monitoring. Source client/server dùng Socket.io cho cập nhật nhóm; scene realtime không refresh thủ công.

- **Reset trên bản sao: PASS.** Nhóm gốc `59a5764b-40b4-4adf-b495-4cb5b596e1ff` và bản sao an toàn `wf7jDNaDWLVibWl6P9j2` có hash Firestore không đổi trước/sau; ba app về Home/Login. Reset hiện lưu checkpoint/snapshot rồi tạo run mới, không giải tán hoặc xóa nhóm.
- **Khôi phục Auth/Firestore: PASS.** Đã managed export, khởi động lại từ snapshot, so hash nhóm, plans/votes và lịch cá nhân, xác minh lại ba UID. Không đóng app Android.
- **Checkpoint recovery: PASS.** Restart riêng controller đang rảnh giữ nguyên scene index, group ID, write fences; không phát lại thao tác đã commit.
- **Pause/Resume/Stop:** kiểm tra thật khi controller rảnh đạt. Gate của thao tác đang chạy được kiểm thử riêng bằng safety tests; không gọi kiểm tra rảnh là bằng chứng đã hủy một request đang gửi.

## Bộ bàn giao và validation

Kit cục bộ `artifacts/demo-presentation/` có năm launcher PREPARE/START/STOP/CHECK/RESET, dashboard, `DiChung-Presentation.apk`, `DEMO_GUIDE.md`, `DEMO_ACCOUNTS.md`, `DEMO_REHEARSAL_REPORT.md`, `SPEAKER_CUES.md`, source snapshot automation.

APK SHA-256 `6981379e128a1421e6ae573b353f7b86600c0d2e9963363d1cc09d12b424f07e`; hash APK đang cài trên **cả ba** LDPlayer đã được đọc và khớp bản bàn giao. APK giữ phần giải thích thời tiết thu gọn và nhãn DEMO.

17/17 controller safety tests, 42/42 provider/Discovery guardrail tests, backend typecheck và Python compile PASS. Đây là kiểm thử logic với fixture, không thay thế request model thật. Quét chính giá trị provider key hiện tại trên source/kit và bốn APK assets: không có match; không tuyên bố audit bí mật toàn lịch sử Git.

Lượt cuối có 74 mẫu tài nguyên: peak CPU 44,2%, RAM dùng 12.215 MB. Bao gồm tiến trình khác trên máy, không phải tài nguyên riêng app.

Ảnh Android thật trong `artifacts/demo-presentation/captures/`, prefix `20261207-233107-039209-`: `05-discovery-loading`, `05-discovery`, `05-proposal-0`, `06`, `07`, `08`, `09`, `10`. Có `ai-evidence-<runId>.json`, `rehearsal-<runId>.json`, `execution.jsonl`, `metrics.json`, checkpoint, `runs/` và snapshot Firebase. Artifacts cục bộ không được đưa vào Git cùng key hoặc APK.

Giới hạn: AI provider 503; Firebase Performance Monitoring, clicker vật lý và màn hình thứ hai chưa nghiệm thu. Không production deployment. Instance 0, 4, 5 không thuộc kịch bản và không mở thêm.

## Mở demo

```powershell
& 'D:\CSW 437\PROJECT\artifacts\demo-presentation\PREPARE_PRESENTATION.bat'
```

Chờ health, Reset nếu ở lượt cũ, giữ Presenter rồi Start; bấm Next khi sẵn sàng. Đọc [hướng dẫn](DEMO_GUIDE.md) và [lời dẫn tiếng Anh](SPEAKER_CUES.md). Giữ Internet để gọi AI và giữ ba app mở sau scene cuối.
