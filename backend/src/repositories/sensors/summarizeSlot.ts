import { db } from '../../db/sharedDatabase.js';

/** Những gì 2 ESP32 của 1 trạm đã gửi trong 1 ô 5 phút. */
export interface SlotSummary {
  /** Mực nước lần đo MỚI NHẤT trong ô (mm); null = ESP32 mực nước chưa gửi. */
  waterLevelMm: number | null;
  waterTimeSource: 'device' | 'server' | null;
  waterSource: 'mqtt' | 'import' | 'admin-test' | null;
  waterCount: number;
  /** Tổng mưa các gói trong ô (mm) = mưa trong 5 phút; null = ESP32 mưa chưa gửi. */
  rainMm: number | null;
  rainCount: number;
}

interface SlotRow {
  water_level_mm: number | null;
  water_time_source: 'device' | 'server' | null;
  water_source: 'mqtt' | 'import' | 'admin-test' | null;
  water_count: number | string;
  rain_sum: number | string | null;
  rain_count: number | string;
}

/** GOM các gói tin trong 1 ô 5 phút của 1 trạm: mực nước lấy lần mới nhất, mưa cộng dồn. */
export async function summarizeSlot(nodeId: string, slotStart: Date): Promise<SlotSummary> {
  const rows = await db().query<SlotRow>(
    `SELECT w.water_level_mm, w.time_source AS water_time_source, w.source AS water_source,
            c.water_count, c.rain_sum, c.rain_count
     FROM (
       SELECT COUNT(*) FILTER (WHERE sensor = 'water') AS water_count,
              COUNT(*) FILTER (WHERE sensor = 'rain') AS rain_count,
              SUM(rain_mm) FILTER (WHERE sensor = 'rain') AS rain_sum
       FROM sensor_samples WHERE node_id = $1 AND slot_start = $2
     ) c
     LEFT JOIN LATERAL (
       SELECT water_level_mm, time_source, source FROM sensor_samples
       WHERE node_id = $1 AND slot_start = $2 AND sensor = 'water'
       ORDER BY measured_at DESC LIMIT 1
     ) w ON TRUE`,
    [nodeId, slotStart],
  );
  const row = rows[0]!;
  const rainCount = Number(row.rain_count);
  return {
    waterLevelMm: row.water_level_mm === null ? null : Number(row.water_level_mm),
    waterTimeSource: row.water_time_source,
    waterSource: row.water_source,
    waterCount: Number(row.water_count),
    rainMm: rainCount > 0 && row.rain_sum !== null ? Math.round(Number(row.rain_sum) * 10_000) / 10_000 : null,
    rainCount,
  };
}
