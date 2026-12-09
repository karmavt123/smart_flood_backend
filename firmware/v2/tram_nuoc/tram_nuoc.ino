// =====================================================================
// SMARTFLOOD V2 — ESP32 SỐ 1: ĐO MỰC NƯỚC (gói tin 4.0, xem backend/IOT_DATA_FORMAT.md mục 0)
//
// Tách từ SMARTFLOOD.ino của nhóm IoT (bản 30/11/2026). GIỮ NGUYÊN phần đọc cảm biến siêu âm A02YYUW
// (UART, lọc trung vị 5 khung, L cố định 80 cm). BỎ: thủy triều, loadcell, dự báo, nhận hệ số công thức.
// ESP32 này chỉ đo mực nước rồi gửi lên máy chủ; mưa do ESP32 số 2 (tram_mua.ino) gửi, máy chủ tự ghép.
//
// Gói tin gửi lên topic smartflood/nodes/<MA_TRAM>/data:
//   {"id":"A01","sensor":"water","date":"2026-12-09","time":"17:05:01","water_level_mm":125.0,
//    "location":{"lat":10.772671,"lng":106.695864}}
//
// CHẠY GIẢ LẬP TRÊN WOKWI: để GIA_LAP 1 (HC-SR04 có thanh kéo thay cho A02YYUW, Wi-Fi Wokwi-GUEST).
// NẠP VÀO TRẠM THẬT:       đổi GIA_LAP thành 0, tạo secrets.h từ secrets.example.h.
// Mất Wi-Fi / MQTT: giữ tối đa 24 lần đo (2 giờ nếu 5 phút/lần), có mạng lại thì gửi bù (kèm giờ đo gốc).
// =====================================================================
#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include <math.h>

// ---------------- CHẾ ĐỘ ----------------
#define GIA_LAP 1   // 1 = Wokwi, 0 = trạm thật

// ---------------- BÍ MẬT (không đưa lên GitHub) ----------------
#if __has_include("secrets.h")
#include "secrets.h"
#else
#define WIFI_TEN     "TEN_WIFI"
#define WIFI_MATKHAU "MAT_KHAU_WIFI"
#define MQTT_PASS    "DIEN_MAT_KHAU_MQTT"   // ⚠ Wokwi: điền ở đây khi chạy thử, ĐỪNG bấm Save/Share
#endif

// ---------------- MÁY CHỦ ----------------
const char* MQTT_HOST = "flood.agentwf.xyz";
const uint16_t MQTT_PORT = 1883;
const char* MQTT_USER = "smartflood-gateway";

// ---------------- TRẠM ----------------
#if GIA_LAP
const char* MA_TRAM = "TEST-V2";            // mã thử, không lẫn với trạm thật
const uint32_t CHU_KY_GUI_GIAY = 30;        // giả lập: 30 giây/lần cho nhanh thấy dữ liệu
#else
const char* MA_TRAM = "A01";                // PHẢI GIỐNG mã trạm trong tram_mua.ino
const uint32_t CHU_KY_GUI_GIAY = 300;       // trạm thật: 5 phút/lần
#endif
const double VI_DO = 10.772671;             // vị trí trạm (chỉ dùng khi trạm chưa có vị trí trên máy chủ)
const double KINH_DO = 106.695864;
const float CAO_CAM_BIEN_CM = 80.0f;        // L: khoảng cách cảm biến → mặt đường KHÔ (đo thực tế rồi sửa)

// ---------------- CẢM BIẾN SIÊU ÂM ----------------
#if GIA_LAP
const int SR04_TRIG = 5, SR04_ECHO = 18;    // HC-SR04 trong Wokwi
#else
#define ULTRASONIC_RX 32                    // A02YYUW (UART) — giữ chân cắm của code nhóm IoT
#define ULTRASONIC_TX 33
HardwareSerial sensorSerial(2);
uint8_t uartFrame[4] = {};
uint8_t frameIndex = 0;
#endif
const uint32_t SENSOR_TIMEOUT_MS = 3000;
float recentDistance[5] = {};
int distanceCount = 0, distanceWriteIndex = 0;
float distanceCm = NAN;                     // đã lọc trung vị 5 lần đo
bool distanceValid = false;
uint32_t lastDistanceMs = 0;

// ---------------- HÀNG ĐỢI GỬI ----------------
struct MauDo { time_t t; float waterMm; };
const int HANG_DOI_TOI_DA = 24;
MauDo hangDoi[HANG_DOI_TOI_DA];
int dauHang = 0, soMau = 0;

WiFiClient mqttNet;
PubSubClient mqtt(mqttNet);
String clientId;
uint32_t lastPrintMs = 0, lastWifiTryMs = 0, lastMqttTryMs = 0;
long mocDaDo = -1;

// ================ SIÊU ÂM (lọc trung vị như code nhóm IoT) ================
float medianDistance() {
  if (!distanceCount) return NAN;
  float tmp[5];
  for (int i = 0; i < distanceCount; ++i) tmp[i] = recentDistance[i];
  for (int i = 1; i < distanceCount; ++i) {
    float v = tmp[i];
    int j = i - 1;
    while (j >= 0 && tmp[j] > v) { tmp[j + 1] = tmp[j]; --j; }
    tmp[j + 1] = v;
  }
  return tmp[distanceCount / 2];
}

void themKhoangCach(float cm) {
  recentDistance[distanceWriteIndex] = cm;
  distanceWriteIndex = (distanceWriteIndex + 1) % 5;
  if (distanceCount < 5) ++distanceCount;
  distanceCm = medianDistance();
  distanceValid = true;
  lastDistanceMs = millis();
}

#if GIA_LAP
void readUltrasonic() {                     // HC-SR04: đo độ dài xung ECHO, 5 lần/giây
  static uint32_t lastPingMs = 0;
  if (millis() - lastPingMs >= 200) {
    lastPingMs = millis();
    digitalWrite(SR04_TRIG, LOW);  delayMicroseconds(2);
    digitalWrite(SR04_TRIG, HIGH); delayMicroseconds(10);
    digitalWrite(SR04_TRIG, LOW);
    unsigned long us = pulseIn(SR04_ECHO, HIGH, 30000);
    if (us > 0) {
      float cm = us / 58.0f;
      if (cm >= 3 && cm <= 450) themKhoangCach(cm);
    }
  }
  if (millis() - lastDistanceMs > SENSOR_TIMEOUT_MS) distanceValid = false;
}
#else
void readUltrasonic() {                     // A02YYUW: khung 4 byte 0xFF, H, L, checksum
  while (sensorSerial.available() > 0) {
    const uint8_t b = (uint8_t)sensorSerial.read();
    if (frameIndex == 0 && b != 0xFF) continue;
    uartFrame[frameIndex++] = b;
    if (frameIndex != 4) continue;
    frameIndex = 0;
    const uint8_t checksum = (uint8_t)(uartFrame[0] + uartFrame[1] + uartFrame[2]);
    if (checksum != uartFrame[3]) continue;
    const uint16_t mm = ((uint16_t)uartFrame[1] << 8) | uartFrame[2];
    if (mm < 30 || mm > 4500) continue;
    themKhoangCach(mm / 10.0f);
  }
  if (millis() - lastDistanceMs > SENSOR_TIMEOUT_MS) distanceValid = false;
}
#endif

// Độ ngập (mm) = max(0, (L − khoảng cách đo được) × 10). Cảm biến lỗi → NAN (không gửi).
float measuredWaterMm() {
  if (!distanceValid) return NAN;
  return fmaxf(0.0f, (CAO_CAM_BIEN_CM - distanceCm) * 10.0f);
}

// ================ MẠNG ================
void giuKetNoi() {
  if (WiFi.status() != WL_CONNECTED) {
    if (lastWifiTryMs == 0 || millis() - lastWifiTryMs >= 10000) {
      lastWifiTryMs = millis();
      Serial.println("[WIFI] Dang ket noi...");
#if GIA_LAP
      WiFi.begin("Wokwi-GUEST", "", 6);
#else
      WiFi.begin(WIFI_TEN, WIFI_MATKHAU);
#endif
    }
    return;
  }
  if (mqtt.connected()) { mqtt.loop(); return; }
  if (lastMqttTryMs == 0 || millis() - lastMqttTryMs >= 5000) {
    lastMqttTryMs = millis();
    if (mqtt.connect(clientId.c_str(), MQTT_USER, MQTT_PASS)) Serial.println("[MQTT] Da ket noi");
    else Serial.printf("[MQTT] Ket noi loi: %d (5 = sai mat khau/ten dang nhap)\n", mqtt.state());
  }
}

// ================ ĐO + GỬI ================
// true đúng 1 lần cho mỗi mốc CHU_KY_GUI_GIAY của đồng hồ (17:00, 17:05, ...). Chưa có giờ NTP → false.
bool denLucDo() {
  time_t now = time(nullptr);
  if (now < 1704067200) return false;       // trước 01/01/2024 = chưa lấy được giờ
  long moc = (long)(now / CHU_KY_GUI_GIAY);
  if (moc == mocDaDo) return false;
  mocDaDo = moc;
  return true;
}

void themVaoHangDoi(const MauDo& m) {
  if (soMau == HANG_DOI_TOI_DA) {           // đầy → bỏ lần đo cũ nhất
    dauHang = (dauHang + 1) % HANG_DOI_TOI_DA;
    --soMau;
    Serial.println("[HANG DOI] Day, bo lan do cu nhat");
  }
  hangDoi[(dauHang + soMau) % HANG_DOI_TOI_DA] = m;
  ++soMau;
}

bool guiMau(const MauDo& m) {
  struct tm local = {};
  localtime_r(&m.t, &local);
  char ngay[11], gio[9];
  strftime(ngay, sizeof ngay, "%Y-%m-%d", &local);
  strftime(gio, sizeof gio, "%H:%M:%S", &local);

  JsonDocument doc;
  doc["id"] = MA_TRAM;
  doc["sensor"] = "water";
  doc["date"] = ngay;
  doc["time"] = gio;
  doc["water_level_mm"] = roundf(m.waterMm * 10.0f) / 10.0f;
  doc["location"]["lat"] = VI_DO;
  doc["location"]["lng"] = KINH_DO;

  char topic[96], json[256];
  snprintf(topic, sizeof topic, "smartflood/nodes/%s/data", MA_TRAM);
  size_t n = serializeJson(doc, json, sizeof json);
  if (n == 0 || n >= sizeof json) return false;
  bool ok = mqtt.publish(topic, (const uint8_t*)json, n, false);
  Serial.printf("[GUI] %s %s\n", ok ? "OK" : "LOI", json);
  return ok;
}

void guiHangDoi() {
  while (soMau > 0 && mqtt.connected()) {
    if (!guiMau(hangDoi[dauHang])) return;  // lỗi → giữ lại, lần sau gửi tiếp
    dauHang = (dauHang + 1) % HANG_DOI_TOI_DA;
    --soMau;
  }
}

void inTrangThai() {
  float h = measuredWaterMm();
  Serial.printf("[SENSOR] %s: ", MA_TRAM);
  if (distanceValid) Serial.printf("khoang cach %.1f cm, ngap %.1f mm", distanceCm, h);
  else Serial.print("sieu am LOI");
  if (time(nullptr) < 1704067200) Serial.print(" | CHUA CO GIO NTP (chua gui)");
  Serial.printf(" | WiFi %s | MQTT %s | cho gui %d\n",
                WiFi.status() == WL_CONNECTED ? "OK" : "--", mqtt.connected() ? "OK" : "--", soMau);
}

void setup() {
  Serial.begin(115200);
#if GIA_LAP
  pinMode(SR04_TRIG, OUTPUT);
  pinMode(SR04_ECHO, INPUT);
#else
  sensorSerial.begin(9600, SERIAL_8N1, ULTRASONIC_RX, ULTRASONIC_TX);
#endif
  WiFi.mode(WIFI_STA);
  // Giờ Việt Nam. KHÔNG dùng configTime(0, 0, ...): nó đặt lại múi giờ UTC → giờ gửi lên lệch 7 tiếng.
  configTzTime("ICT-7", "pool.ntp.org", "time.google.com");
  clientId = String("station-") + MA_TRAM + "-water";   // khác client id của ESP32 mưa
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(512);
  mqtt.setSocketTimeout(3);   // mặc định 15 s: mạng chập chờn sẽ treo cả vòng đo
  Serial.printf("SMARTFLOOD V2 - ESP32 MUC NUOC | tram %s | %lus/lan | L = %.1f cm\n",
                MA_TRAM, (unsigned long)CHU_KY_GUI_GIAY, CAO_CAM_BIEN_CM);
}

void loop() {
  readUltrasonic();
  giuKetNoi();
  if (denLucDo()) {
    float h = measuredWaterMm();
    if (isfinite(h)) themVaoHangDoi({time(nullptr), h});
    else Serial.println("[DO] Sieu am loi -> bo lan do nay (khong gui 0)");
  }
  guiHangDoi();
  if (millis() - lastPrintMs >= 1000) { lastPrintMs = millis(); inTrangThai(); }
  delay(5);
}
