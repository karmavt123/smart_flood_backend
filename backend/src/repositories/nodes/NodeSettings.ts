/** Các thông tin admin được đặt cho 1 node (trang /admin → Sửa node). Trường nào không gửi thì giữ nguyên. */
export interface NodeSettings {
  name?: string;
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
  warningCm?: number;
  dangerCm?: number;
  criticalCm?: number;
  expectedIntervalSec?: number;
  isActive?: boolean;
  /** V (mm/5 phút) của trạm, dùng khi máy chủ dự báo (bản 4.0); null = dùng mặc định trong .env. */
  drainMm5min?: number | null;
}

/** Tên cột trong bảng nodes ứng với từng thông tin. */
export const NODE_SETTING_COLUMNS: Record<keyof NodeSettings, string> = {
  name: 'name',
  address: 'address',
  latitude: 'latitude',
  longitude: 'longitude',
  warningCm: 'warning_cm',
  dangerCm: 'danger_cm',
  criticalCm: 'critical_cm',
  expectedIntervalSec: 'expected_interval_sec',
  isActive: 'is_active',
  drainMm5min: 'drain_mm_5min',
};
