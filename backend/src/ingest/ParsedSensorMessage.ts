import type { LatLng } from '../types/LatLng.js';

/** 1 gói tin bản 4.0 (1 ESP32 của trạm, 1 loại số đo) SAU KHI đã kiểm tra hợp lệ. */
export interface ParsedSensorMessage {
  nodeId: string;
  sensor: 'water' | 'rain';
  measuredAt: Date;
  timeSource: 'device' | 'server';
  /** Đầu ô 5 phút chứa lần đo (giờ chẵn 5 phút: 17:00, 17:05, ...). */
  slotStart: Date;
  /** Chỉ có với sensor = "water" (mm). */
  waterLevelMm: number | null;
  /** Chỉ có với sensor = "rain": mưa từ lần gửi trước tới lần này (mm). */
  rainMm: number | null;
  location: LatLng | null;
  extra: Record<string, unknown>;
}
