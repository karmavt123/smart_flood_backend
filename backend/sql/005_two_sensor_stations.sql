-- =====================================================================
-- 005 — PACKET 4.0: TWO ESP32 PER STATION + SERVER-SIDE FORECAST (03/12/2026)
--
-- Thay đổi:
--   - Mỗi trạm có 2 ESP32 độc lập, cùng gửi lên topic của trạm (smartflood/nodes/<mã trạm>/data):
--       ESP32 số 1 (sensor = "water") chỉ gửi mực nước water_level_mm
--       ESP32 số 2 (sensor = "rain")  chỉ gửi lượng mưa rain_mm
--   - Máy chủ tự lấy thủy triều qua API (Seamark), tự lấy V theo cài đặt của trạm,
--     ghép 3 thứ theo từng ô 5 phút rồi TỰ DỰ BÁO bằng công thức mới nhất.
--
-- Bảng sensor_samples giữ nguyên từng gói tin của từng ESP32 (để ghép lại / kiểm tra).
-- Bảng readings vẫn là "1 dòng = 1 mốc 5 phút của trạm" như cũ, nên app, CSV, học lại không phải đổi.
-- =====================================================================

-- Mốc 5 phút có mực nước nhưng ESP32 mưa chưa gửi / API triều lỗi → vẫn lưu độ ngập, chỉ không dự báo.
ALTER TABLE readings ALTER COLUMN tide_cm DROP NOT NULL;
ALTER TABLE readings DROP CONSTRAINT readings_has_rain;

-- V (tốc độ thoát nước, mm/5 phút) cài cho từng trạm ở trang admin. NULL = dùng DEFAULT_DRAIN_MM_5MIN trong .env.
ALTER TABLE nodes ADD COLUMN drain_mm_5min DOUBLE PRECISION;
ALTER TABLE nodes ADD CONSTRAINT nodes_drain_non_negative CHECK (drain_mm_5min IS NULL OR drain_mm_5min >= 0);

-- Lần cuối nhận gói tin của từng ESP32 → biết thiết bị nào của trạm đang mất kết nối.
ALTER TABLE nodes ADD COLUMN last_water_at TIMESTAMPTZ;
ALTER TABLE nodes ADD COLUMN last_rain_at TIMESTAMPTZ;

CREATE TABLE sensor_samples (
  id              BIGSERIAL PRIMARY KEY,
  node_id         TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  sensor          TEXT NOT NULL CHECK (sensor IN ('water', 'rain')),
  measured_at     TIMESTAMPTZ NOT NULL,                 -- thời điểm ESP32 đo
  slot_start      TIMESTAMPTZ NOT NULL,                 -- đầu ô 5 phút chứa lần đo này (= readings.measured_at)
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  time_source     TEXT NOT NULL CHECK (time_source IN ('device', 'server')),
  water_level_mm  DOUBLE PRECISION,                     -- chỉ có với sensor = 'water'
  rain_mm         DOUBLE PRECISION,                     -- chỉ có với sensor = 'rain' (mưa từ lần gửi trước tới giờ)
  source          TEXT NOT NULL CHECK (source IN ('mqtt', 'import', 'admin-test')),
  extra           JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT sensor_samples_value CHECK (
    (sensor = 'water' AND water_level_mm IS NOT NULL AND rain_mm IS NULL) OR
    (sensor = 'rain' AND rain_mm IS NOT NULL AND water_level_mm IS NULL)
  ),
  CONSTRAINT sensor_samples_unique_time UNIQUE (node_id, sensor, measured_at) -- MQTT gửi lại cùng tin → không lưu trùng
);

CREATE INDEX sensor_samples_slot_idx ON sensor_samples (node_id, slot_start);
