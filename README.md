# Đi Chung — lập lịch du lịch nhóm

Ứng dụng giúp nhóm bạn khám phá địa điểm, lưu wishlist, tạo lịch trình theo sở thích/ngân sách/thời tiết và biểu quyết chọn lịch chính thức. Giao diện tiếng Việt, phát triển bằng React Native + Expo, backend Express và cộng tác realtime.

**AI chỉ đề xuất. Lịch nhóm chỉ thay đổi khi biểu quyết đạt điều kiện của backend.**

Repository môn học: [project-CSW434](https://github.com/tungvucit23-rgb/project-CSW434). Tên sản phẩm: **Đi Chung**, phiên bản **1.0.0**. Nhánh bàn giao hiện tại: [`release/final-sprint`](https://github.com/tungvucit23-rgb/project-CSW434/tree/release/final-sprint). Cập nhật ngày **08/12/2026**.

## Chức năng

- Khám phá địa điểm Đà Lạt/Vũng Tàu, tìm kiếm, bộ lọc, chi tiết và bản đồ.
- Tạo/tham gia nhóm, lưu sở thích từng thành viên và wishlist chung.
- Đánh giá, bình luận, thông báo và đồng bộ hoạt động qua Socket.io.
- Discovery gợi ý chuyến đi; Planner tạo phương án theo thời gian, ngân sách, sở thích và dữ kiện thời tiết.
- So sánh phương án, biểu quyết, lịch chính thức và lịch sử thay đổi.
- Theo dõi thời tiết, radar khi có dữ liệu và đề xuất đổi lịch khi nguy cơ mưa.
- Lập, chỉnh sửa và lưu lịch trình cá nhân.

Android và web dùng Leaflet/OpenStreetMap; thư viện bản đồ đi cùng ứng dụng, nền bản đồ cần Internet. iOS có mã nguồn nhưng chưa có IPA hoặc nghiệm thu tương đương Android.

## Kiến trúc và công nghệ

| Thành phần | Công nghệ / vai trò |
| --- | --- |
| `apps/mobile` | Expo SDK 55, React Native 0.83, React 19, TypeScript; Android và web |
| `apps/server` | Node.js, Express 5, Socket.io, Zod, Firebase Admin |
| Lưu trữ | PostgreSQL/PGlite mặc định; Firestore cho các domain đã triển khai |
| Đăng nhập | Legacy JWT hoặc Firebase Auth; Firebase Emulator cho demo tích hợp |
| AI | Gemini / OpenAI qua backend; fallback `RULE_BASED` |
| Thời tiết | Open-Meteo, WeatherAPI, Tomorrow.io; radar theo dữ liệu RainViewer |
| Kiểm thử | TypeScript, Node test runner, Playwright, contract và emulator tests |

```text
apps/mobile/              Giao diện, adapters Mock/API, native Android
apps/server/              API, repositories, migrations, seed và worker
docs/team/                Cài đặt theo vai trò, API và bàn giao
docs/demo/                Kịch bản trình diễn và nghiệm thu
docs/qa/                  Kiểm thử và kiểm tra phát hành
docs/report/              Nguồn báo cáo LaTeX và ảnh minh họa
scripts/                  Kiểm thử, demo, audit và đóng gói
.github/workflows/        CI
firebase.json             Cấu hình emulator
firestore.rules           Quy tắc truy cập Firestore
docker-compose.yml        PostgreSQL local tùy chọn
```

## Yêu cầu

- Node.js **22 trở lên**, npm và Git. Cài dependencies tại root bằng `npm ci`.
- Web/Mock Mode không cần Firebase, Docker hoặc khóa API.
- Firebase Emulator cần Java tương thích Firebase CLI trong lockfile; bộ demo trên máy chuẩn bị dùng **JDK 21**.
- Build APK cần JDK 17 trở lên và Android SDK/NDK theo cấu hình Gradle. Script đóng gói cần Python 3.10+. Lần build đầu cần Internet và dung lượng cho toolchain.

Các ví dụ dùng PowerShell và `npm.cmd`. Trên macOS/Linux dùng `npm`; build Android thủ công dùng `./gradlew`.

## Bắt đầu nhanh — giao diện mẫu

```powershell
git clone --branch release/final-sprint https://github.com/tungvucit23-rgb/project-CSW434.git
cd project-CSW434
npm.cmd ci
Copy-Item apps/mobile/.env.example apps/mobile/.env
npm.cmd run web
```

Mở <http://localhost:8081>. Template đặt `EXPO_PUBLIC_DATA_SOURCE=mock` để xem dữ liệu mẫu ngay. Muốn thử nhiều người và đồng bộ realtime, dùng API Mode bên dưới.

## Chạy đầy đủ với backend local

Tạo cấu hình backend và chạy API trong terminal thứ nhất:

```powershell
Copy-Item apps/server/.env.example apps/server/.env
npm.cmd run server
```

Trong terminal thứ hai tại root:

```powershell
$env:EXPO_PUBLIC_DATA_SOURCE='api'
$env:EXPO_PUBLIC_API_URL='http://127.0.0.1:4000'
npm.cmd run web
```

API health: <http://127.0.0.1:4000/api/health>. Mặc định backend dùng PGlite, tự migration/seed và lưu dưới `apps/server/.data/`. Persona demo chỉ phục vụ local. Dùng các phiên trình duyệt/thiết bị độc lập cho từng thành viên khi kiểm tra bình luận và biểu quyết.

Android Emulator dùng `http://10.0.2.2:4000`; điện thoại thật dùng `http://<IP-LAN-máy-tính>:4000` và cùng mạng. Cập nhật địa chỉ trong **Kết nối máy chủ / chạy trên điện thoại** hoặc `EXPO_PUBLIC_API_URL` trước build. Backend phải truy cập được từ thiết bị.

### PostgreSQL riêng — tùy chọn

```powershell
docker compose up -d
```

Đặt `DATABASE_URL` trong `apps/server/.env` theo user/password/database của Compose. Mật khẩu mặc định trong Compose chỉ dành cho phát triển local. Không đưa chuỗi kết nối có mật khẩu vào README, issue hoặc commit.

### Firebase Auth và Firestore

Xem [Android + Firebase Emulator](docs/team/ANDROID_DEMO.md), [template backend](apps/server/.env.firebase.example) và [template client](apps/mobile/.env.firebase.example). Backend hỗ trợ `AUTH_PROVIDER=firebase` và `FIRESTORE_DOMAINS=catalogue,core`; Auth Emulator, Firestore Emulator và client phải cùng project.

Dùng project `demo-*` và emulator riêng khi thử reset/migration; đọc [tài liệu backend](apps/server/README.md) trước khi chuyển kho dữ liệu. Không chạy reset demo trên dữ liệu thật.

## Cấu hình và bảo mật

| Biến | Nơi đặt | Ý nghĩa |
| --- | --- | --- |
| `EXPO_PUBLIC_DATA_SOURCE` | Client | `mock` hoặc `api` |
| `EXPO_PUBLIC_API_URL` | Client | URL API mà thiết bị truy cập được |
| `EXPO_PUBLIC_APP_ENV` | Client/build | `preview`; production phải qua release guard |
| `EXPO_PUBLIC_FIREBASE_*` | Client | Cấu hình Firebase public; không phải private key |
| `AUTH_PROVIDER`, `FIRESTORE_DOMAINS` | Backend | Identity và kho dữ liệu |
| `DATABASE_URL`, `JWT_SECRET` | Backend | Bí mật; không đưa vào client/Git |
| `AI_PROVIDER` | Backend | `GEMINI`, `OPENAI` hoặc `RULE_BASED` |
| `GEMINI_API_KEY`, `OPENAI_API_KEY` | Backend | Khóa riêng, không dùng `EXPO_PUBLIC_*` |
| `WEATHERAPI_KEY`, `TOMORROW_API_KEY` | Backend | Khóa thời tiết |

Xem [cấu hình AI thật](docs/team/REAL_AI_SETUP.md) và [template AI](apps/server/.env.ai.local.example). Bộ demo đọc `apps/server/.env.ai.local`; server trực tiếp dùng biến môi trường hoặc `.env` theo cấu hình server. Chọn model theo quyền tài khoản provider.

- Chỉ commit template `.env*.example` đã bỏ giá trị bí mật.
- `.env` thật, JWT, database local, snapshot/tài khoản emulator, log, service account, keystore và APK build bị loại khỏi source bởi `.gitignore` và audit.
- Biến `EXPO_PUBLIC_*` có thể được nhúng vào JavaScript/APK; chỉ dùng cấu hình công khai.
- Khi triển khai: HTTPS, JWT secret ngẫu nhiên, tắt `ALLOW_DEMO`/`SEED_DEMO`, giới hạn CORS và ký Android bằng keystore phân phối riêng.
- Nếu khóa từng bị commit, thu hồi/đổi khóa tại provider; xóa file trong commit mới không xóa lịch sử Git.

## Build và đóng gói

### Web

```powershell
$env:EXPO_NO_DOTENV='1'
$env:EXPO_PUBLIC_APP_ENV='preview'
$env:EXPO_PUBLIC_DATA_SOURCE='mock'
npm.cmd run build:web
```

Static export ở `apps/mobile/dist/`; serve bằng HTTP server. Muốn web nối API, đặt `EXPO_PUBLIC_DATA_SOURCE=api` và URL phù hợp trước build. Web export không chứa backend.

### APK Android và bộ bàn giao

Sau khi commit source đã kiểm tra, trên Windows:

```powershell
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
# Chọn JDK đã cài qua JAVA_HOME nếu cần.
npm.cmd run package:release
```

Script yêu cầu working tree sạch, audit source, tắt đọc `.env` local và loại cấu hình client kế thừa. Web chạy **Mock Mode**; APK **preview/API Mode** cho `arm64-v8a,x86_64` kết nối backend local mặc định tại `http://10.0.2.2:4000`. APK cần server đang chạy; đổi địa chỉ tại phần kết nối máy chủ khi dùng điện thoại thật. Không ghi đè bộ demo đã nghiệm thu trong `artifacts/demo/`.

Đầu ra: `artifacts/packages/<commit>/`.

| Tệp | Nội dung |
| --- | --- |
| `DiChung-1.0.0-preview.apk` | APK tự chứa JavaScript, ký debug để cài thử, không cần Metro |
| `DiChung-1.0.0-web.zip` | Static web Mock Mode |
| `DiChung-1.0.0-source.zip` | Source đúng commit, không có `.git`, dependencies hoặc dữ liệu local |
| `SHA256SUMS.txt` | SHA-256 của ba gói |
| `RELEASE.json` | Commit, cấu hình build công khai, kết quả quét gói |
| `INSTALL.txt` | Hướng dẫn cài và giới hạn |

Script quét từng entry ZIP/APK, kiểm tra token phổ biến và dò giá trị bí mật backend đang có trên máy mà không in chúng. Đây là kiểm tra bổ sung, không bảo đảm nhận diện mọi dạng bí mật. Chỉ chia sẻ ba gói và metadata sau khi script báo `PACKAGING PASS`; log build giữ local.

Cài bằng `adb install -r <đường-dẫn-apk>` hoặc mở file trên thiết bị. Xem [Android](docs/ANDROID.md) để build thủ công, xử lý ABI/WebView và cấu hình production. Preview không phải gói phát hành Google Play. Source ZIP chạy backend sau khi giải nén, `npm ci` và cấu hình theo README. Không nén toàn bộ thư mục làm việc để chia sẻ.

### Demo LDPlayer có sẵn trên máy tác giả

`START_DEMO.bat` mở baseline theo [hướng dẫn demo](docs/demo/DEMO_GUIDE.md). `START_DEMO_RICH.bat` dùng dataset riêng theo [DEMO_RICH](docs/demo/DEMO_RICH.md). Các workflow này cần artifacts/checkpoint/thiết bị đã chuẩn bị; clone source và bộ preview không tự có snapshot đó.

Xem [trạng thái nghiệm thu](docs/demo/PRESENTATION_STATUS.md). Dùng đúng hướng dẫn reset của từng dataset để giữ dữ liệu cần thiết.

## Kiểm thử và CI

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run test -w @di-chung/mobile
npm.cmd run test:llm
npm.cmd run test:integration
npm.cmd run test:discovery-contract
node scripts/team-audit.mjs
node scripts/validate-team-handoff.mjs
node scripts/validate-source-publication.mjs --tracked
```

`test:llm` dùng provider stub, không chứng minh model thật hoặc gọi dịch vụ trả phí. Integration tests dùng database cô lập dưới `artifacts/`; test Firebase yêu cầu emulator. Xem [test plan](docs/qa/TEST_PLAN.md) và [release checklist](docs/qa/RELEASE_CHECKLIST.md).

[GitHub Actions](.github/workflows/check.yml) chạy cài từ lockfile, typecheck, server/mobile tests, audit tài liệu/source, LLM contract, integration và web export trên Node 22. Xem kết quả của đúng commit trên GitHub; có workflow không đồng nghĩa lần chạy mới đã đạt.

## Giới hạn

- Mock Mode, thời tiết DEMO và `RULE_BASED` có nhãn; không coi là AI/thời tiết thật.
- Thiếu khóa, provider lỗi hoặc model không qua validator có thể dẫn tới fallback. Xem [AI acceptance](docs/qa/REAL_AI_ACCEPTANCE.md) cho bằng chứng theo workflow.
- Giá vé/giờ mở cửa chưa xác minh được tách khỏi giả định lập lịch. Haversine là ước lượng, không phải chỉ đường giao thông.
- Đồng thuận nguồn thời tiết không phải xác suất mưa tổng hợp. Radar gần đây không tự dự báo mưa tương lai.
- Android 16 KB page size, iOS, tải production và Firebase Performance Console chưa được xác nhận đầy đủ; xem tài liệu Android và QA.

## Tài liệu dự án

- [Bàn giao theo vai trò](docs/team/README.md), [cài máy](docs/team/TEAM_SETUP.md), [Git workflow](docs/team/GIT_WORKFLOW.md)
- [Thiết kế](docs/THIET-KE.md), [REST / Socket.io](docs/API-CONTRACT.md)
- [Nguồn dữ liệu và hạn mức](docs/NGUON-DU-LIEU.md), [bản đồ và chất lượng dữ liệu](docs/TRAVEL-MAP.md)
- [Báo cáo kiểm thử](docs/KIEM-THU.md), [quyết định phát hành](docs/qa/FINAL_RELEASE_REPORT.md)
- [Build báo cáo học thuật](docs/report/REPORT_BUILD.md)

Repository chưa cấp giấy phép mã nguồn chung; trao đổi với chủ sở hữu trước khi phân phối lại. Giữ giấy phép thư viện vendor và attribution OpenStreetMap/nguồn ảnh.
