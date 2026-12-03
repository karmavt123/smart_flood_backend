import { msUntilNextVietnamTime } from './msUntilNextVietnamTime.js';
import { trainAllNodes } from './trainAllNodes.js';

const WEEKDAY_NAMES = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];

/**
 * Đọc MODEL_RETRAIN_DAY: "daily" → null (mỗi ngày); "0".."6" → thứ trong tuần (0 = Chủ nhật).
 * Ghi sai thì báo lỗi ngay khi khởi động.
 */
export function parseRetrainDay(text: string): number | null {
  const value = text.trim().toLowerCase();
  if (value === 'daily') return null;
  if (/^[0-6]$/.test(value)) return Number(value);
  throw new Error(`MODEL_RETRAIN_DAY phải là "daily" hoặc số 0–6 (0 = Chủ nhật), đang là "${text}"`);
}

/**
 * TỰ HỌC LẠI ĐỊNH KỲ vào giờ `timeText` ("00:30", giờ Việt Nam):
 *   weekday = null → mỗi ngày; weekday = 0–6 → mỗi tuần vào thứ đó (bản 4.0 mặc định: đêm Chủ nhật).
 * Học xong lượt này mới hẹn lượt sau, nên không bao giờ 2 lượt chạy chồng nhau.
 * Trả về hàm hủy lịch (gọi khi tắt backend).
 */
export function scheduleRetraining(timeText: string, weekday: number | null): () => void {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeText);
  const hour = match ? Number(match[1]) : NaN;
  const minute = match ? Number(match[2]) : NaN;
  if (!(hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)) {
    throw new Error(`MODEL_RETRAIN_TIME phải có dạng HH:MM (vd 00:30), đang là "${timeText}"`);
  }
  const when = weekday === null ? `mỗi ngày lúc ${timeText}` : `mỗi tuần, ${WEEKDAY_NAMES[weekday]} lúc ${timeText}`;

  let timer: NodeJS.Timeout | null = null;
  const scheduleNext = () => {
    const delay = msUntilNextVietnamTime(hour, minute, new Date(), weekday);
    timer = setTimeout(() => {
      trainAllNodes('auto')
        .catch((error: unknown) => console.error('[train] Lỗi khi tự học lại:', error))
        .finally(scheduleNext);
    }, delay);
    const totalHours = Math.floor(delay / 3_600_000);
    const days = Math.floor(totalHours / 24);
    const hoursLeft = totalHours % 24;
    const minutesLeft = Math.round((delay % 3_600_000) / 60_000);
    console.log(
      `[train] Tự học lại công thức ${when} (giờ VN), lần tới sau ${days > 0 ? `${days} ngày ` : ''}${hoursLeft} giờ ${minutesLeft} phút`,
    );
  };
  scheduleNext();
  return () => {
    if (timer) clearTimeout(timer);
  };
}
