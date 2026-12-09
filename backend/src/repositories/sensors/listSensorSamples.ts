import { db } from '../../db/sharedDatabase.js';
import type { SensorSampleRecord } from '../../types/SensorSampleRecord.js';

/** Các gói tin nguyên gốc gần nhất của 1 trạm (mới nhất trước); `sensor` = null → lấy cả nước lẫn mưa. */
export async function listSensorSamples(
  nodeId: string,
  sensor: 'water' | 'rain' | null,
  limit: number,
): Promise<SensorSampleRecord[]> {
  return db().query<SensorSampleRecord>(
    `SELECT id::text AS id, node_id, sensor, measured_at, slot_start, received_at, time_source,
            water_level_mm, rain_mm, source, extra
     FROM sensor_samples
     WHERE node_id = $1 AND ($2::text IS NULL OR sensor = $2::text)
     ORDER BY measured_at DESC, id DESC
     LIMIT $3`,
    [nodeId, sensor, limit],
  );
}
