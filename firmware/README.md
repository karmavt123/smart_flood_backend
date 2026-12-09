# Firmware và mẫu gửi dữ liệu SmartFlood

Các thư mục ở đây là **những chương trình hoặc phần tích hợp độc lập**, không phải các file cần ghép chung rồi nạp một lần. Đối chiếu ngày 30/10/2026: backend mới dùng V là **tốc độ thoát nước**, trong khi hai mẫu Wokwi/trạm cũ vẫn dùng V là tốc độ dâng.

## Cây thư mục

```text
firmware/
├── v2/                               # V2 (gói tin 4.0): code 2 ESP32 tách từ SMARTFLOOD.ino của nhóm IoT
│   ├── tram_nuoc/                    # ESP32 số 1: siêu âm → water_level_mm (+ diagram.json Wokwi)
│   ├── tram_mua/                     # ESP32 số 2: loadcell + van xả → rain_mm (+ diagram.json Wokwi)
│   └── HUONG_DAN.md                  # Chạy Wokwi, nạp mạch thật, kiểm tra dữ liệu lên máy chủ
├── ham_gui_v4/
│   └── gui_so_do_v4.h                 # Bản 4.0: guiMucNuoc() / guiLuongMua() cho trạm 2 ESP32, denLucGui5Phut()
├── ham_gui/
│   └── gui_so_do.h                    # Hàm gửi số đo 3.1 để ghép vào chương trình IoT đang có
├── smartflood_gui/
│   └── smartflood_gui.ino             # Khung Wi-Fi/MQTT gửi H, H5, V, R, S; chỗ đọc số đo còn TODO
├── esp32_mqtt_test/
│   ├── esp32_mqtt_test.ino            # Chương trình thử đường truyền MQTT bằng số đo thử
│   └── secrets.example.h             # Mẫu Wi-Fi/tài khoản kết nối; không phải cấu hình dùng thật
├── tram_smartflood/
│   ├── tram_smartflood.ino            # Bản 3.0: siêu âm, loadcell, triều, tính tốc độ dâng và gửi MQTT
│   ├── diagram.json                  # Sơ đồ phần cứng mô phỏng Wokwi
│   ├── libraries.txt                 # Các thư viện cần cho mô phỏng
│   ├── secrets.example.h             # Mẫu cấu hình kết nối cho trạm thật
│   └── HUONG_DAN.md                   # Hướng dẫn của bản 3.0; xem giới hạn tương thích bên dưới
├── wokwi_smartflood/
│   ├── sketch.ino                    # ESP32 giả lập với ba núm vặn, gói tin 3.0
│   ├── diagram.json                  # ESP32 và các núm giả lập ngập, mưa, triều
│   ├── libraries.txt                 # Thư viện mô phỏng cần cài
│   └── HUONG_DAN.md                   # Hướng dẫn mô phỏng cũ, không bảo đảm học được với backend 3.1
└── README.md                         # Chọn mẫu và phân biệt chuẩn dữ liệu
```

## Bản 4.0 (03/12/2026): trạm 2 ESP32

Từ bản 4.0 mỗi trạm có **2 ESP32 độc lập**, cùng mã trạm: ESP32 số 1 chỉ gửi **mực nước**, ESP32 số 2 chỉ gửi **lượng mưa**. **Không** gọi API thủy triều, **không** tính V, **không** dự báo, **không** nghe topic `.../model` nữa: máy chủ tự lo. Đặc tả: [IOT_DATA_FORMAT.md mục 0](../backend/IOT_DATA_FORMAT.md).

**Code đầy đủ cho 2 ESP32 (tách từ `SMARTFLOOD.ino` của nhóm IoT, có sơ đồ Wokwi):** [`v2/`](v2/HUONG_DAN.md) — `v2/tram_nuoc/` (ESP32 số 1) và `v2/tram_mua/` (ESP32 số 2). Đọc [`v2/HUONG_DAN.md`](v2/HUONG_DAN.md).

Hoặc tự ghép vào code sẵn có bằng hàm gửi trong [`ham_gui_v4/gui_so_do_v4.h`](ham_gui_v4/gui_so_do_v4.h):

```cpp
#include "gui_so_do_v4.h"
// setup(): configTzTime("ICT-7", "pool.ntp.org", "time.google.com");   // KHÔNG dùng configTime(0, 0, ...)
// loop() của ESP32 số 1:
if (denLucGui5Phut()) guiMucNuoc(mqtt, "Q1", doNgapMm);
// loop() của ESP32 số 2:
if (denLucGui5Phut()) guiLuongMua(mqtt, "Q1", muaTuLanGuiTruocMm);
```

Hai ESP32 phải dùng **client id MQTT khác nhau** (vd `station-Q1-water`, `station-Q1-rain`). Các mẫu bên dưới là bản 3.1 trở về trước, chỉ dùng để tham khảo phần đọc cảm biến (siêu âm, loadcell).

## Chọn đúng mẫu

| Mục đích | Bắt đầu ở đâu | Điều cần biết |
|---|---|---|
| **Bản 4.0:** hàm gửi mực nước / lượng mưa cho trạm 2 ESP32 | `ham_gui_v4/gui_so_do_v4.h` | Mỗi ESP32 gọi đúng 1 hàm; không gửi triều, V, dự báo |
| IoT đã tính đủ số đo, chỉ cần hàm gửi (bản 3.0) | `ham_gui/gui_so_do.h` | Đọc chữ ký hàm và truyền đúng đơn vị H/H5/V/R/S; không tự đo cảm biến |
| Cần khung kết nối và gửi gói tin mới | `smartflood_gui/smartflood_gui.ino` | `docSoLieu()` hiện gán NAN; phải tích hợp phần đo/tính của IoT trước khi dùng |
| Thử ESP32 kết nối broker | `esp32_mqtt_test/esp32_mqtt_test.ino` | Dữ liệu thử không dùng làm bằng chứng đo thực tế |
| Tham khảo siêu âm/loadcell/triều | `tram_smartflood/tram_smartflood.ino` | Có mã cảm biến nhưng công thức V còn là tốc độ dâng của bản 3.0 |
| Thử giao tiếp bằng ESP32 ảo | `wokwi_smartflood/sketch.ino` | Ba núm vặn là dữ liệu mô phỏng; V trong dự báo là biến cũ |

## Khác biệt gói tin cần xử lý trước khi thử học

Đặc tả hiện tại: [IOT_DATA_FORMAT.md](../backend/IOT_DATA_FORMAT.md). Backend học từ H (`water_level_mm`), V (`drain_mm_5min`), R (`rain_mm`, lượng mưa trong 5 phút) và S (`tide_m`). H5 là `predicted_water_level_mm`, do phía trạm tính rồi gửi.

`tram_smartflood.ino` và `wokwi_smartflood/sketch.ino` còn tính `rise_rate_mm_min` từ biến thiên độ ngập. Đây **không phải** `drain_mm_5min`. Backend có thể nhận gói cũ để hiển thị, nhưng `toTrainingSamples.ts` bỏ các cặp thiếu V thoát nước. Vì vậy chỉ làm theo bước “chạy khoảng 20 phút rồi Học lại ngay” trong hướng dẫn cũ chưa bảo đảm tạo được mô hình mới. Không thay tên trường tốc độ dâng thành tốc độ thoát nước mà giữ nguyên cách tính.

Hai mẫu cũ còn dùng biến tốc độ dâng trong phép tính dự báo với hệ số nhận về. Không áp dụng bộ hệ số 3.1 có V thoát nước cho phép tính đó khi chưa chỉnh đúng đại lượng và đơn vị.

## Kiểm tra khi tích hợp

1. Chọn đúng một sketch/chương trình; tránh trùng `setup()` và `loop()`.
2. Tích hợp phép đo thật vào điểm còn TODO; xác nhận mốc khô, đơn vị, chu kỳ gửi và mã trạm.
3. Đối chiếu JSON với đặc tả backend, kiểm tra `/api/v1/health`, trang admin và tin bị từ chối.
4. Phân biệt số liệu mô phỏng với số liệu thật; kiểm tra có V trước khi yêu cầu học lại.
5. Giữ thông tin kết nối thật trong cấu hình riêng; không đưa mật khẩu vào tài liệu hoặc project mô phỏng chia sẻ công khai.

README này giải thích mã nguồn, không xác nhận các mẫu đã được nạp và chạy trên phần cứng thật trong lần cập nhật tài liệu.
