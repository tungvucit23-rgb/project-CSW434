# Demo Đi Chung trên Android Studio (backend Firestore)

Cập nhật: **04/12/2026**. Đã chạy thành công trên Windows 11 + Android Studio, emulator **API 36 "Google Play Intel x86_64 Atom"**, **Expo Go 55.0.7**, backend chạy `FIRESTORE_DOMAINS=catalogue,core` trên Firebase Emulator (project `demo-di-chung`). Không cần dự án Firebase thật, không cần khóa bí mật.

Tài liệu này dành cho người chạy demo và trợ lý AI của họ. Mục [Dành cho trợ lý AI](#dành-cho-trợ-lý-ai) ở cuối tóm tắt các quy tắc và nguyên nhân lỗi đã gặp.

## Tổng quan

| Cửa sổ | Việc | Cổng |
|---|---|---|
| 1 | Firebase Emulator (Firestore + Auth) | 8080, 9099, UI 4401 |
| 2 | Backend Express | 4000 |
| 3 | Android emulator + `adb reverse` | — |
| 4 | Expo (Metro) | 8081 |

Thứ tự bắt buộc: 1 → 2 → 3 → 4. Mọi lệnh dưới đây là **PowerShell**, mở tại thư mục gốc repo. Terminal của Android Studio mặc định là **cmd.exe**: các dòng `$env:...` không chạy trong cmd, nên mở PowerShell riêng hoặc đổi shell của Terminal sang PowerShell.

## Chuẩn bị một lần

1. Node.js 22+, `npm.cmd ci` ở thư mục gốc repo.
2. Firebase CLI và JDK 21+ (xem [TEAM_SETUP](TEAM_SETUP.md)).
3. Android Studio → **Device Manager** → **+ Create Virtual Device** → chọn một điện thoại → system image:
   - **API 36.0 "Baklava"**, Services **Google Play Store**, chọn dòng ⭐ **Google Play Intel x86_64 Atom System Image** (không chọn bản "16 KB Page Size").
   - Không dùng API 37: emulator API 37.1 bị treo ở màn hình trắng có biểu tượng Android. Expo SDK 55 hỗ trợ đến API 36.
   - Tab **Additional settings**: **Default boot = Cold**, RAM 2–4 GB, Graphics = Hardware/Automatic (nếu màn hình vẫn trắng thì thử Software).
4. **Expo Go phải là bản SDK 55** (55.0.x). Lần đầu nhấn `a` ở bước 4, Expo CLI tự hỏi cài bản đúng: trả lời **yes**. Không cài Expo Go từ Play Store (Play Store có bản khác SDK, ví dụ 54 hoặc 58). Nếu tải qua CLI quá chậm: tải APK SDK 55 tại <https://expo.dev/go> rồi cài:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r "$env:USERPROFILE\Downloads\<tên-file>.apk"
   ```

## Chạy demo

### Cửa sổ 1 — Firebase Emulator

```powershell
firebase emulators:start --only firestore,auth --project demo-di-chung
```

Chờ `All emulators ready`. Giao diện xem dữ liệu: <http://127.0.0.1:4401>.

### Cửa sổ 2 — Backend

```powershell
$env:GOOGLE_CLOUD_PROJECT='demo-di-chung'
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
$env:AUTH_PROVIDER='firebase'
$env:FIRESTORE_DOMAINS='catalogue,core'
npm.cmd run seed:firebase -w @di-chung/server
npm.cmd run migrate:firestore -w @di-chung/server -- --demo
npm.cmd run dev -w @di-chung/server
```

- `seed:firebase` nạp thành phố và địa điểm; `migrate:firestore -- --demo` nạp nhóm demo, thành viên, phương án. Emulator không lưu dữ liệu sau khi tắt, nên **chạy lại hai lệnh này mỗi lần khởi động lại cửa sổ 1**.
- Kiểm tra: mở <http://localhost:4000/api/health>, phải thấy `"firestore":{"domains":["catalogue","core"],"ready":true}`.
- Nếu `migrate` báo `Refusing to write to a cloud Firestore project`: biến môi trường chưa được đặt trong cửa sổ này (thường do gõ `set ...` trong PowerShell). Đặt lại bằng `$env:` như trên.

### Cửa sổ 3 — Emulator Android

Device Manager → ▶ thiết bị API 36. Chờ màn hình chính có biểu tượng ứng dụng. Sau đó:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices
& $adb reverse tcp:8081 tcp:8081
& $adb reverse tcp:4000 tcp:4000
```

- `devices` phải có **đúng một** dòng kết thúc bằng `device`. Nếu có hai, tắt emulator cũ.
- `reverse` cho phép app gọi `localhost:4000` trong trường hợp `apps/mobile/.env` có `EXPO_PUBLIC_API_URL=http://localhost:4000`. **Chạy lại hai dòng `reverse` mỗi lần khởi động lại emulator.**

### Cửa sổ 4 — Expo

```powershell
Remove-Item Env:EXPO_PUBLIC_API_URL -ErrorAction SilentlyContinue
$env:EXPO_PUBLIC_DATA_SOURCE='api'
$env:REACT_NATIVE_PACKAGER_HOSTNAME='10.0.2.2'
cd apps\mobile
npx.cmd expo start --clear
```

- Dòng Metro phải là `exp://10.0.2.2:8081`. `10.0.2.2` là địa chỉ emulator dùng để gọi máy tính, không qua Wi-Fi hay tường lửa.
- **Không dùng `--localhost`**: trên Windows, Metro khi đó chỉ nghe IPv6 `[::1]:8081`, emulator không tới được và Expo Go báo `Failed to download remote update`.
- Bấm chuột vào terminal rồi nhấn **`a`**. Chờ dòng `Android Bundled ...`, ứng dụng mở trên emulator. Cảnh báo vàng `SafeAreaView has been deprecated` không ảnh hưởng.
- Nếu ứng dụng không tự mở: mở **Expo Go** trên emulator → **Enter URL manually** → `exp://10.0.2.2:8081`.

## Đăng nhập và kịch bản demo

1. Màn hình đăng nhập, khung **"Công cụ phát triển"** phải ghi nguồn dữ liệu **API**. Nếu ghi Mock, chạm **"Dùng API"**.
2. Kéo xuống **DEMO** → đăng nhập **leader** (Minh Anh). Trong <http://127.0.0.1:4401> → **Authentication** sẽ thấy `demo-leader`.
3. Người thứ hai: mở <http://localhost:8081> trên trình duyệt máy tính (Metro ở cửa sổ 4 phục vụ cả web) → DEMO → **member** (Hoàng Nam). Người thứ ba: cửa sổ ẩn danh → **third** (Thảo Vy).
4. Làm theo [kịch bản trình diễn](../DEMO.md): wishlist và bình luận đồng bộ realtime, tạo lịch AI, biểu quyết đa số, giả lập mưa và đổi lịch. Sau mỗi thao tác có thể mở Emulator UI → **Firestore** để chỉ dữ liệu vừa ghi.

Bản đồ web dùng nền OpenStreetMap; nếu bị `Access blocked`, đặt `EXPO_PUBLIC_MAP_TILE_URL` trong `apps/mobile/.env` (xem `apps/mobile/.env.example`, không commit key).

## Tắt và chạy lại

- Tắt: nhấn **Ctrl+C** ở cửa sổ 4, 2, 1, rồi tắt emulator.
- Chạy lại: làm lại đủ 4 cửa sổ theo thứ tự. Bắt buộc lặp lại: `seed:firebase` + `migrate:firestore -- --demo` (cửa sổ 2) và hai dòng `adb reverse` (cửa sổ 3).
- Biến `$env:` chỉ sống trong cửa sổ PowerShell đã đặt nó; mở cửa sổ mới phải đặt lại.

## Sự cố đã gặp và cách xử lý

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `{"error":"Không tìm thấy API."}` | Mở sai đường dẫn (thiếu `/api`) | Mở `http://localhost:4000/api/health`; thông báo này nghĩa là backend đang chạy |
| `migrate` báo `Refusing to write to a cloud Firestore project` | Biến `FIRESTORE_EMULATOR_HOST` chưa được đặt | Đặt bằng `$env:` trong PowerShell (cmd dùng `set TEN=giatri`) |
| `cd %LOCALAPPDATA%\...` báo không tìm thấy đường dẫn | Cú pháp cmd trong PowerShell | PowerShell dùng `"$env:LOCALAPPDATA\..."`, chạy chương trình bằng `& "đường-dẫn\adb.exe"` hoặc `.\adb` |
| Emulator đứng ở màn hình trắng có biểu tượng Android | Image API 37.1 / snapshot quick boot hỏng | Dùng emulator API 36, Default boot = Cold; Device Manager → ⋮ → Cold Boot Now |
| Màn hình đen, không có thanh trạng thái | Emulator đang ngủ | Nhấn nút ⏻ trên thanh công cụ emulator |
| `Expo Go x is recommended for SDK 55.0.0 ... Install?` | Expo Go trên emulator khác SDK | Trả lời **yes**, hoặc cài APK SDK 55 từ expo.dev/go |
| `Could not uninstall app "host.exp.exponent"` (exit 255) | Emulator phản hồi chậm/treo | Cold boot emulator, hoặc gỡ tay: giữ biểu tượng Expo Go → App info → Uninstall, rồi nhấn `a` lại |
| `Failed to download remote update` | Emulator không tới được Metro | Chạy Expo không có `--localhost`, với `REACT_NATIVE_PACKAGER_HOSTNAME=10.0.2.2`. Kiểm tra `netstat -ano \| findstr :8081`: phải là `[::]:8081` hoặc `0.0.0.0:8081`, không được chỉ `[::1]:8081` |
| `No apps connected. Sending "reload" ... failed` | App mất kết nối với Metro (cùng nguyên nhân trên) | Như trên, rồi nhấn `a` |
| Đăng nhập báo `Network request failed` | App không gọi được backend | Kiểm tra cửa sổ 2 đang chạy, `/api/health` OK, chạy lại `adb reverse tcp:4000 tcp:4000` |
| Màn hình đăng nhập ghi Mock | `EXPO_PUBLIC_DATA_SOURCE` chưa đặt trong cửa sổ Expo | Chạm "Dùng API", hoặc đặt biến rồi khởi động lại Expo |

## Dành cho trợ lý AI

Khi hỗ trợ chạy demo này, tuân thủ:

- Hệ điều hành là Windows. Dùng cú pháp **PowerShell** (`$env:TEN='giatri'`, `Remove-Item Env:TEN`, `npm.cmd`, `npx.cmd`). Hỏi người dùng đang ở PowerShell hay cmd trước khi đưa lệnh nếu không rõ; terminal của Android Studio mặc định là cmd.
- Thứ tự: Firebase Emulator → backend (seed, migrate `--demo`, dev, kiểm tra `/api/health`) → emulator API 36 + `adb reverse` 8081 và 4000 → Expo với `REACT_NATIVE_PACKAGER_HOSTNAME=10.0.2.2`, không `--localhost`.
- Địa chỉ: emulator gọi máy tính qua `10.0.2.2`. Khi không đặt `EXPO_PUBLIC_API_URL`, app Android tự dùng `http://10.0.2.2:4000` (`apps/mobile/src/api.ts`); web dùng `http://<hostname>:4000`. Backend nghe `0.0.0.0:4000`.
- Expo Go phải đúng SDK 55; không dùng bản Play Store.
- Tài khoản demo: `demo-leader` (Minh Anh), `demo-member` (Hoàng Nam), `demo-third` (Thảo Vy), nhóm `demo-group`. Đăng nhập demo dùng custom token, **chỉ hoạt động trên Auth Emulator**.
- **Không** chạy `seed:firebase` hoặc `migrate:firestore` với dự án Firebase thật, **không** thêm `--allow-production`. Chuyển dữ liệu thật theo [CUTOVER_RUNBOOK](CUTOVER_RUNBOOK.md) và cần chủ dự án đồng ý.
- **Không** commit `.env`, khóa bản đồ, service account hay mật khẩu; không dán khóa vào chat. Không chạy `firebase init` trong repo.
- Khi lỗi, xin ảnh chụp **terminal Expo** và **emulator** trước khi đoán. `Android Bundled` không xuất hiện nghĩa là emulator chưa tới được Metro (lỗi mạng), không phải lỗi mã nguồn.
- Không sửa mã nguồn để vượt qua lỗi môi trường; mọi lỗi trong bảng trên đều xử lý bằng cấu hình và lệnh.
