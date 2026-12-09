# SmartFlood V2 — code cho 2 ESP32 (gói tin 4.0)

Tách từ `SMARTFLOOD.ino` của nhóm IoT (bản 30/11/2026). Mỗi trạm có **2 ESP32 độc lập**, cùng **mã trạm**:

| Thư mục | ESP32 | Đo gì | Gửi gì |
|---|---|---|---|
| `tram_nuoc/` | Số 1 | Siêu âm A02YYUW (UART, chân 32/33) | `{"id":"A01","sensor":"water","date":…,"time":…,"water_level_mm":125.0,"location":{…}}` |
| `tram_mua/` | Số 2 | Loadcell HX711 (DT 13, SCK 12) + van xả MOSFET (chân 5) | `{"id":"A01","sensor":"rain","date":…,"time":…,"rain_mm":2.413}` |

Cả 2 gửi lên `smartflood/nodes/<mã trạm>/data` trên `flood.agentwf.xyz:1883`, tài khoản `smartflood-gateway`. Máy chủ tự ghép 2 con theo từng mốc 5 phút, tự lấy thủy triều, tự lưu.

**Đã bỏ so với `SMARTFLOOD.ino`:** gọi API thủy triều Seamark, tính dự báo, nhận hệ số qua topic `.../model`, gửi `drain_mm_5min`. Máy chủ lo hết. **Giữ nguyên:** cách đọc siêu âm (lọc trung vị 5 khung, L = 80 cm), loadcell (EMA, van xả 3 kg / 0,1 kg, bỏ cửa sổ đang xả, không lấy hiệu âm), số hiệu chuẩn `ZERO_OFFSET`, `CALIBRATION_FACTOR`, vị trí trạm.

## Chạy giả lập trên Wokwi (máy tính, không cần mạch)

Làm **2 project Wokwi riêng** (mỗi ESP32 một project), chạy cùng lúc ở 2 tab:

1. Vào <https://wokwi.com> → **New Project → ESP32**.
2. Dán nội dung `tram_nuoc.ino` vào tab `sketch.ino`, `diagram.json` vào tab `diagram.json`.
3. Tab **Library Manager** → thêm các thư viện trong `libraries.txt`.
4. Điền mật khẩu MQTT ở dòng `#define MQTT_PASS "DIEN_MAT_KHAU_MQTT"` (chỉ khi chạy thử, **đừng bấm Save/Share** project có mật khẩu).
5. Bấm ▶. Serial Monitor phải thấy `[MQTT] Da ket noi` rồi cứ **30 giây** `[GUI] OK {...}`.
6. Kéo thanh khoảng cách của HC-SR04 xuống dưới 80 cm → độ ngập tăng.
7. Làm lại 1–6 với `tram_mua/` ở tab thứ 2. Kéo thanh khối lượng của HX711 lên dần → có mưa; quá 3 kg → đèn "Van xa" sáng (đang xả).

Chế độ giả lập dùng mã trạm **`TEST-V2`** (không lẫn với trạm thật), Wi-Fi `Wokwi-GUEST`, gửi 30 giây/lần.

## Nạp vào mạch thật

1. Ở **cả 2 file**: đổi `#define GIA_LAP 1` thành `0`.
2. Kiểm tra `MA_TRAM` (mặc định `"A01"`) **giống nhau ở 2 file**.
3. Chép `secrets.example.h` thành `secrets.h` cạnh file `.ino`, điền Wi-Fi và mật khẩu MQTT (`MQTT_GATEWAY_PASSWORD`, anh mentor gửi riêng). **Không** gửi `secrets.h` qua chat, không commit.
4. Kiểm tra lại thông số đo thực tế: `CAO_CAM_BIEN_CM` (khoảng cách cảm biến → mặt đường khô), `ZERO_OFFSET`, `CALIBRATION_FACTOR`.
5. Nạp, mở Serial Monitor 115200.

| Serial Monitor in | Nghĩa là |
|---|---|
| `[WIFI] Dang ket noi...` lặp mãi | Sai tên/mật khẩu Wi-Fi, hoặc Wi-Fi 5 GHz |
| `[MQTT] Ket noi loi: 5` | Sai mật khẩu MQTT (phải là mật khẩu **gateway**, không phải backend) |
| `[MQTT] Ket noi loi: -2` | Không tới được máy chủ: mạng chặn cổng 1883, hoặc máy chủ tắt |
| `[GUI] OK {...}` | Đã gửi. Xem trên trang admin / app |
| `[DO] Sieu am loi` / `Ca chu ky khong do duoc mua` | Cảm biến lỗi → **không gửi** lần đó (không gửi 0 thay) |

Mất Wi-Fi / MQTT: mỗi ESP32 giữ tối đa **24 lần đo** chưa gửi (2 giờ nếu 5 phút/lần), có mạng lại thì gửi bù kèm **giờ đo gốc**.

## Kiểm tra dữ liệu đã lên máy chủ

- **Trang admin** `https://flood.agentwf.xyz/admin` → trạm `A01` (hoặc `TEST-V2`): cột **Kết nối** hiện riêng **ESP32 nước** / **ESP32 mưa**.
- **App** → tab Trạm → chi tiết trạm → **Xuất CSV**: mỗi dòng là 1 mốc 5 phút (độ ngập, mưa trong 5 phút, thủy triều do máy chủ lấy).
- ⚠ **Máy chủ phải đang chạy bản V2** (nhánh `feature/server-forecast-two-nodes`). Máy chủ bản cũ **từ chối** gói tin có `sensor` (báo thiếu thủy triều ở tab *Tin nhắn lỗi*), dữ liệu **không được lưu**.

## Ghi chú

- 2 ESP32 **phải khác client id MQTT** (code tự đặt `station-<mã trạm>-water` / `-rain`), nếu trùng broker sẽ ngắt 1 con.
- Giờ lấy bằng `configTzTime("ICT-7", …)` (giờ VN). Đừng đổi thành `configTime(0, 0, …)`: giờ gửi lên sẽ lệch 7 tiếng.
- `rain_incomplete: true` trong gói mưa = có cửa sổ 5 giây bị bỏ (đang xả bình / loadcell lỗi) nên số mưa lần đó có thể thiếu. Máy chủ lưu kèm để kiểm tra.
- Code đã kiểm tra cú pháp C++ (cả 2 chế độ GIA_LAP) nhưng **chưa biên dịch bằng Arduino IDE / chưa chạy trên Wokwi hay mạch thật**. Lần đầu nạp nhớ xem Serial Monitor.
