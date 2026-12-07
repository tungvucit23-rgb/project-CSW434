# Checklist phát hành Android

| Gate | Kết quả | Điều kiện hoặc chứng cứ |
|---|---|---|
| Lockfile | PASS | npm ci trong thư mục QA sạch kết thúc mã 0. |
| TypeScript | PASS | tsc --noEmit trên cả hai workspace với source cuối. |
| Lint | UNVERIFIED | Root chưa có script JS lint; lint/assemble trên native source cuối chưa chạy thành công trong phiên này. |
| API, database, auth | PASS giới hạn | SQL và Firebase Emulator qua contract và integration, Auth Emulator 7/7. |
| Unit, E2E | PARTIAL | [Kết quả theo suite](TEST_EXECUTION_REPORT.md). Hồi quy runtime trên bundle cuối còn chờ. |
| Web build | PARTIAL | Export preview đã thành công trước thay đổi cache và origin của session. |
| Production profile | PASS cho config tests | Bảy ca offline kiểm HTTPS, source và signing. |
| Backend production | BLOCKED | Chưa có URL HTTPS có thể truy cập từ điện thoại và chứng cứ health/IAM/index thực. |
| Signing và AAB | BLOCKED | Chưa có khóa phân phối được cung cấp. Không tìm thấy AAB trong thư mục outputs. |
| APK của source cuối, cài lại và lifecycle | BLOCKED | Build Gradle mới chưa được phép chạy do giới hạn phê duyệt của môi trường. |
| Thiết bị thật | UNVERIFIED | Chưa có bằng chứng ARM64 hoặc điện thoại vật lý chạy bản QA này. |

## Build preview và cài trên emulator

Tại root chạy `npm ci`. Dùng JDK 21, Android SDK theo Gradle và debug keystore local theo [hướng dẫn Android](../ANDROID.md). Chạy backend ở cổng 4000 hoặc dùng `npm run preview:ui` với PGlite trong bộ nhớ. Bộ lệnh PowerShell sau tạo APK mới khi môi trường cho phép:

```powershell
$env:EXPO_PUBLIC_APP_ENV='preview'
$env:EXPO_PUBLIC_DATA_SOURCE='api'
$env:EXPO_PUBLIC_API_URL='http://10.0.2.2:4000'
$env:ALLOW_HTTP_DEMO='true'
$env:NODE_ENV='production'
Set-Location apps/mobile/android
.\gradlew.bat :app:assembleRelease '-PreactNativeArchitectures=arm64-v8a,x86_64'
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
adb install -r app/build/outputs/apk/release/app-release.apk
adb shell am start -W -n vn.dichung.travel/.MainActivity
```

Trên điện thoại thật, preview cần địa chỉ LAN/HTTPS mà thiết bị truy cập được. 10.0.2.2 chỉ dùng với Android Emulator. Lưu hash, ABI, API level, page size và kết quả khởi chạy của chính APK vừa build. Kiểm tra đăng nhập, đọc catalogue, map, tạo nhóm/plan, bỏ phiếu, đồng bộ với client thứ hai và force-stop/mở lại.

## Cấu hình phân phối

Đặt `EXPO_PUBLIC_APP_ENV=production`, `EXPO_PUBLIC_DATA_SOURCE=api`, `EXPO_PUBLIC_API_URL` là HTTPS thực và `ALLOW_HTTP_DEMO=false`. Cấp `DICHUNG_KEYSTORE` (đường dẫn tuyệt đối), `DICHUNG_STORE_PASSWORD`, `DICHUNG_KEY_ALIAS` và `DICHUNG_KEY_PASSWORD` qua môi trường build. Chạy `:app:assembleRelease` hoặc `:app:bundleRelease`, kiểm chứng chữ ký và thử trên thiết bị vật lý trước phân phối.

Backend cần cấu hình `NODE_ENV=production`, `JWT_SECRET` từ secret store, `ALLOW_DEMO=false`, `SEED_DEMO=false`, CORS theo origin thật và database phù hợp. Nếu chọn Firebase, thiết lập `AUTH_PROVIDER=firebase`, domains catalogue,core, project ID, Web API key và Admin identity của dịch vụ. Dùng TLS tại host/reverse proxy; không trỏ emulator vào cloud. Chưa thực hiện deploy hoặc tạo dịch vụ tính phí.

## Artifact đã xác minh trên đĩa

`apps/mobile/android/app/build/outputs/apk/release/app-release.apk` là **bản trước đợt audit**, 29.187.125 byte, x86_64, có JS bundle nhúng. SHA-256 `dc79afbb8852b335341c07971a8425315950df738fd01f2297d0a745d8d6fea9`. Pixel 9 4 KB từng cài bản này và mở luồng demo → khám phá → bản đồ. Bằng chứng này không nghiệm thu các thay đổi source mới. Không đưa APK, mật khẩu hoặc keystore vào Git.

## Final Release Sprint 07/12/2026

Gradle assembleRelease, bundleRelease và lintRelease đã thành công cho preview hai ABI ở lượt trước. Lượt rebuild source cuối đang được xác minh trong FINAL_RELEASE_REPORT. Production gate còn thiếu HTTPS, cấu hình Firebase cloud/Android, AI key, signing distribution, kiểm thử điện thoại thật và xử lý dependency high.
