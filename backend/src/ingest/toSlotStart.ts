import { PREDICTION_HORIZON_MIN } from '../config/modelRules.js';

/** Độ dài 1 ô ghép dữ liệu = bước dự báo (5 phút). */
export const SLOT_MS = PREDICTION_HORIZON_MIN * 60_000;

/** Đầu ô 5 phút chứa thời điểm `at`: 17:07:42 → 17:05:00. */
export function toSlotStart(at: Date): Date {
  return new Date(Math.floor(at.getTime() / SLOT_MS) * SLOT_MS);
}
