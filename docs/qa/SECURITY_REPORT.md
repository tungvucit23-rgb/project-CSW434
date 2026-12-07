# Kiểm tra bảo mật
Phạm vi gồm source, cấu hình, quyền trên test account và database QA. Trạng thái security production còn mở.

- Backend xác minh JWT hoặc Firebase ID token, kiểm membership phía server và chốt người được bỏ phiếu. Socket kiểm token khi connect, kiểm lại nhóm lúc join và ngắt khi hết hạn.
- Firestore Rules mặc định từ chối đọc/ghi ngoài catalogue công khai. Admin SDK dùng quyền của service identity nên router và repository phải tự kiểm membership. Test xác minh outsider không đọc feedback, không ghi sao, member không sửa/xóa bình luận của người khác.
- Rating lấy uid từ token, body strict và từ 1 đến 5. Firestore ghi aggregate, vote và outbox trong cùng transaction. SQL dùng parameter binding. Zod, giới hạn body, rate limiter, CORS whitelist và Helmet nằm ở lớp Express.
- Không ghi token/mật khẩu vào báo cáo. Source publication audit rà các mẫu secret; kết quả chỉ áp dụng trong phạm vi file được quét. Không kiểm tra IAM cloud, TLS thực tế, retention logs production hoặc khả năng chịu tải trên Internet.
- Khi release: chỉ dùng backend HTTPS đã duyệt, keystore phân phối riêng, demo/seed tắt, private credentials ở backend. Các yêu cầu này là điều kiện release.

## Final Release Sprint 07/12/2026

Source publication scan đạt 308 candidates, 283 Markdown links trước cập nhật tài liệu. Dependency audit phát hiện 29 cảnh báo, gồm 10 high và 19 moderate. Các gợi ý npm audit yêu cầu thay phiên bản lớn, cần đánh giá tương thích trước cập nhật. Đây là release blocker còn mở. Chưa kiểm chứng cloud IAM, FCM delivery hoặc production Rules. Artifact preview dùng debug signing.
