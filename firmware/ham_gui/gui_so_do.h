// =====================================================================
// HÀM GỬI 1 LẦN ĐO LÊN MÁY CHỦ SMARTFLOOD (gói tin 3.0 — IOT_DATA_FORMAT.md)
// Chỉ lo phần ĐÓNG GÓI + GỬI. Phần đo / tính toán do nhóm IoT tự làm.
//
// Cách dùng:
//   1. Chép file này vào cùng thư mục với file .ino (hoặc thư mục include/ nếu dùng PlatformIO),
//      thêm dòng:  #include "gui_so_do.h"
//   2. Trong setup() PHẢI có dòng lấy giờ Việt Nam (để gói tin có ngày giờ đúng UTC+7):
//        configTime(7 * 3600, 0, "pool.ntp.org", "time.google.com");
//   3. Mỗi 5 phút gọi:
//        guiSoDo(mqtt, "A01", doNgapMm, duBao5PhutMm, tocDoDangMmPhut, luongMuaMm, thuyTrieuM, phienBan);
//
// Giá trị nào CHƯA CÓ / KHÔNG ĐO ĐƯỢC → truyền NAN. Hàm tự bỏ trường đó, KHÔNG gửi 0
// (gửi 0 thì máy chủ hiểu là đo được 0 thật, vd mưa = 0 là "trời không mưa").
//
// ĐƠN VỊ VÀ DẤU (sai là máy chủ học sai công thức):
//   doNgapMm         độ ngập HIỆN TẠI, mm   = max(0, (độ cao cảm biến lúc đường khô − khoảng cách đo được) × 10)
//                    → KHÔNG phải khoảng cách cảm biến đo được
//   duBao5PhutMm     độ ngập dự đoán SAU 5 PHÚT, mm
//   tocDoDangMmPhut  V = (độ ngập bây giờ − độ ngập 5 phút trước) ÷ 5, mm/phút, dùng CHÍNH doNgapMm ở trên
//                    → nước DÂNG = số DƯƠNG, nước RÚT (thoát) = số ÂM
//   luongMuaMm       R, lượng mưa, mm
//   thuyTrieuM       S, thủy triều, MÉT
//   phienBan         số phiên bản công thức trạm đang dùng (máy chủ gửi xuống); 0 = chưa có công thức
// =====================================================================
#pragma once
#include <Arduino.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>

bool guiSoDo(PubSubClient& mqtt, const char* maTram,
             float doNgapMm, float duBao5PhutMm, float tocDoDangMmPhut,
             float luongMuaMm, float thuyTrieuM, int phienBan = 0) {
  if (isnan(doNgapMm)) {                                 // độ ngập là bắt buộc
    Serial.println("[GUI] Chua co do ngap -> khong gui");
    return false;
  }
  if (!mqtt.connected()) {
    Serial.println("[GUI] MQTT chua ket noi -> khong gui");
    return false;
  }

  JsonDocument doc;
  doc["id"] = maTram;

  // Ngày giờ đo theo giờ Việt Nam (cần configTime(7 * 3600, ...) trong setup). Chưa có giờ thì bỏ,
  // máy chủ sẽ dùng giờ lúc nhận.
  struct tm t;
  if (getLocalTime(&t, 100) && t.tm_year + 1900 >= 2024) {
    char ngay[11], gio[9];
    strftime(ngay, sizeof ngay, "%Y-%m-%d", &t);
    strftime(gio, sizeof gio, "%H:%M:%S", &t);
    doc["date"] = ngay;
    doc["time"] = gio;
  }

  doc["water_level_mm"] = roundf(doNgapMm);
  if (!isnan(tocDoDangMmPhut)) doc["rise_rate_mm_min"] = roundf(tocDoDangMmPhut * 100) / 100;
  if (!isnan(luongMuaMm))      doc["rain_mm"] = roundf(luongMuaMm * 10) / 10;
  if (!isnan(thuyTrieuM))      doc["tide_m"] = roundf(thuyTrieuM * 100) / 100;
  if (!isnan(duBao5PhutMm))    doc["predicted_water_level_mm"] = roundf(duBao5PhutMm < 0 ? 0 : duBao5PhutMm);
  if (phienBan > 0)            doc["model_version"] = phienBan;

  char topic[96];
  snprintf(topic, sizeof topic, "smartflood/nodes/%s/data", maTram);
  char json[384];
  size_t n = serializeJson(doc, json, sizeof json);
  bool ok = mqtt.publish(topic, (const uint8_t*)json, n, false);

  Serial.printf("[GUI] %s %s: %s\n", ok ? "OK" : "LOI", topic, json);
  if (isnan(luongMuaMm) || isnan(thuyTrieuM)) {
    Serial.println("      ⚠ thieu mua hoac trieu -> may chu se TU CHOI tin nay (2 truong bat buoc)");
  }
  return ok;
}
