# Đi Chung

## Demo LDPlayer ngày 08/12/2026

Chạy [START_DEMO.bat](START_DEMO.bat) để mở hệ thống local. Đọc [hướng dẫn trình diễn](docs/demo/DEMO_GUIDE.md), [tài khoản demo](docs/demo/DEMO_ACCOUNTS.md) và [kết quả nghiệm thu](docs/demo/DEMO_TEST_REPORT.md). Bộ đóng gói được tạo trong artifacts/demo, gồm APK và bốn script START/STOP/CHECK/RESET.

AI hiện hỗ trợ Gemini, OpenAI và RULE_BASED fallback. Xem [cấu hình key chỉ ở backend](docs/team/REAL_AI_SETUP.md) và [bằng chứng AI thật, phạm vi nghiệm thu](docs/qa/REAL_AI_ACCEPTANCE.md). Demo năm thiết bị cần được kiểm chứng riêng.

Source của nhóm: [project-CSW434](https://github.com/tungvucit23-rgb/project-CSW434). Bắt đầu từ [bàn giao kỹ thuật](docs/team/README.md), [cài máy theo vai trò](docs/team/TEAM_SETUP.md) và [hướng dẫn Git](docs/team/GIT_WORKFLOW.md).

```powershell
git clone https://github.com/tungvucit23-rgb/project-CSW434.git
cd project-CSW434
npm.cmd ci
# Chạy frontend Mock Mode, không cần backend/Firebase hoặc API key:
npm.cmd run web -w @di-chung/mobile
```

macOS/Linux dùng `npm` thay `npm.cmd`. Đọc [trạng thái xuất bản và kiểm chứng clone](docs/team/GITHUB_HANDOFF.md) trước khi tích hợp. Backend hỗ trợ SQL/PGlite và Firestore. Dùng Firebase Emulator để kiểm thử Firebase Auth và Firestore core.

## Chạy và nghiệm thu bản hiện tại

Cài tại root bằng `npm ci`. Từ root, chạy `npm run server` trong terminal thứ nhất. Trong terminal thứ hai đặt `EXPO_PUBLIC_DATA_SOURCE=api`, `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000`, rồi chạy `npm run web`. Trên Windows đặt biến qua `$env:TEN_BIEN='gia-tri'`. Backend có danh mục từ seed; chế độ thời tiết DEMO được ghi nhãn trong ứng dụng.

- **Firebase** — Chạy Auth và Firestore Emulator của cùng project demo, rồi bật `AUTH_PROVIDER=firebase` và `FIRESTORE_DOMAINS=catalogue,core` theo [hướng dẫn tích hợp](docs/team/ANDROID_DEMO.md). Dùng migration dry-run trước khi nạp vào database test. Không chạy test reset trên dữ liệu thật.
- **AI và thời tiết** — Chọn `AI_PROVIDER=GEMINI` hoặc `OPENAI`, đặt key và model theo [template AI backend](apps/server/.env.ai.local.example). Khóa thời tiết theo [template server](apps/server/.env.example). Không đưa khóa vào biến EXPO_PUBLIC. Khi thiếu provider, AI hiển thị lý do fallback; thời tiết hiển thị thiếu dữ liệu.
- **Demo** — Dùng ba phiên độc lập. Leader tạo nhóm Đà Lạt và chia sẻ mã, hai người kia tham gia. Thêm điểm vào wishlist, thử đánh giá và bình luận, tạo hai phương án, bỏ một phiếu rồi phiếu thứ hai. Mở lại chi tiết nhóm và thông báo để kiểm lịch chính thức. Kịch bản mưa dùng chế độ DEMO.
- **Kiểm thử và phát hành** — [Test plan](docs/qa/TEST_PLAN.md), [kết quả nghiệp vụ](docs/qa/TEST_EXECUTION_REPORT.md), [build và cài APK](docs/qa/RELEASE_CHECKLIST.md), [quyết định phát hành](docs/qa/FINAL_RELEASE_REPORT.md).

## Demo trên Android Studio (backend Firestore, 04/12/2026)

Chạy toàn bộ hệ thống trên emulator Android: Firebase Emulator, backend `FIRESTORE_DOMAINS=catalogue,core`, emulator API 36 và Expo Go SDK 55. Làm theo [docs/team/ANDROID_DEMO.md](docs/team/ANDROID_DEMO.md): bốn cửa sổ PowerShell theo thứ tự, bảng sự cố đã gặp và quy tắc cho trợ lý AI. Điểm quan trọng nhất: chạy Expo với `REACT_NATIVE_PACKAGER_HOSTNAME=10.0.2.2`, không dùng `--localhost`.

## Bàn giao nhóm — Phase 4 (17/11/2026)

Backend và Database developers bắt đầu từ [docs/team/README.md](docs/team/README.md): kiến trúc, API contract, kế hoạch Backend/Firebase, cài máy theo vai trò và workflow Git. Các tài liệu kế hoạch Phase 4 là ảnh chụp lịch sử. Mã hiện tại đã có Firebase Admin, Firebase Auth và repository Firestore. Frontend chạy độc lập bằng Mock Mode theo [hướng dẫn frontend](apps/mobile/FRONTEND_HANDOFF.md).

Các lệnh chạy hệ thống hiện tại và tài liệu các phase trước được giữ bên dưới.

Đồ án React Native: lập lịch du lịch nhóm trong một ngày, cộng tác realtime và đề xuất đổi lịch theo nguy cơ mưa. Giao diện tiếng Việt; một nhóm đi Đà Lạt hoặc Vũng Tàu. **AI chỉ đề xuất; nhóm biểu quyết mới đổi lịch.**

## Chạy trên Windows

Yêu cầu Node.js 22 trở lên. Mở PowerShell tại thư mục dự án:

```powershell
npm.cmd install
npm.cmd run dev
```

Hoặc chạy `START-DEMO.cmd`. API ở <http://localhost:4000/api/health>, giao diện ở <http://localhost:8081>. Chọn tài khoản demo trên màn hình đăng nhập để dùng ngay. Ba danh tính demo là ba người độc lập: không có cơ chế tự bỏ phiếu thay người dùng.

**APK Phase 2 đã build trước đây:** `artifacts/di-chung-phase2-arm64.apk`, khoảng 27 MB, dành cho thiết bị Android arm64/API 24+. Các APK và thư mục `artifacts/` chỉ có ở máy build, không nằm trong source clone. Xem [hướng dẫn build Android](docs/ANDROID.md) để tạo APK riêng. Đây là bản ký demo, chưa có client key Maps nên dùng danh sách/web hoặc cấu hình key và build lại.

**Phase 2:** Find My Perfect Trip gợi ý độc lập theo sở thích, khung giờ, ngân sách và thời tiết; lưu wishlist hoặc chuyển sang planner nhóm. Lịch trình có marker đánh số, đường nét đứt và timeline đồng bộ. [Báo cáo triển khai tám phần](docs/PHASE-2-AI.md) ghi rõ API, tệp sửa, kiểm thử và giới hạn. Chưa có key OpenAI trong môi trường nghiệm thu: kết quả hiện chạy RULE_BASED, chưa xác minh model thật.

Không cần Docker hoặc API key để chạy demo. Backend dùng **PostgreSQL qua PGlite**, lưu xuống `apps/server/.data/`. Đây là chế độ phát triển một tiến trình; triển khai nhiều tiến trình dùng PostgreSQL riêng qua `DATABASE_URL`.

## Cấu trúc

```text
apps/mobile/      React Native + Expo, chạy Android/iOS và web
apps/server/      Express + Socket.io, SQL, worker thời tiết, LLM
docs/             Thiết kế tám phần, API, kế hoạch, kịch bản demo, nguồn dữ liệu
scripts/          Kiểm tra tích hợp và giao diện
docker-compose.yml PostgreSQL riêng, tùy chọn
```

## Chế độ demo và thật

- **DEMO**: thời tiết giả lập có nhãn; lịch dùng bộ xếp lịch bằng luật khi thiếu khóa LLM. Khám phá có **80 điểm khu vực Đà Lạt với tọa độ nguồn OSM**, giữ 40 điểm Vũng Tàu. Vé/giờ/thời lượng chưa biết được tách khỏi giả định lập lịch. Xem [bản đồ và chất lượng dữ liệu](docs/TRAVEL-MAP.md).
- **LIVE**: chỉ lấy dữ liệu thật từ API. Thiếu key, lỗi mạng hoặc hết phạm vi dự báo được hiển thị là thiếu dữ liệu; không chèn số liệu giả.
- OpenAI gọi qua backend bằng Responses API với JSON Schema. Kết quả phải vượt qua kiểm tra địa điểm, thời gian, ngân sách, dữ kiện và nội dung giải thích. Lỗi có số lần thử lại giới hạn; fallback ghi rõ `RULE_BASED`.
- Cần ít nhất hai nguồn dự báo hợp lệ cùng ghi nhận nguy cơ. Tỷ lệ nguồn đồng thuận không phải xác suất mưa tổng hợp. Radar hiển thị diễn biến gần đây; không ngoại suy mưa tương lai trong bản này.

## Cấu hình API thật

Sao chép `apps/server/.env.example` thành `apps/server/.env`, rồi điền những khóa cần dùng. Không đưa `.env` vào Git. Ba nguồn dự báo là Open-Meteo, WeatherAPI và Tomorrow.io; Open-Meteo không yêu cầu key cho endpoint miễn phí đang dùng. Model LLM có thể chọn bằng biến `OPENAI_MODEL` theo quyền truy cập tài khoản.

Để thử trên điện thoại cùng Wi-Fi, cấu hình `EXPO_PUBLIC_API_URL` trong `apps/mobile/.env` thành `http://<IP-LAN-máy-tính>:4000`, hoặc đổi địa chỉ API trong Cài đặt. Chạy:

```powershell
npm.cmd run start -w @di-chung/mobile
```

Quét QR bằng Expo Go tương thích SDK của dự án. API phải truy cập được từ thiết bị. HTTP phù hợp phát triển nội bộ; bản triển khai dùng HTTPS. Android hiện dùng Leaflet/OpenStreetMap, không cần Google Maps key; build lại APK để nhận bản đồ mới. Nền bản đồ cần Internet; Mock Mode không có ảnh radar quan sát.

## PostgreSQL riêng — tùy chọn

```powershell
docker compose up -d
```

Đặt `DATABASE_URL=postgresql://dichung:local-development-only@localhost:5432/dichung` trong `.env` backend. Nếu đổi mật khẩu Compose, sửa connection string tương ứng. Migrations và seed được chạy khi khởi động; tắt tài khoản demo và đặt `JWT_SECRET` riêng khi triển khai.

## Kiểm tra

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:llm
npm.cmd run test:discovery-contract
npm.cmd run test:integration
npm.cmd run test:phase2
npm.cmd run build:web
```

`test:integration` khởi động API riêng ở cổng 4100, database riêng dưới `artifacts/`; kiểm tra ba tài khoản, đa số, quyền nhóm, bình luận Socket.io và luồng giả lập mưa. `test:llm` dùng máy chủ HTTP giả lập chỉ trong kiểm thử để kiểm tra hợp đồng Responses, loại kết quả sai và thử lại; không chứng minh chất lượng của model thật. Các kiểm tra này không gọi LLM trả phí. `test:ui` kiểm tra giao diện khi API/app đang chạy; trình duyệt Edge được dùng nếu có trên Windows.

## Tài liệu đồ án

- [Thiết kế đủ tám phần](docs/THIET-KE.md)
- [Hợp đồng REST và Socket.io](docs/API-CONTRACT.md)
- [Kịch bản trình bày demo](docs/DEMO.md)
- [Kế hoạch năm giai đoạn](docs/KE-HOACH.md)
- [Nguồn dữ liệu, hạn mức và điều chưa chắc](docs/NGUON-DU-LIEU.md)
- [Bản đồ du lịch, dữ liệu OSM và cấu hình nền tảng](docs/TRAVEL-MAP.md)
- [Phase 2: discovery, planner, bản đồ lịch trình và trạng thái AI thật](docs/PHASE-2-AI.md)

Các kiểm tra đã thực hiện và giới hạn còn lại được ghi tại [báo cáo kiểm thử](docs/KIEM-THU.md). Chưa có API key thì chưa thể khẳng định đã gọi thành công LLM hoặc các nguồn cần khóa bằng tài khoản thực.

Repository môn học: **project-CSW434**; tên ứng dụng: **Đi Chung**.

Demo Studio: [kịch bản chính cho ba LDPlayer](docs/demo/THREE_DEVICE_SCRIPT.md) và [trạng thái kiểm chứng](docs/demo/PRESENTATION_STATUS.md). Chỉ chuẩn bị ba thiết bị theo phạm vi đã chốt.

Buổi bảo vệ: [cách mở và vận hành demo](docs/demo/DEMO_GUIDE.md), [lời dẫn tiếng Anh cho 10 scene](docs/demo/SPEAKER_CUES.md), [kết quả rehearsal mới nhất](docs/demo/DEMO_REHEARSAL_REPORT.md).
