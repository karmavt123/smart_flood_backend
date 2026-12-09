import { toIsoString } from '../geo/toIsoString.js';
import type { SensorSampleRecord } from '../types/SensorSampleRecord.js';

/** Đổi 1 gói tin nguyên gốc sang dạng gửi cho trang admin (giữ đơn vị gốc: mm). */
export function toSensorSampleDto(record: SensorSampleRecord) {
  return {
    id: record.id,
    nodeId: record.node_id,
    sensor: record.sensor,
    measuredAt: toIsoString(record.measured_at),
    slotStart: toIsoString(record.slot_start),
    receivedAt: toIsoString(record.received_at),
    timeSource: record.time_source,
    waterLevelMm: record.water_level_mm === null ? null : Number(record.water_level_mm),
    rainMm: record.rain_mm === null ? null : Number(record.rain_mm),
    source: record.source,
    extra: record.extra ?? {},
  };
}
