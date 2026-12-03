/** Bảng dự báo thủy triều tải từ API: mực triều (m) cách đều nhau `stepSec` giây, bắt đầu từ `start`. */
export interface TideSeries {
  start: Date;
  stepSec: number;
  /** Mực triều từng mốc (m); null = API không có số cho mốc đó. */
  levelsM: (number | null)[];
  fetchedAt: Date;
}
