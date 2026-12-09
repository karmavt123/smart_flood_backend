import { appConfig } from '../config/appConfig.js';
import { interpolateTide, parseTideSeries } from './parseTideSeries.js';
import type { TideSeries } from './TideSeries.js';

let current: TideSeries | null = null;
let lastError: string | null = null;
let lastTryAt: Date | null = null;

/** Tình trạng nguồn thủy triều — hiện ở /api/v1/health và trang admin. */
export function tideStatus() {
  return {
    enabled: appConfig.tideApiUrl !== '',
    fetchedAt: current?.fetchedAt.toISOString() ?? null,
    lastTryAt: lastTryAt?.toISOString() ?? null,
    lastError,
  };
}

/**
 * Mực triều (m) tại thời điểm `at` theo bảng triều đã tải; null nếu chưa tải được,
 * bảng đã quá cũ (TIDE_MAX_AGE_HOURS) hoặc `at` nằm ngoài bảng. KHÔNG bao giờ trả 0 thay cho "không biết".
 */
export function getTideMeters(at: Date, now = new Date()): number | null {
  if (!current) return null;
  if (now.getTime() - current.fetchedAt.getTime() > appConfig.tideMaxAgeHours * 3_600_000) return null;
  const level = interpolateTide(current, at);
  return level === null ? null : Math.round(level * 10_000) / 10_000;
}

/** Tải bảng triều 1 lần. Lỗi thì giữ bảng cũ (nếu còn hạn) và ghi lại lý do. */
export async function refreshTide(): Promise<boolean> {
  if (!appConfig.tideApiUrl) return false;
  lastTryAt = new Date();
  try {
    const response = await fetch(appConfig.tideApiUrl, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    current = parseTideSeries(await response.json(), new Date());
    lastError = null;
    return true;
  } catch (error) {
    lastError = (error as Error).message;
    console.warn(`[tide] Không tải được bảng triều: ${lastError}`);
    return false;
  }
}

/**
 * TỰ TẢI BẢNG TRIỀU khi backend chạy: tải ngay, rồi cứ TIDE_REFRESH_MIN phút tải lại
 * (lần trước lỗi thì 1 phút sau thử lại). Trả về hàm dừng (gọi khi tắt backend).
 */
export function startTideUpdates(): () => void {
  if (!appConfig.tideApiUrl) {
    console.log('[tide] TIDE_API_URL để trống → tắt lấy thủy triều (trạm 2 ESP32 sẽ không có dự báo)');
    return () => {};
  }
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;
  const loop = async () => {
    const ok = await refreshTide();
    if (ok) console.log(`[tide] Đã tải bảng triều (${current!.levelsM.length} mốc, mỗi mốc ${current!.stepSec / 60} phút)`);
    if (stopped) return;
    timer = setTimeout(loop, ok ? appConfig.tideRefreshMin * 60_000 : 60_000);
  };
  void loop();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

/** Chỉ dùng khi chạy thử: nạp sẵn bảng triều không cần gọi API. */
export function setTideSeriesForTest(series: TideSeries | null) {
  current = series;
}
