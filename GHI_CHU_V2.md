# SmartFlood V2 — ghi chú thay đổi

> **Nhánh:** `feature/server-forecast-two-nodes` · **Ngày:** 03/12/2026 (ghi chú viết 05/12/2026)
> **V2 của hệ thống = gói tin bản 4.0.** Gói tin là "ngôn ngữ" giữa ESP32 và máy chủ, đánh số riêng (2.0 → 3.0 → 3.1 → 4.0).
> Đặc tả đầy đủ cho nhóm IoT: [`backend/IOT_DATA_FORMAT.md`](backend/IOT_DATA_FORMAT.md), **mục 0**.

---

## 1. Tóm tắt trong 30 giây

| | V1 (gói tin 3.1) | **V2 (gói tin 4.0)** |
|---|---|---|
| Phần cứng mỗi trạm | 1 ESP32 làm hết | **2 ESP32**: số 1 đo **mực nước**, số 2 đo **lượng mưa** |
| Thủy triều | ESP32 tự gọi API Seamark | **Máy chủ** tự gọi API Seamark |
| V (tốc độ thoát nước) | ESP32 gửi lên | **Cài cho từng trạm** trên trang admin (mặc định 1,365 mm/5 phút) |
| Dự báo độ ngập 5 phút tới | **ESP32** tính bằng hệ số máy chủ gửi xuống | **Máy chủ** tính |
| Học lại công thức | Mỗi ngày, 00:30 | **Mỗi tuần**, Chủ nhật 00:30 (đổi được) |
| Gửi hệ số xuống trạm | Có (topic `.../model`) | Không cần (trạm V2 không dự báo) |

**Vì sao máy chủ dự báo?** Công thức $\hat H(t+5) = a_0 + a_H H + a_V V + a_R R + a_S S$ cần **cả** mực nước, mưa và triều cùng lúc. Tách 2 ESP32 thì không ESP32 nào có đủ, chỉ máy chủ có đủ.

**Trạm V1 vẫn chạy được:** máy chủ vẫn nhận gói tin 3.1 như cũ (vd trạm `TEST-WOKWI`), không phải nạp lại ngay.

---

## 2. Chức năng mới

### 2.1. Máy chủ nhận gói tin của 2 ESP32 và ghép lại

- Cả 2 ESP32 gửi lên **cùng 1 topic của trạm**, `smartflood/nodes/<mã trạm>/data`, gói tin có thêm trường **`sensor`**:
  - ESP32 số 1: `{"id":"Q1","sensor":"water","date":"2026-12-03","time":"17:05:02","water_level_mm":125}`
  - ESP32 số 2: `{"id":"Q1","sensor":"rain","date":"2026-12-03","time":"17:05:04","rain_mm":2.4}`
- Máy chủ chia thời gian thành **ô 5 phút** (17:00, 17:05, …). Trong 1 ô: mực nước lấy **lần đo mới nhất**, mưa **cộng dồn** các gói. ESP32 gửi nhanh hơn 5 phút (vd 5 giây khi demo) vẫn ghép đúng.
- Mỗi gói tin của từng ESP32 được lưu nguyên vào bảng mới `sensor_samples`; mỗi ô 5 phút ghép xong thành **1 dòng** trong bảng `readings` như cũ, nên app, CSV và phần học lại không phải đổi cách đọc.
- Gói tin gửi kèm thứ máy chủ tự lo (`tide_m`, `drain_mm_5min`, `predicted_water_level_mm`, `model_version`…), hoặc ESP32 nước gửi kèm mưa / ESP32 mưa gửi kèm mực nước → **bị từ chối, có ghi lý do** ở tab *Tin nhắn lỗi* của admin.

### 2.2. Máy chủ tự lấy thủy triều

- Tải bảng dự báo triều từ API Seamark (trạm Sài Gòn) lúc khởi động, rồi **15 phút một lần**; lỗi thì 1 phút sau thử lại.
- Lấy mực triều tại đầu mỗi ô 5 phút bằng cách nội suy giữa 2 mốc của bảng.
- Bảng cũ quá 24 giờ mà chưa tải lại được → **không dùng** (không đoán bừa, không lấy 0).
- Tình trạng nguồn triều hiện ở `/api/v1/health` (mục `tide`) và thanh trên cùng của trang admin.

### 2.3. Máy chủ tự dự báo

- Mỗi ô 5 phút có **đủ** mực nước + mưa + triều + trạm đã có công thức → máy chủ tính độ ngập 5 phút tới bằng **công thức mới nhất** của trạm.
- Thiếu thứ gì thì **không dự báo**, và ghi lý do vào `extra.forecast_missing` của lần đo:

  | Lý do | Nghĩa là |
  |---|---|
  | `no_rain` | ESP32 mưa chưa gửi trong ô này |
  | `no_tide` | Máy chủ chưa lấy được thủy triều |
  | `no_model` | Trạm chưa có công thức (chưa đủ dữ liệu lúc ngập để học lần đầu) |

- Ví dụ đã kiểm tra: công thức $1 + 0{,}95H - 0{,}5V + 1\cdot R + 2S$ với H = 120 mm, V = 1,365, R = 2 mm, S = 1,25 m → máy chủ ra **11,9 cm**, khớp khi tính tay ($118{,}8$ mm).

### 2.4. V (tốc độ thoát nước) cài theo trạm

- Trang admin → **Xem / Sửa** trạm → ô **V – thoát nước (mm/5 phút)**.
- Để trống = dùng mặc định của máy chủ `DEFAULT_DRAIN_MM_5MIN` (1,365).

### 2.5. Học lại công thức mỗi tuần

- Mặc định **Chủ nhật 00:30** (giờ VN). Log khi khởi động in rõ lần tới, vd `mỗi tuần, Chủ nhật lúc 00:30 (giờ VN), lần tới sau 2 ngày 14 giờ 4 phút`.
- Đổi trong `.env`: `MODEL_RETRAIN_DAY` (`daily` = mỗi ngày như V1; `0`–`6` = thứ trong tuần, 0 = Chủ nhật) và `MODEL_RETRAIN_TIME`.
- Nút **Học lại ngay** ở admin vẫn dùng được bất cứ lúc nào.

### 2.6. Trang admin

- Cột **Kết nối** hiện riêng **ESP32 nước** và **ESP32 mưa** (con nào mất kết nối thấy ngay).
- Ô **Triều** trên thanh trạng thái: tải lúc nào, có lỗi không.
- Ô nhập **V** khi sửa trạm.
- Bảng **Gói tin gốc của từng ESP32** (thêm 09/12) ở trang chi tiết trạm: 100 gói gần nhất đúng như ESP32 gửi, trước khi ghép 5 phút — con nào gửi, giá trị, ghép vào ô nào, **nhận sau** bao lâu (gói gửi bù khi mất mạng sẽ thấy trễ lớn). Trạm V1 không có bảng này.

### 2.7. App

- Thẻ **Dự đoán ngập**: trạm V2 ghi *"Số do **máy chủ** tính từ mực nước, mưa, thủy triều và tốc độ thoát nước…"*; trạm V1 vẫn ghi *"Số do trạm tự tính…"*.
- Chưa có dự báo thì nói rõ **lý do** (chưa có mưa / chưa lấy được triều / trạm chưa có công thức) thay vì chỉ "Chưa có thông tin".
- Thẻ **Công thức**: ghi máy chủ học lại **mỗi tuần**; trạm V2 thì ghi máy chủ dùng công thức để tự dự báo, không còn "gửi xuống trạm / chờ trạm báo đã dùng".
- App nhận biết trạm V2 qua `extra.packet = "4.0"` trong lần đo (`SensorReading.forecastBy = 'server'`).

### 2.8. Công cụ cho nhóm IoT và để thử

- **`firmware/ham_gui_v4/gui_so_do_v4.h`**: hàm `guiMucNuoc()` (ESP32 số 1), `guiLuongMua()` (ESP32 số 2), `denLucGui5Phut()` để 2 ESP32 gửi cùng mốc 5 phút. Hướng dẫn dùng `configTzTime("ICT-7", …)` để sửa lỗi **giờ lệch 7 tiếng** gặp ngày 30/11.
- **`firmware/v2/`** (thêm 09/12): code đầy đủ cho **2 ESP32**, tách từ `SMARTFLOOD.ino` của nhóm IoT — `tram_nuoc/` (siêu âm) và `tram_mua/` (loadcell + van xả), mỗi cái có sơ đồ Wokwi để chạy giả lập, mật khẩu tách ra `secrets.h`, giữ tối đa 24 lần đo khi mất mạng rồi gửi bù. Hướng dẫn: `firmware/v2/HUONG_DAN.md`.
- **`npm run fake-node -- --v4`**: giả lập trạm V2 (mỗi trạm thử giả làm 2 ESP32), không cần phần cứng.

---

## 3. Thay đổi kỹ thuật

### 3.1. Cơ sở dữ liệu — migration `backend/sql/005_two_sensor_stations.sql`

Chạy **tự động** khi backend khởi động, dữ liệu cũ giữ nguyên.

- Bảng mới **`sensor_samples`**: 1 dòng = 1 gói tin của 1 ESP32 (`sensor` = water/rain, `slot_start`, `water_level_mm` hoặc `rain_mm`). Chống lưu trùng theo `(node_id, sensor, measured_at)`.
- Bảng `nodes` thêm: `drain_mm_5min` (V cài theo trạm), `last_water_at`, `last_rain_at`.
- Bảng `readings`: `tide_cm` và lượng mưa được phép để trống (API triều lỗi / ESP32 mưa chưa gửi), để vẫn lưu được độ ngập.

### 3.2. Biến môi trường mới (`backend/.env.example`, `backend/docker-compose.yml`)

| Biến | Mặc định | Dùng để |
|---|---|---|
| `MODEL_RETRAIN_DAY` | `0` (Chủ nhật) | Ngày tự học lại; `daily` = mỗi ngày |
| `TIDE_API_URL` | API Seamark trạm Sài Gòn | Nguồn thủy triều; để trống = tắt |
| `TIDE_REFRESH_MIN` | `15` | Bao nhiêu phút tải lại bảng triều |
| `TIDE_MAX_AGE_HOURS` | `24` | Bảng triều cũ quá bao lâu thì thôi không dùng |
| `DEFAULT_DRAIN_MM_5MIN` | `1.365` | V mặc định cho trạm chưa cài V |

### 3.3. API

- `GET /api/v1/health` thêm mục `tide`.
- Mỗi trạm trong `/api/v1/stations` thêm `drainMm5min` và `sensors` (trạng thái riêng ESP32 nước / mưa; trạm V1 là `null`). `latest.tideCm` có thể là `null`.
- `PATCH /api/v1/admin/nodes/:nodeId` nhận thêm `drainMm5min`.
- `GET /api/v1/admin/nodes` thêm mục `tide`.
- **Mới (09/12):** `GET /api/v1/admin/nodes/:nodeId/samples?limit=200&sensor=water|rain` — gói tin nguyên gốc trong bảng `sensor_samples` (cần `x-admin-key`). Trước đây chỉ xem được bằng `psql` trên máy chủ.

### 3.4. File code

| Phần | File mới | File sửa |
|---|---|---|
| Nhận gói tin V2 | `src/ingest/parseSensorMessage.ts`, `handleSensorMessage.ts`, `ParsedSensorMessage.ts`, `toSlotStart.ts` | `handleNodeMessage.ts` (gói có `sensor` → nhánh V2), `nodeMessageSchema.ts` |
| Lưu và ghép | `src/repositories/sensors/` (3 file), `repositories/readings/upsertSlotReading.ts` | `NodeSettings.ts`, `types/*` |
| Triều + dự báo | `src/forecast/` (4 file) | `server.ts`, `config/appConfig.ts`, `routes/public/getHealth.ts` |
| Học lại mỗi tuần | `src/training/scheduleRetraining.ts` (thay `scheduleDailyRetraining.ts`) | `msUntilNextVietnamTime.ts`, `toTrainingSamples.ts` (bỏ mẫu thiếu triều thay vì coi triều = 0) |
| Admin | — | `public/admin/admin.js`, `routes/admin/*` |
| App | — | `NodePredictionCard.tsx`, `StationModelCard.tsx`, `toSensorReading.ts`, `SensorReading.ts`, `station/[nodeId].tsx` |
| Firmware | `firmware/ham_gui_v4/gui_so_do_v4.h` | — |
| Tài liệu | file này | `IOT_DATA_FORMAT.md` (bản 4.0, mục 0), README gốc / backend / app / firmware |

Tổng: 45 file, +1212 / −101 dòng (commit `4090af8`).

---

## 4. Đã kiểm tra tới đâu

**Đã chạy:**
- `typecheck` backend và app: không lỗi.
- Chạy backend thật trên DB nhúng (PGlite) + MQTT nhúng + API triều **giả lập**:
  - Gói nước tới trước → lưu độ ngập, chưa dự báo (`no_rain`). Gói mưa tới sau → ghép vào cùng ô; gói trùng bị bỏ qua; 2 gói mưa cộng dồn đúng.
  - Có công thức → máy chủ dự báo đúng số tính tay (11,9 cm). Chưa có công thức → `no_model`.
  - Gói gửi kèm `tide_m`, hoặc `sensor` sai giá trị → bị từ chối kèm lý do.
  - Sửa V trên admin lưu được; admin hiện trạng thái 2 ESP32 và nguồn triều.
  - Lịch học lại hằng tuần tính đúng ngày (từ thứ Năm 10:25 → Chủ nhật 00:30).

**Rà soát lại ngày 09/12/2026 (trước khi merge):**
- **API Seamark thật** (mở bằng trình duyệt): `start` = `"2026-12-09T00:00+07:00"`, `step_min` = 10, 4465 giá trị, không có giá trị trống. Code đọc đúng múi giờ; nội suy lúc 16:32 ra **3,844 m**, khớp số "hiện tại" của chính API (3,84 m).
- **Sửa 1 lỗi tiềm ẩn:** 2 ESP32 gửi cùng lúc thì 2 gói của cùng trạm có thể được xử lý song song, gói tới sau ghi đè dòng `readings` bằng bản gom cũ (thiếu gói kia). Giờ máy chủ xử lý lần lượt từng gói của **cùng 1 trạm** (`handleSensorMessage.ts`). Thử 10 cặp gói gửi dồn dập: đủ cả 10.
- **Nâng cấp DB cũ:** tạo DB bằng migration 001–004 + dữ liệu V1, rồi bật bản V2 → chạy `005` một lần, dữ liệu cũ giữ nguyên, nhận được gói V2.
- **Gói V1 (3.1) vẫn nhận** như cũ, vẫn có dự báo do trạm gửi.
- Gói giống hệt code `firmware/v2/` (có `location`, `rain_incomplete`, gửi bù trễ 3 mốc): lưu đủ, đúng ô 5 phút.
- `TIDE_API_URL` để trống: vẫn lưu độ ngập + mưa, chỉ thiếu triều.
- **Firmware `firmware/v2/`:** kiểm tra cú pháp C++ cả 2 chế độ (Wokwi / mạch thật); chạy thử hàm tính mưa trên máy tính: thêm 100 g nước → **5,813 mm** (đúng $100 / 172{,}03 \times 10$), quá 3 kg thì mở van, cửa sổ đang xả bị bỏ không tính mưa. Thêm `setSocketTimeout(3)` (tránh treo vòng đo khi mạng chập chờn) và báo "CHUA CO GIO NTP" trên Serial.

**Chưa kiểm tra (cần làm trước khi dùng thật):**
1. **Hai ESP32 thật** gửi gói tin V2; **biên dịch firmware bằng Arduino IDE / Wokwi** (mới kiểm tra cú pháp).
2. **Deploy lên máy chủ** (`flood.agentwf.xyz`). Máy chủ phải ra được `tides.seamark.com.vn`; sau deploy mở `/api/v1/health` xem mục `tide` không lỗi.
3. **PostgreSQL thật** (máy chủ): mới chạy trên PGlite (cùng lõi PostgreSQL); lần deploy đầu xem log có dòng `[db] Đã chạy 005_two_sensor_stations.sql`.

---

## 5. Việc tiếp theo

| Ai | Việc |
|---|---|
| Nhóm IoT | Đọc `IOT_DATA_FORMAT.md` **mục 0** và làm theo checklist 0.8: 2 ESP32 cùng mã trạm, **khác client id MQTT**; bỏ gọi API triều, bỏ dự báo, bỏ nghe topic `.../model`; dùng `configTzTime("ICT-7", …)`; mật khẩu Wi-Fi/MQTT để trong `secrets.h`, không commit |
| Phần mềm | Thử `npm run fake-node -- --v4` trên laptop; khi có 2 ESP32 thật thì thử với API Seamark thật; merge nhánh vào `main` sau khi thử xong |
| Anh mentor | Deploy nhánh mới (`docker compose up -d --build`), kiểm tra `/api/v1/health` có `tide` không lỗi; cài V cho từng trạm thật trên admin |
| Báo cáo | Cập nhật mục 5 của báo cáo V2.1 (phần mềm): máy chủ dự báo, 2 ESP32, học lại mỗi tuần |

**Lưu ý chung:**
- Trạm mới cần đủ dữ liệu lúc đường **đang ngập** (mặc định 30 ô 5 phút ≈ 2,5 giờ) thì máy chủ mới học được công thức đầu tiên. Trước đó app hiện độ ngập bình thường nhưng **chưa có dự báo** — đúng thiết kế, không phải lỗi.
- 2 ESP32 lệch giờ thì gói mưa và gói nước rơi vào 2 ô khác nhau → ô đó không có dự báo. Bắt buộc đồng bộ giờ NTP đúng giờ VN.
- Dữ liệu từ `fake-node` là dữ liệu giả (mã `TEST-…`), không đưa vào báo cáo; **không** chạy fake-node vào máy chủ thật.
