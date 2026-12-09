/** 1 dòng của bảng `sensor_samples` (bản 4.0): 1 gói tin nguyên gốc của 1 con ESP32 (nước hoặc mưa). */
export interface SensorSampleRecord {
  id: string;
  node_id: string;
  sensor: 'water' | 'rain';
  /** Thời điểm đo theo giờ ESP32 (hoặc giờ máy chủ nếu ESP32 chưa có giờ). */
  measured_at: Date | string;
  /** Đầu ô 5 phút mà gói này được ghép vào bảng `readings`. */
  slot_start: Date | string;
  /** Lúc máy chủ nhận được gói (so với measured_at để biết gói gửi trễ bao lâu). */
  received_at: Date | string;
  time_source: string;
  water_level_mm: number | null;
  rain_mm: number | null;
  source: string;
  extra: Record<string, unknown> | null;
}
