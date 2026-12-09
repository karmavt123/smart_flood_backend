import { db } from '../../db/sharedDatabase.js';

/** 1 mốc 5 phút của trạm 2 ESP32, máy chủ đã ghép xong (mực nước + mưa + triều + V + dự báo). */
export interface SlotReading {
  nodeId: string;
  slotStart: Date;
  receivedAt: Date;
  timeSource: 'device' | 'server';
  floodDepthCm: number;
  rainMm: number | null;
  tideCm: number | null;
  drainMm5min: number;
  predictedDepthCm: number | null;
  forecastMinutes: number | null;
  modelVersion: number | null;
  source: 'mqtt' | 'import' | 'admin-test';
  extra: Record<string, unknown>;
}

/**
 * GHI (hoặc GHI ĐÈ) dòng readings của 1 mốc 5 phút. Mỗi lần 1 trong 2 ESP32 gửi thêm gói tin trong ô
 * thì dòng này được tính lại — vd mực nước tới trước, mưa tới sau vài giây thì lúc đó mới có dự báo.
 */
export async function upsertSlotReading(reading: SlotReading) {
  await db().query(
    `INSERT INTO readings (
       node_id, measured_at, received_at, time_source, flood_depth_cm, rain_mm, tide_cm, drain_mm_5min,
       predicted_depth_cm, forecast_minutes, model_version, source, extra
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
     ON CONFLICT (node_id, measured_at) DO UPDATE SET
       received_at = EXCLUDED.received_at,
       time_source = EXCLUDED.time_source,
       flood_depth_cm = EXCLUDED.flood_depth_cm,
       rain_mm = EXCLUDED.rain_mm,
       tide_cm = EXCLUDED.tide_cm,
       drain_mm_5min = EXCLUDED.drain_mm_5min,
       predicted_depth_cm = EXCLUDED.predicted_depth_cm,
       forecast_minutes = EXCLUDED.forecast_minutes,
       model_version = EXCLUDED.model_version,
       source = EXCLUDED.source,
       extra = EXCLUDED.extra`,
    [
      reading.nodeId,
      reading.slotStart,
      reading.receivedAt,
      reading.timeSource,
      reading.floodDepthCm,
      reading.rainMm,
      reading.tideCm,
      reading.drainMm5min,
      reading.predictedDepthCm,
      reading.forecastMinutes,
      reading.modelVersion,
      reading.source,
      JSON.stringify(reading.extra),
    ],
  );
}
