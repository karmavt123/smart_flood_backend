/** 1 dòng của bảng `nodes` đúng như trong cơ sở dữ liệu (tên cột viết kiểu snake_case). */
export interface NodeRecord {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  warning_cm: number;
  danger_cm: number;
  critical_cm: number;
  expected_interval_sec: number;
  is_active: boolean;
  last_message_at: Date | string | null;
  /** V (mm/5 phút) cài riêng cho trạm; null = dùng DEFAULT_DRAIN_MM_5MIN (bản 4.0). */
  drain_mm_5min: number | null;
  /** Lần cuối nhận gói tin của ESP32 mực nước / ESP32 mưa (bản 4.0); null = chưa từng gửi. */
  last_water_at: Date | string | null;
  last_rain_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}
