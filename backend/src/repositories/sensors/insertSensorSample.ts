import { db } from '../../db/sharedDatabase.js';
import type { ParsedSensorMessage } from '../../ingest/ParsedSensorMessage.js';

/** LƯU 1 GÓI TIN BẢN 4.0 nguyên gốc. false = đã có gói cùng ESP32 + cùng thời điểm (MQTT gửi lại) → bỏ qua. */
export async function insertSensorSample(
  message: ParsedSensorMessage,
  source: 'mqtt' | 'import' | 'admin-test',
  receivedAt: Date,
): Promise<boolean> {
  const rows = await db().query<{ inserted: number }>(
    `INSERT INTO sensor_samples (
       node_id, sensor, measured_at, slot_start, received_at, time_source, water_level_mm, rain_mm, source, extra
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
     ON CONFLICT (node_id, sensor, measured_at) DO NOTHING
     RETURNING 1 AS inserted`,
    [
      message.nodeId,
      message.sensor,
      message.measuredAt,
      message.slotStart,
      receivedAt,
      message.timeSource,
      message.waterLevelMm,
      message.rainMm,
      source,
      JSON.stringify(message.extra),
    ],
  );
  return rows.length > 0;
}
