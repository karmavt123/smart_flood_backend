import type { TideSeries } from './TideSeries.js';

/**
 * ĐỌC BẢNG TRIỀU từ JSON của API Seamark (cùng cách code ESP32 bản 3.1 đã chạy thử):
 *   { "forecast_series": { "start": <thời điểm>, "step_min": 10, "values": [1.21, 1.25, ...] } }
 * Đối chiếu API thật ngày 09/12/2026: "start": "2026-12-09T00:00+07:00" (có múi giờ), "step_min": 10, 4465 giá trị (m,
 * so với số 0 hải đồ). Nội suy lúc 16:32 ra 3,844 m, khớp "now.forecast.height" = 3,84 m của chính API.
 * `start` cũng nhận số Unix (giây hoặc mili-giây); chuỗi KHÔNG ghi múi giờ thì hiểu là UTC (dự phòng).
 * Sai khuôn thì ném lỗi kèm lý do.
 */
export function parseTideSeries(body: unknown, fetchedAt: Date): TideSeries {
  const series = (body as { forecast_series?: unknown } | null)?.forecast_series as
    | { start?: unknown; step_min?: unknown; values?: unknown }
    | undefined;
  if (!series || typeof series !== 'object') throw new Error('thiếu forecast_series');

  const start = parseStart(series.start);
  if (!start) throw new Error(`forecast_series.start không đọc được (${String(series.start)})`);

  const stepMin = Number(series.step_min);
  if (!Number.isFinite(stepMin) || stepMin <= 0 || stepMin > 1440) {
    throw new Error(`forecast_series.step_min không hợp lệ (${String(series.step_min)})`);
  }
  if (!Array.isArray(series.values)) throw new Error('forecast_series.values phải là mảng');

  const levelsM = series.values.map((value) => {
    const level = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
    return Number.isFinite(level) ? level : null;
  });
  if (levelsM.filter((level) => level !== null).length < 2) throw new Error('bảng triều có ít hơn 2 giá trị');

  return { start, stepSec: stepMin * 60, levelsM, fetchedAt };
}

/** Mực triều (m) tại thời điểm `at`, nội suy tuyến tính giữa 2 mốc kề nhau; ngoài bảng hoặc thiếu số thì null. */
export function interpolateTide(series: TideSeries, at: Date): number | null {
  const position = (at.getTime() - series.start.getTime()) / 1000 / series.stepSec;
  if (!Number.isFinite(position) || position < 0) return null;
  const i = Math.floor(position);
  const weight = position - i;
  const left = series.levelsM[i];
  if (left === null || left === undefined) return null;
  if (weight < 1e-9) return left;
  const right = series.levelsM[i + 1];
  if (right === null || right === undefined) return null;
  return left + weight * (right - left);
}

function parseStart(value: unknown): Date | null {
  if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))) {
    let n = Number(value);
    if (n > 100_000_000_000) n /= 1000; // mili-giây → giây
    return n > 0 ? new Date(n * 1000) : null;
  }
  if (typeof value !== 'string' || value.trim() === '') return null;
  let text = value.trim().replace(' ', 'T');
  // Không có Z hoặc +hh:mm / -hh:mm ở cuối → coi là UTC.
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(text)) text += 'Z';
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}
