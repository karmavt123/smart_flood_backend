# SmartFlood

Repo ứng dụng Expo, backend và các mẫu firmware ESP32. README này đối chiếu cấu trúc mã nguồn ngày 30/10/2026; trạng thái code trên máy không xác nhận phiên bản đang chạy trên server hoặc điện thoại.

## Bắt đầu từ đâu

| Việc cần làm | Tài liệu |
|---|---|
| Chạy app, build APK, sửa giao diện | [app/README.md](app/README.md) |
| Chạy máy chủ, xem API, DB và trang admin | [backend/README.md](backend/README.md) |
| Xem gói tin IoT và hệ số gửi về trạm | [backend/IOT_DATA_FORMAT.md](backend/IOT_DATA_FORMAT.md) |
| Chọn đúng mẫu ESP32 hoặc hàm gửi dữ liệu | [firmware/README.md](firmware/README.md) |

## Cây thư mục

```text
SmartFlood/
├── app/                         # Expo/React Native; bản ổ D có cấu hình APK và bản đồ Android WebView
│   ├── src/app/                 # Màn hình và điều hướng Expo Router
│   ├── src/components/          # Thẻ thông tin, biểu đồ, bản đồ theo từng nền tảng
│   ├── src/api/                 # Gọi API /api/v1 và đọc JSON trả về
│   ├── src/state/               # Trạm, realtime, theo dõi và cài đặt dùng chung
│   ├── src/demo/                # Số đo mẫu, không phải dữ liệu trạm thật
│   ├── scripts/                 # Công cụ đóng gói Leaflet cho Android
│   ├── app.json                 # Tên app, quyền, package Android và cấu hình native
│   ├── eas.json                 # Profile APK thật và APK demo
│   └── README.md                # Cây chi tiết từng file và hướng dẫn app
├── backend/                     # Express, PostgreSQL/PGlite, MQTT, Socket.IO và học hệ số
│   ├── src/server.ts            # Điểm khởi động máy chủ
│   ├── src/ingest/              # Kiểm tra và chuẩn hóa gói tin IoT
│   ├── src/training/            # Chọn mẫu, học và đánh giá hệ số
│   ├── public/admin/            # Trang quản trị HTML/CSS/JavaScript
│   ├── sql/                     # Các migration tạo và nâng cấp DB
│   ├── IOT_DATA_FORMAT.md       # Hợp đồng dữ liệu với phía IoT
│   └── README.md                # Cây chi tiết từng file và hướng dẫn máy chủ
├── firmware/                    # Nhiều mẫu độc lập; không nạp tất cả cùng lúc
│   └── README.md                # Giải thích từng mẫu và khác biệt gói tin 3.0/3.1
├── LICH_SU_PROMPT.md             # Lịch sử trao đổi gốc với AI
├── LICH_SU_PROMPT_VIET_LAI.md    # Lịch sử đã biên tập, không phải nguyên văn
├── .gitignore                   # Các file không đưa lên Git
└── README.md                    # Hướng dẫn tổng quan này
```

## Chọn cách chạy

- **APK đã cài, dùng server thật:** không cần bật laptop. Cần mạng để nhận dữ liệu và tải nền bản đồ.
- **Phát triển với server thật:** chạy app, đặt API của server; không cần chạy backend local.
- **Thử cả hệ thống trên laptop:** mở backend trước (`cd backend`, `npm install`, `npm run dev`), rồi mở terminal thứ hai chạy app (`cd app`, `npm install`, `npm run web`). Tạo cấu hình theo README từng phần. Backend không đặt DATABASE_URL/MQTT_URL sẽ dùng PGlite và MQTT nhúng.
- **Demo số đo trong app:** bật DEMO_MODE theo README app; dữ liệu mẫu không gọi backend, nhưng nền bản đồ vẫn cần mạng.

Trình duyệt trên laptop dùng `http://localhost:3000` khi backend chạy cùng máy. Điện thoại phải dùng địa chỉ LAN của laptop hoặc HTTPS của server; `localhost` trên điện thoại là chính điện thoại.

## Luồng dữ liệu

```text
ESP32 → Wi-Fi/MQTT → backend kiểm tra JSON → DB → API/Socket.IO → app
                         ↓
                   học lại hệ số → MQTT topic model → ESP32
E-Ra → cầu nối tùy chọn ─┘
```

Backend 3.1 dùng H độ ngập, V thoát nước mm/5 phút, R mưa trong 5 phút và S thủy triều. App hiển thị dự báo trạm gửi; không tự thay số đo thiếu bằng dự báo. Một số firmware mẫu vẫn dùng V tốc độ dâng cũ: đọc README firmware trước khi thử.

## Quan hệ với OneDrive

Thư mục `C:\Users\ASUS\OneDrive\SmartFlood` còn có báo cáo, web cũ, app native riêng và các bản lưu. Ngày đối chiếu 30/10, backend ở hai nơi có cùng nội dung; app OneDrive cũ hơn app trong repo này. Việc sửa README không đồng bộ source. Khi sửa hoặc build, kiểm tra đường dẫn terminal để tránh chạy nhầm bản.
