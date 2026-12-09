// =====================================================================
// SMARTFLOOD V2 — ESP32 SỐ 2: ĐO LƯỢNG MƯA (gói tin 4.0, xem backend/IOT_DATA_FORMAT.md mục 0)
//
// Tách từ SMARTFLOOD.ino của nhóm IoT (bản 30/11/2026). GIỮ NGUYÊN phần loadcell HX711 + bình hứng mưa
// Ø14,8 cm + van xả MOSFET (mở khi > 3 kg, đóng khi < 0,1 kg) và cách tính mưa theo cửa sổ 5 giây
// (bỏ cửa sổ có xả bình, không lấy hiệu âm). BỎ: siêu âm, thủy triều, dự báo, nhận hệ số công thức.
//
// Mỗi lần gửi: rain_mm = TỔNG mưa từ lần gửi trước tới giờ (mm). Có cửa sổ 5 giây bị bỏ (đang xả bình,
// loadcell lỗi) thì gửi kèm "rain_incomplete": true để biết số mưa lần đó có thể thiếu.
// Gói tin gửi lên topic smartflood/nodes/<MA_TRAM>/data:
//   {"id":"A01","sensor":"rain","date":"2026-12-09","time":"17:05:01","rain_mm":2.413}
//
// CHẠY GIẢ LẬP TRÊN WOKWI: để GIA_LAP 1 (loadcell 5 kg của Wokwi có thanh kéo, đèn LED thay van xả).
// NẠP VÀO TRẠM THẬT:       đổi GIA_LAP thành 0, tạo secrets.h từ secrets.example.h.
// =====================================================================
#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <HX711.h>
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
const char* MA_TRAM = "TEST-V2";            // mã thử — GIỐNG tram_nuoc.ino để máy chủ ghép chung 1 trạm
const uint32_t CHU_KY_GUI_GIAY = 30;        // giả lập: 30 giây/lần
const long ZERO_OFFSET = 0L;                // loadcell 5 kg của Wokwi: 0 kg = 0
const float CALIBRATION_FACTOR = 420.0f;    // Wokwi: 2100 đơn vị / 5 kg
#else
const char* MA_TRAM = "A01";                // PHẢI GIỐNG mã trạm trong tram_nuoc.ino
const uint32_t CHU_KY_GUI_GIAY = 300;       // trạm thật: 5 phút/lần
const long ZERO_OFFSET = -190520L;          // giữ số hiệu chuẩn của nhóm IoT (tare với bình rỗng)
const float CALIBRATION_FACTOR = 479860.0f; // đơn vị raw / kg
#endif

// ---------------- PHẦN CỨNG (giữ thông số đã thử) ----------------
#define HX711_DT 13
#define HX711_SCK 12
#define MOSFET_PIN 5
const float MOSFET_ON_KG = 3.0f;            // bình nặng hơn 3 kg → mở van xả
const float MOSFET_OFF_KG = 0.1f;           // nhẹ hơn 0,1 kg → đóng van

// ---------------- BÌNH HỨNG MƯA ----------------
const float RAIN_DIAMETER_CM = 14.8f;
const float RAIN_AREA_CM2 = PI * (RAIN_DIAMETER_CM / 2.0f) * (RAIN_DIAMETER_CM / 2.0f);
const float MASS_ZERO_DEADBAND_KG = 0.003f; // trôi nhỏ quanh 0 coi là 0
const float RAIN_DIFF_DEADBAND_KG = 0.002f; // < 2 g mỗi cửa sổ coi là nhiễu
const uint32_t WINDOW_MS = 5000;            // tính mưa theo cửa sổ 5 giây
const uint32_t SENSOR_TIMEOUT_MS = 3000;

HX711 scale;
float massKg = NAN;                         // đã lọc EMA
bool massValid = false;
uint32_t lastMassMs = 0;
bool mosfetOn = false;
float rainWindowBaseKg = NAN;
bool rainDumpedThisWindow = false;
uint32_t lastWindowMs = 0;

// Cộng dồn giữa 2 lần gửi
float muaCongDonMm = 0.0f;
int soCuaSoTot = 0;
bool coCuaSoBiBo = false;

// ---------------- HÀNG ĐỢI GỬI ----------------
struct MauMua { time_t t; float rainMm; bool incomplete; };
const int HANG_DOI_TOI_DA = 24;
MauMua hangDoi[HANG_DOI_TOI_DA];
int dauHang = 0, soMau = 0;

WiFiClient mqttNet;
PubSubClient mqtt(mqttNet);
String clientId;
uint32_t lastPrintMs = 0, lastWifiTryMs = 0, lastMqttTryMs = 0;
long mocDaDo = -1;

// ================ LOADCELL / XẢ NƯỚC (như code nhóm IoT) ================
bool readLoadCell() {
  bool newReading = false;
  if (scale.is_ready()) {
    const long raw = scale.read();
    float currentKg = (raw - ZERO_OFFSET) / CALIBRATION_FACTOR;
    // Gần 0 có thể bị âm nhẹ do loadcell trôi; không lấy trị tuyệt đối!
    if (currentKg >= -0.03f && currentKg <= MASS_ZERO_DEADBAND_KG) currentKg = 0.0f;
    if (isfinite(currentKg) && currentKg >= 0.0f && currentKg <= 5.2f) {
      if (!massValid || !isfinite(massKg)) massKg = currentKg;
      else massKg = 0.75f * massKg + 0.25f * currentKg;
      massValid = true;
      lastMassMs = millis();
      newReading = true;
    }
  }
  if (millis() - lastMassMs > SENSOR_TIMEOUT_MS) massValid = false;
  return newReading;
}

void controlMosfetAndRain(bool freshMassSample) {
  const bool wasOn = mosfetOn;
  if (!massValid) mosfetOn = false;
  else if (!mosfetOn && massKg > MOSFET_ON_KG) mosfetOn = true;
  else if (mosfetOn && massKg < MOSFET_OFF_KG) mosfetOn = false;
  digitalWrite(MOSFET_PIN, mosfetOn ? HIGH : LOW);

  if (!freshMassSample) {
    if (!massValid && wasOn) rainDumpedThisWindow = true;
    return;
  }
  if (!wasOn && mosfetOn) rainDumpedThisWindow = true;  // bắt đầu xả: khối lượng không còn = lượng mưa
  if (wasOn && !mosfetOn) rainWindowBaseKg = massKg;    // xả xong: lấy mốc mới
  if (!mosfetOn && !isfinite(rainWindowBaseKg)) rainWindowBaseKg = massKg;
}

// R (mm) = khối lượng nước (g) / diện tích miệng bình (cm²) × 10
float rainFromMassKg(float deltaKg) {
  return deltaKg * 1000.0f / RAIN_AREA_CM2 * 10.0f;
}

// Hết 1 cửa sổ 5 giây: cửa sổ đo được thì cộng mưa vào, không đo được (đang xả / loadcell lỗi) thì đánh dấu bị bỏ.
void closeWindow() {
  const bool rainOkay = massValid && isfinite(rainWindowBaseKg) && !mosfetOn && !rainDumpedThisWindow;
  if (rainOkay) {
    const float deltaMassKg = fmaxf(0.0f, massKg - rainWindowBaseKg);
    if (deltaMassKg >= RAIN_DIFF_DEADBAND_KG) muaCongDonMm += rainFromMassKg(deltaMassKg);
    ++soCuaSoTot;
  } else {
    coCuaSoBiBo = true;
  }
  rainWindowBaseKg = (massValid && !mosfetOn) ? massKg : NAN;
  rainDumpedThisWindow = mosfetOn;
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

// ================ CHỐT + GỬI ================
bool denLucGui() {
  time_t now = time(nullptr);
  if (now < 1704067200) return false;       // chưa có giờ NTP
  long moc = (long)(now / CHU_KY_GUI_GIAY);
  if (mocDaDo == -1) {                      // mốc đầu tiên: bắt đầu đếm mưa từ đây, chưa gửi
    mocDaDo = moc;
    muaCongDonMm = 0.0f;
    soCuaSoTot = 0;
    coCuaSoBiBo = false;
    return false;
  }
  if (moc == mocDaDo) return false;
  mocDaDo = moc;
  return true;
}

void themVaoHangDoi(const MauMua& m) {
  if (soMau == HANG_DOI_TOI_DA) {
    dauHang = (dauHang + 1) % HANG_DOI_TOI_DA;
    --soMau;
    Serial.println("[HANG DOI] Day, bo lan do cu nhat");
  }
  hangDoi[(dauHang + soMau) % HANG_DOI_TOI_DA] = m;
  ++soMau;
}

bool guiMau(const MauMua& m) {
  struct tm local = {};
  localtime_r(&m.t, &local);
  char ngay[11], gio[9];
  strftime(ngay, sizeof ngay, "%Y-%m-%d", &local);
  strftime(gio, sizeof gio, "%H:%M:%S", &local);

  JsonDocument doc;
  doc["id"] = MA_TRAM;
  doc["sensor"] = "rain";
  doc["date"] = ngay;
  doc["time"] = gio;
  doc["rain_mm"] = roundf(m.rainMm * 1000.0f) / 1000.0f;
  if (m.incomplete) doc["rain_incomplete"] = true;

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
    if (!guiMau(hangDoi[dauHang])) return;
    dauHang = (dauHang + 1) % HANG_DOI_TOI_DA;
    --soMau;
  }
}

void inTrangThai() {
  Serial.printf("[SENSOR] %s: ", MA_TRAM);
  if (massValid) Serial.printf("binh %.3f kg", massKg);
  else Serial.print("loadcell LOI");
  if (time(nullptr) < 1704067200) Serial.print(" | CHUA CO GIO NTP (chua gui)");
  Serial.printf(" | van %s | mua cong don %.3f mm | WiFi %s | MQTT %s | cho gui %d\n",
                mosfetOn ? "MO" : "dong", muaCongDonMm,
                WiFi.status() == WL_CONNECTED ? "OK" : "--", mqtt.connected() ? "OK" : "--", soMau);
}

void setup() {
  Serial.begin(115200);
  pinMode(MOSFET_PIN, OUTPUT);
  digitalWrite(MOSFET_PIN, LOW);
  scale.begin(HX711_DT, HX711_SCK);
  WiFi.mode(WIFI_STA);
  // Giờ Việt Nam. KHÔNG dùng configTime(0, 0, ...): nó đặt lại múi giờ UTC → giờ gửi lên lệch 7 tiếng.
  configTzTime("ICT-7", "pool.ntp.org", "time.google.com");
  clientId = String("station-") + MA_TRAM + "-rain";    // khác client id của ESP32 mực nước
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(512);
  mqtt.setSocketTimeout(3);   // mặc định 15 s: mạng chập chờn sẽ treo cả vòng đo
  lastWindowMs = millis();
  Serial.printf("SMARTFLOOD V2 - ESP32 LUONG MUA | tram %s | %lus/lan | binh %.1f cm2 (1 mm = %.2f g)\n",
                MA_TRAM, (unsigned long)CHU_KY_GUI_GIAY, RAIN_AREA_CM2, RAIN_AREA_CM2 / 10.0f);
}

void loop() {
  const bool fresh = readLoadCell();
  controlMosfetAndRain(fresh);
  if (millis() - lastWindowMs >= WINDOW_MS) {
    lastWindowMs += WINDOW_MS;
    closeWindow();
  }
  giuKetNoi();
  if (denLucGui()) {
    if (soCuaSoTot > 0) {
      themVaoHangDoi({time(nullptr), muaCongDonMm, coCuaSoBiBo});
    } else {
      Serial.println("[DO] Ca chu ky khong do duoc mua (loadcell loi / dang xa) -> khong gui (khong gui 0)");
    }
    muaCongDonMm = 0.0f;
    soCuaSoTot = 0;
    coCuaSoBiBo = false;
  }
  guiHangDoi();
  if (millis() - lastPrintMs >= 1000) { lastPrintMs = millis(); inTrangThai(); }
  delay(1);
}
