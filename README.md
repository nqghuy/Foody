# Hà Nội Vị Ký — demo + backend

Nhánh `integration/demo-backend` tích hợp giao diện và luồng review dạng chữ của `demo` với Express và PostgreSQL trên Supabase.

## Chạy local

1. `npm install` (dùng npm và package-lock.json).
2. Tạo `.env` ở gốc repo từ `env.example`, điền `DATABASE_URL` của Supabase Session pooler. Không commit mật khẩu. Backend đọc `.env` ở gốc repo, không đọc `src/.env`.
3. `npm run db:seed`: tạo/cập nhật schema và nạp catalog của demo cùng review mẫu. Migration cho phép rating cũ nhận NULL và thêm cột ABSA; giữ các review đã có. Seed cập nhật catalog từ source, không ghi đè review người dùng hay lượt hữu ích.
4. `npm run dev`: frontend cổng 3000, Express cổng 3001.
5. `http://localhost:3001/api/health` kiểm tra kết nối DB.

## Dữ liệu và AI

- `restaurants`: lưu trọn dữ liệu catalog của demo trong JSONB. API trả số review thực từ DB; điểm biên tập catalog được giữ nguyên vì review mới không chấm điểm.
- `reviews`: nội dung, ảnh, tác giả, ngày ghé quán; rating và ratings_breakdown tùy chọn để tương thích review cũ. `absa_analysis` lưu kết quả bốn khía cạnh, thời điểm phân tích và lỗi nếu có.
- `bookmarks`: lưu theo visitor ID của từng trình duyệt. Chưa có tài khoản hoặc đồng bộ bookmark giữa thiết bị.
- Express gọi endpoint Gradio/Modal của demo. Worker chạy khi khởi động, khi có review mới và kiểm tra hàng chờ mỗi 15 giây. Kết quả thành công được lưu dùng chung; lỗi được thử lại sau `ABSA_INTERVAL_MINUTES` (mặc định 5 phút). Timeout mỗi khía cạnh là 60 giây.
- Khóa advisory PostgreSQL tránh nhiều server dev cùng gọi AI. Dùng Session pooler (5432); không dùng Transaction pooler cho worker này.
- Frontend tải lại dữ liệu mỗi 15 giây để nhận kết quả AI. Không gọi mô hình trực tiếp và không lưu reviews/ABSA trong localStorage. Dữ liệu localStorage cũ không tự nhập vào DB.
- Đặt `ABSA_ENABLED=false` khi chỉ cần dev giao diện/API mà không gọi mô hình. Endpoint phải hoạt động thì mới có dự đoán thật; lỗi AI không làm mất review đã lưu.

## Lệnh

- `npm run db:migrate`: chỉ cập nhật schema.
- `npm run db:seed`: migrate rồi seed (có thể chạy lại).
- `npm run lint`, `npm run build`: kiểm tra TypeScript và build giao diện.
- `node --import tsx --test server/absa.test.ts`: kiểm tra hợp đồng Gradio bằng phản hồi giả lập, không gọi AI thật.
- `npm run build && npm start`: Express phục vụ API và giao diện đã build.

API hiện phục vụ phát triển/demo: chưa có đăng nhập, kiểm duyệt hoặc giới hạn tần suất ghi. Ảnh base64 tối đa 4 ảnh, khoảng 2 MB/ảnh; nên chuyển sang object storage khi triển khai công khai.

Endpoint Modal test cần được chủ sở hữu bật. Nếu trả 404 `invalid function call`, review vẫn được lưu; worker sẽ thử lại sau khi endpoint hoạt động.
