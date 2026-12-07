# Quy tắc nghiệp vụ
- Danh sách bỏ phiếu là snapshot người có quyền khi tạo phương án. Ngưỡng YES là floor(N/2)+1. Chỉ cập nhật lịch chính thức sau giao dịch phê duyệt. Cùng người gửi lại một phiếu không tăng số phiếu.
- Leader thay đổi ràng buộc ngày/giờ/ngân sách làm proposal cũ mất hiệu lực. Người ngoài không được xem dữ liệu nhóm hoặc vào phòng socket.
- Wishlist theo cặp nhóm/địa điểm. Đánh giá theo bộ ba nhóm/địa điểm/người dùng. Thay số sao không tăng số người chấm. Bình luận thuộc một địa điểm trong thành phố của nhóm hoặc một plan của chính nhóm; chỉ tác giả được sửa/xóa.
- Dự báo và đề xuất AI là đầu vào cho quyết định của nhóm. Không chuyển lịch chính thức chỉ vì có mưa. Thời gian theo Asia/Ho_Chi_Minh. Không công bố một giá vé chưa biết là miễn phí.
- Leader mời tài khoản đã đăng ký bằng email và có thể thu hồi khi lời mời còn chờ. Chỉ người nhận được nhận/từ chối. Mã mời dùng cho lần tham gia đầu tiên. Người đã rời hoặc bị xóa cần lời mời đích danh mới.
- Leader phải chuyển quyền cho một thành viên đang hoạt động trước khi rời, hoặc giải tán nhóm. Giải tán đóng tất cả membership, hủy lời mời, đóng proposal đang bỏ phiếu và giữ lịch đã duyệt cùng lịch sử phiếu. Khi một người rời nhóm, snapshot cử tri và các phiếu đã ghi được giữ nguyên.
- Lịch cá nhân thuộc tài khoản tạo lịch. Lưu/xóa cần đúng phiên bản đang đọc. Thay đổi lịch cá nhân độc lập với lịch đã duyệt của nhóm.

## Final Release Sprint 07/12/2026

Leader chuyển quyền trước khi rời hoặc giải tán. Người rời/bị xóa cần lời mời đích danh mới. Snapshot biểu quyết và lịch đã duyệt được giữ. Lịch cá nhân lưu/xóa theo ownership và expectedRevision. Android push cần người dùng cấp quyền và Firebase cloud.
