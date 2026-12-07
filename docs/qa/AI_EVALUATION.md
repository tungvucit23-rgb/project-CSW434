# Đánh giá AI
**21/21 tình huống release đạt với bộ gợi ý theo luật**, chạy qua bộ lọc thực và bộ kiểm tra output dùng bởi AI Discovery. File discovery.test.ts có 34 test đạt tổng cộng. Bộ kiểm tra HTTP riêng đạt 8 trường hợp Discovery và 4 trường hợp Planner với provider test double.

| Nhóm | Tình huống thực thi | Điều kiện kiểm |
|---|---|---|
| Sở thích | Thiên nhiên, văn hóa, ăn uống, văn hóa trong nhà, ngoài trời, gia đình trong nhà, nhiếp ảnh, hai phong cách, hai danh mục | ID thuộc catalogue và thành phố; lọc loại/môi trường khi yêu cầu; lý do tham chiếu dữ kiện cho phép. |
| Ngân sách | 0 và mức tối đa, giá nguồn đúng biên hoặc vượt biên | Không biến giá chưa biết thành miễn phí. |
| Thời gian | 30 phút, 3 giờ, cả ngày, sau giờ đóng | Điểm dừng vừa khung giờ sau khi tính thời gian di chuyển; cửa sổ không khả thi trả rỗng. |
| Thời tiết | Mưa và chọn ngoài trời, mưa và chọn trong nhà, thiếu dữ liệu, nhiếp ảnh khi thiếu dữ liệu | Không coi thiếu dự báo là trời đẹp. Có thể loại hết điểm ngoài trời. |
| Dữ liệu và xếp hạng | Thành phố không có ứng viên, chỉ lấy 1 hoặc tối đa 12 | Số lượng có giới hạn, thứ hạng/ID/fact ID hợp lệ. |
| Provider lỗi | HTTP test double trả unknown ID, sai facts/reason, refusal, incomplete và disconnect | Giới hạn retry, fallback có nhãn, không công bố là kết quả từ model. |

Các tình huống dùng danh mục dự án, ngân sách và thời tiết fixture. Chưa đánh giá trực tiếp model thương mại, chất lượng tiếng Việt qua người dùng, thời gian lái xe từ dịch vụ routing hoặc forecast production. Các lượt gọi AI thật chưa được tính PASS.

[Bộ test chất lượng](../../apps/server/test/discovery.test.ts) · [Kiểm thử HTTP Discovery](../../scripts/recommendation-contract.mts) · [Kiểm thử HTTP Planner](../../scripts/llm-contract.mts)

## Final Release Sprint 07/12/2026

Live provider BLOCKED do thiếu OPENAI_API_KEY trong môi trường backend. OPENAI_MODEL mặc định gpt-4.1-mini, OPENAI_BASE_URL mặc định OpenAI v1. Thiết lập qua secret environment của server. Bốn planner contract và tám discovery contract trước đó đạt với HTTP double. Chưa nghiệm thu chất lượng model cloud.
