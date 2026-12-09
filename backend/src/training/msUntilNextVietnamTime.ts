import { VIETNAM_UTC_OFFSET_MS } from '../config/floodRules.js';

const ONE_DAY_MS = 86_400_000;

/**
 * Còn bao nhiêu mili-giây nữa tới HH:MM (giờ Việt Nam) lần kế tiếp.
 * `weekday` = null: mỗi ngày (đúng HH:MM rồi thì tính sang ngày mai).
 * `weekday` = 0–6: chỉ vào thứ đó (0 = Chủ nhật … 6 = thứ Bảy, theo lịch Việt Nam).
 */
export function msUntilNextVietnamTime(hour: number, minute: number, now: Date, weekday: number | null = null): number {
  const vietnamNow = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
  let target =
    Date.UTC(vietnamNow.getUTCFullYear(), vietnamNow.getUTCMonth(), vietnamNow.getUTCDate(), hour, minute) -
    VIETNAM_UTC_OFFSET_MS;
  if (target <= now.getTime()) target += ONE_DAY_MS;
  if (weekday !== null) {
    // Lùi tới đúng thứ cần: ngày của `target` theo giờ VN.
    while (new Date(target + VIETNAM_UTC_OFFSET_MS).getUTCDay() !== weekday) target += ONE_DAY_MS;
  }
  return target - now.getTime();
}
