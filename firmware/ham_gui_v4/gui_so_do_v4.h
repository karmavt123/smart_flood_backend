// =====================================================================
// HÀM GỬI SỐ ĐO LÊN MÁY CHỦ SMARTFLOOD — GÓI TIN BẢN 4.0 (backend/IOT_DATA_FORMAT.md)
//
// Bản 4.0: mỗi trạm có 2 ESP32 độc lập, cùng 1 mã trạm (vd "Q1"):
//   ESP32 số 1 (siêu âm)  → gọi guiMucNuoc()   mỗi 5 phút
//   ESP32 số 2 (loadcell) → gọi guiLuongMua()  mỗi 5 phút
// Thủy triều, V (thoát nước), dự báo: MÁY CHỦ tự lo. ESP32 KHÔNG gửi tide_m, drain_mm_5min,
// predicted_water_level_mm, model_version (gửi kèm sẽ bị máy chủ từ chối).
//
// Cách dùng:
//   1. Chép file này cạnh file .ino, thêm:  #include "gui_so_do_v4.h"
//   2. Trong setup() lấy giờ Việt Nam bằng ĐÚNG lệnh này (configTime(0, 0, ...) sẽ xóa múi giờ VN → giờ lệch 7 tiếng):
//        configTzTime("ICT-7", "pool.ntp.org", "time.google.com");
//   3. Trong loop():
//        if (denLucGui5Phut()) guiMucNuoc(mqtt, "Q1", doNgapMm);        // ESP32 số 1
//        if (denLucGui5Phut()) guiLuongMua(mqtt, "Q1", muaTu5PhutTruocMm); // ESP32 số 2
//      denLucGui5Phut() trả true đúng 1 lần sau mỗi mốc 5 phút của đồng hồ (17:00, 17:05, …),
//      nên 2 ESP32 tự gửi cùng mốc và máy chủ ghép được vào cùng 1 ô 5 phút.
//
// ĐƠN VỊ (sai là máy chủ học sai công thức):
//   doNgapMm   độ ngập HIỆN TẠI, mm = max(0, (độ cao cảm biến lúc đường khô − khoảng cách đo được) × 10)
//              → KHÔNG phải khoảng cách cảm biến đo được
//   muaMm      lượng mưa TỪ LẦN GỬI TRƯỚC TỚI GIỜ, mm (gửi 5 phút/lần thì = mưa trong 5 phút), ≥ 0
// Chưa đo được (cảm biến lỗi, bình đang xả) → KHÔNG gọi hàm, đừng gửi 0 thay (0 = đo được 0 thật).
// =====================================================================
#pragma once
#include <Arduino.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>

// true đúng 1 lần cho mỗi mốc 5 phút đồng hồ. Chưa có giờ NTP thì luôn false (chưa gửi).
inline bool denLucGui5Phut() {
  static long mocDaGui = -1;
  time_t now = time(nullptr);
  if (now < 1704067200) return false;  // trước 01/01/2024 = chưa lấy được giờ
  long moc = (long)(now / 300);
  if (moc == mocDaGui) return false;
  mocDaGui = moc;
  return true;
}

// Ghi "id", "sensor", "date", "time" (giờ Việt Nam) vào gói tin. false = chưa có giờ.
inline bool _ghiPhanChung(JsonDocument& doc, const char* maTram, const char* sensor) {
  struct tm t;
  if (!getLocalTime(&t, 100) || t.tm_year + 1900 < 2024) return false;
  char ngay[11], gio[9];
  strftime(ngay, sizeof ngay, "%Y-%m-%d", &t);
  strftime(gio, sizeof gio, "%H:%M:%S", &t);
  doc["id"] = maTram;
  doc["sensor"] = sensor;
  doc["date"] = ngay;
  doc["time"] = gio;
  return true;
}

inline bool _gui(PubSubClient& mqtt, const char* maTram, JsonDocument& doc) {
  char topic[96];
  snprintf(topic, sizeof topic, "smartflood/nodes/%s/data", maTram);
  char json[256];
  size_t n = serializeJson(doc, json, sizeof json);
  if (n == 0 || n >= sizeof json) return false;
  bool ok = mqtt.publish(topic, (const uint8_t*)json, n, false);
  Serial.printf("[GUI 4.0] %s %s: %s\n", ok ? "OK" : "LOI", topic, json);
  return ok;
}

// ESP32 số 1: gửi mực nước (mm).
inline bool guiMucNuoc(PubSubClient& mqtt, const char* maTram, float doNgapMm) {
  if (isnan(doNgapMm) || !mqtt.connected()) return false;
  JsonDocument doc;
  if (!_ghiPhanChung(doc, maTram, "water")) return false;
  doc["water_level_mm"] = roundf((doNgapMm < 0 ? 0 : doNgapMm) * 10) / 10;
  return _gui(mqtt, maTram, doc);
}

// ESP32 số 2: gửi lượng mưa từ lần gửi trước (mm).
inline bool guiLuongMua(PubSubClient& mqtt, const char* maTram, float muaMm) {
  if (isnan(muaMm) || muaMm < 0 || !mqtt.connected()) return false;
  JsonDocument doc;
  if (!_ghiPhanChung(doc, maTram, "rain")) return false;
  doc["rain_mm"] = roundf(muaMm * 1000) / 1000;
  return _gui(mqtt, maTram, doc);
}
