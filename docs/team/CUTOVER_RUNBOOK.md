# Runbook chuyển backend sang Firestore (Backend plan stage 9)

Cập nhật: **03/12/2026**. Áp dụng cho nhánh `feat/backend-cutover`. Mục tiêu: chuyển dữ liệu SQL/PGlite sang Firestore của dự án dev `di-chung-dev` rồi bật `FIRESTORE_DOMAINS=catalogue,core`. **Một lần chuyển, không ghi song song (no dual-write).** Thiết kế dữ liệu ở [DATABASE_DEVELOPMENT_PLAN §6](DATABASE_DEVELOPMENT_PLAN.md), biến môi trường ở [ENV_SETUP](ENV_SETUP.md).

> Các bước 2–7 thay đổi dự án Firebase thật. **Chỉ chạy khi chủ dự án (Tùng) và người phụ trách Backend/Database đã đồng ý**, có người theo dõi từ đầu đến cuối và đã chọn khung giờ không ai dùng app.

## 0. Điều kiện trước khi chuyển

Tất cả phải xanh trên chính commit sẽ triển khai (ghi lại output vào `artifacts/`, không commit):

| Lệnh | Kỳ vọng | Kết quả gần nhất (03/12/2026, máy Windows của Huân) |
|---|---|---|
| `npm.cmd test` | 0 fail | 80 pass / 0 fail / 54 skip (emulator) |
| `firebase emulators:exec --only firestore --project demo-di-chung "npm run test:firestore -w @di-chung/server"` | tất cả pass | **47/47**, gồm 7 test chuyển dữ liệu: dữ liệu thật từ các tính năng → Firestore → mọi repository trả đúng như SQL |
| `firebase emulators:exec --only firestore,auth --project demo-di-chung "npm run test:firebase"` | 16 integration checks | **16/16** trên Firestore + Auth emulator |
| `npm.cmd run test:api-contract` | 41 operations | **41/41, 54 lời gọi** (SQL) |
| `firebase emulators:exec --only firestore,auth --project demo-di-chung "npm run test:api-contract:firebase"` | 41 operations | **41/41, 54 lời gọi** (Firestore) — mọi response khớp `apps/mobile/src/types.ts` |

Cũng cần: tài khoản Google có quyền Owner/Editor trên `di-chung-dev`; Firebase CLI đã `firebase login`; Email/Password provider đang bật (đã bật).

## 1. Biết trước: đăng nhập DEMO trên Firebase thật

- `POST /auth/demo` với Firebase dùng custom token, **chỉ chạy trên Auth emulator**. Trên `di-chung-dev` thật, ba persona `leader/member/third@dichung.demo` **không đăng nhập được** (đúng thiết kế, tránh tài khoản dùng chung trên cloud).
- Cách demo trên cloud: đăng ký 2–3 tài khoản thật bằng email nhóm, một người tạo nhóm **mode DEMO**, người khác vào bằng mã mời. Giả lập mưa, phương án, biểu quyết vẫn chạy như emulator. Hoặc trình diễn trên emulator (`test:firebase` đã chứng minh toàn luồng).
- Nhóm quyết định trước buổi báo cáo dùng cách nào.

## 2. Đưa indexes và rules lên dự án dev

```
firebase deploy --only firestore:indexes,firestore:rules --project dev
```

- `dev` là alias của `di-chung-dev` trong `.firebaserc`. **Không chạy `firebase init`** (sẽ ghi đè `firebase.json`/rules).
- Chờ mọi composite index ở trạng thái **Enabled** (Firebase Console → Firestore → Indexes, hoặc `firebase firestore:indexes --project dev`). Query cần index sẽ lỗi `FAILED_PRECONDITION` nếu index chưa xong.
- Rules: deny toàn bộ client, chỉ đọc `cities`/`places`. Backend ghi bằng Admin SDK (Rules không áp lên Admin), nên quyền được kiểm trong Express.

## 3. Dừng ghi và sao lưu SQL

1. Dừng server (`Ctrl+C`), để không còn ghi vào SQL.
2. Sao lưu:
   - PGlite (mặc định, thư mục `apps/server/.data` hoặc `PGLITE_DATA_DIR`): **sau khi server đã dừng**, copy cả thư mục sang nơi ngoài Git, ví dụ `..\backup\pglite-2026-12-xx`.
   - PostgreSQL (nếu có `DATABASE_URL`): `pg_dump --format=custom --file=..\backup\dichung-2026-12-xx.dump "<DATABASE_URL>"`.
3. Ghi lại thời điểm dừng. Từ đây đến bước 8, không chạy server với SQL nữa.

## 4. Thông tin đăng nhập Admin cho máy chạy migration

Dùng Application Default Credentials, **không tạo/tải service account key** nếu không cần:

```
gcloud auth application-default login
set GOOGLE_CLOUD_PROJECT=di-chung-dev
set FIRESTORE_EMULATOR_HOST=
set FIREBASE_AUTH_EMULATOR_HOST=
```

Hai biến emulator phải **rỗng**, nếu không lệnh sẽ ghi vào emulator. Không dán key hay mật khẩu vào chat, issue hay commit.

## 5. Chạy thử (dry run)

```
npm run migrate:firestore -w @di-chung/server -- --dry-run
```

- Đọc dữ liệu SQL đã cấu hình (cùng `.env` của server), **không ghi gì**.
- Bắt buộc `"problems": []`. Nếu có problem (vd. nhóm có 2 trưởng nhóm, mục wishlist trỏ tới địa điểm không tồn tại): dừng, sửa dữ liệu nguồn có người duyệt, chạy lại. Script **không tự bỏ bản ghi**.
- Đọc `notes`: số tài khoản mật khẩu cũ cần tạo trên Firebase Auth (bước 7).

## 6. Chuyển dữ liệu

```
npm run migrate:firestore -w @di-chung/server -- --allow-production
```

- Ghi catalogue (giữ địa điểm do người vận hành sửa), rồi users, groups, members, preferences, wishlist, plans + items + **mọi phiếu (kể cả chưa bầu)**, comments (kể cả đã xóa mềm), notifications, activity, alerts, weather, AI log, request log và khóa duy nhất (mã mời, chống trùng cảnh báo).
- ID giữ nguyên hoặc tất định, nên **chạy lại an toàn** (ghi đè đúng document cũ, không tạo version/phiếu/thông báo mới). Không tạo sự kiện outbox, không gửi lại thông báo cũ. Không sao chép mật khẩu.
- Exit code 0 và `"verification": {"missing": [], "mismatches": []}` mới là thành công. Manifest ID cũ → ID mới nằm trong `artifacts/migration/` (ngoài Git), **giữ lại** cùng bản sao lưu.

## 7. Tài khoản đăng nhập

- Dữ liệu DEMO: không cần làm gì (xem mục 1).
- Tài khoản đã đăng ký bằng mật khẩu ở SQL (nếu `notes` báo có): Firebase không nhận được hash mật khẩu cũ. Cần tạo tài khoản Firebase Auth **cùng UID** với user cũ rồi gửi email đặt lại mật khẩu (`POST /auth/forgot-password`). Hiện chưa có script tự động cho bước này. Nếu dữ liệu dev có tài khoản thật, báo Backend làm trước bước 8. Nếu UID/email đã tồn tại trên Firebase: dừng và đối soát, không gộp tự động.

## 8. Bật Firestore cho server

Trong `apps/server/.env` (file riêng, không commit):

```
AUTH_PROVIDER=firebase
FIRESTORE_DOMAINS=catalogue,core
GOOGLE_CLOUD_PROJECT=di-chung-dev
FIREBASE_WEB_API_KEY=<apiKey trong cấu hình web app di-chung-dev>
```

Xóa hoặc để rỗng `FIRESTORE_EMULATOR_HOST` và `FIREBASE_AUTH_EMULATOR_HOST`. Khởi động `npm run dev -w @di-chung/server`. Server tự dừng nếu thiếu `catalogue` hoặc `AUTH_PROVIDER=firebase`.

## 9. Kiểm tra sau khi bật

1. `GET /api/health` → 200, `status: "ok"`, `firestore.ready: true`.
2. Đăng ký tài khoản mới, đăng nhập, `GET /auth/me`.
3. Tạo nhóm, vào bằng mã mời từ tài khoản thứ hai, thêm wishlist + ghi chú, bình luận (tài khoản kia nhận realtime).
4. Tạo phương án (`RULE_BASED` nếu chưa có OpenAI key), hai người bầu → lịch được áp dụng đúng một lần.
5. Nhóm DEMO: giả lập mưa → có cảnh báo và phương án đổi lịch, lịch chưa đổi trước khi đủ phiếu.
6. Firebase Console: document mới xuất hiện trong `groups`, `plans`, `outbox` chuyển `DONE`.

Ghi kết quả từng bước. Bất kỳ bước nào lỗi → mục 10.

## 10. Quay lại (rollback)

- Dừng server, bỏ `core` (`FIRESTORE_DOMAINS=` hoặc `catalogue`), đặt `AUTH_PROVIDER=legacy`, khởi động lại: app chạy lại trên SQL như trước bước 3. Nếu SQL bị hỏng thì khôi phục từ bản sao lưu bước 3.
- **Dữ liệu tạo trên Firestore sau bước 8 không tự quay về SQL** (không ghi song song). Vì vậy kiểm tra bước 9 ngay sau khi bật, trước khi người dùng thật ghi dữ liệu.
- Dữ liệu Firestore đã chuyển có thể giữ nguyên để chạy lại migration sau khi sửa (idempotent).

## 11. Giới hạn đã biết

- Realtime vẫn qua Socket.io: Firestore ghi `outbox` trong cùng transaction, publisher trong server phát sau khi commit (ít nhất một lần; app chỉ tải lại). Hiện chạy một instance server; nhiều instance cần thêm adapter Socket.io và giới hạn tốc độ dùng chung.
- Rate limit và cache gợi ý nằm trong bộ nhớ server.
- Payload thô lớn hơn 400 KB (dự báo thời tiết, AI input) chỉ lưu checksum, vì chưa có Cloud Storage.
- Radar gọi RainViewer trực tiếp; không có mạng thì trả 502 (lỗi đã khai báo).
- Chưa có kiểm thử Rules riêng (Database) và CI chạy emulator; frontend cần Firebase Auth SDK + làm mới token khi chuyển app sang API Mode.
