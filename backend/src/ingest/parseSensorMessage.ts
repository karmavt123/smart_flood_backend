import { describeSchemaIssues } from './describeSchemaIssues.js';
import { IngestRejection } from './IngestRejection.js';
import { KNOWN_MESSAGE_KEYS, nodeMessageSchema } from './nodeMessageSchema.js';
import type { ParsedSensorMessage } from './ParsedSensorMessage.js';
import { resolveMeasuredAt } from './resolveMeasuredAt.js';
import { toSlotStart } from './toSlotStart.js';

const MAX_EXTRA_JSON_LENGTH = 2000;

interface ParseOptions {
  nodeIdFromTopic: string | null;
  receivedAt: Date;
  mustHaveDeviceTime: boolean;
}

/** Bản 4.0: những thứ máy chủ tự lo — ESP32 gửi lên là nhầm, báo lại cho nhóm IoT sửa. */
const SERVER_OWNED_KEYS: Record<string, string> = {
  tide_m: 'máy chủ tự lấy thủy triều qua API',
  tide_cm: 'máy chủ tự lấy thủy triều qua API',
  drain_mm_5min: 'V cài cho từng trạm ở trang admin',
  predicted_water_level_mm: 'máy chủ tự dự báo',
  prediction: 'máy chủ tự dự báo',
  model: 'máy chủ tự học công thức',
  model_version: 'máy chủ tự học công thức',
  node_id: 'bản 4.0 dùng trường id',
  measured_at: 'bản 4.0 dùng date + time',
};

/** Trường số đo của LOẠI CẢM BIẾN KIA hoặc kiểu cũ — có mặt là gửi nhầm. */
const WATER_ONLY_KEYS = ['water_level_mm', 'flood_depth_cm', 'rise_rate_mm_min'];
const RAIN_ONLY_KEYS = ['rain_mm', 'rain_rate_mm_s', 'rain_rate_mm_h', 'rain_mm_1h'];

/**
 * KIỂM TRA 1 GÓI TIN BẢN 4.0 (trạm có 2 ESP32, mỗi ESP32 chỉ gửi 1 loại số đo):
 *   ESP32 mực nước: { "id": "Q1", "sensor": "water", "date": "2026-12-03", "time": "17:05:02", "water_level_mm": 125 }
 *   ESP32 mưa:      { "id": "Q1", "sensor": "rain",  "date": "2026-12-03", "time": "17:05:04", "rain_mm": 2.4 }
 * Cả 2 ESP32 dùng CHUNG mã trạm và topic smartflood/nodes/<mã trạm>/data. rain_mm = mưa từ lần gửi trước tới giờ.
 * Thủy triều, V, dự báo: máy chủ tự lo, ESP32 gửi kèm sẽ bị từ chối (tránh 2 nguồn số liệu lệch nhau).
 */
export function parseSensorMessage(input: unknown, options: ParseOptions): ParsedSensorMessage {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new IngestRejection('Tin nhắn phải là 1 object JSON dạng { ... }');
  }
  const result = nodeMessageSchema.safeParse(input);
  if (!result.success) throw new IngestRejection(describeSchemaIssues(result.error, input));
  const message = result.data;
  const raw = input as Record<string, unknown>;
  const has = (key: string) => raw[key] !== null && raw[key] !== undefined;
  const issues: string[] = [];

  const sensor = message.sensor;
  if (!sensor) throw new IngestRejection('sensor: thiếu loại cảm biến ("water" hoặc "rain")');

  // Mã trạm: trong tin nhắn (id) hoặc topic; có cả 2 thì phải giống nhau.
  const nodeId = message.id ?? options.nodeIdFromTopic;
  if (!nodeId) issues.push('id: thiếu mã trạm (ghi trong tin nhắn hoặc trong topic)');
  if (message.id && options.nodeIdFromTopic && message.id !== options.nodeIdFromTopic) {
    issues.push(`id "${message.id}" khác mã trạm trong topic "${options.nodeIdFromTopic}"`);
  }

  for (const [key, why] of Object.entries(SERVER_OWNED_KEYS)) {
    if (has(key)) issues.push(`${key}: bản 4.0 không gửi trường này (${why})`);
  }

  let waterLevelMm: number | null = null;
  let rainMm: number | null = null;
  if (sensor === 'water') {
    for (const key of RAIN_ONLY_KEYS) if (has(key)) issues.push(`${key}: ESP32 mực nước (sensor "water") không gửi số mưa`);
    for (const key of ['flood_depth_cm', 'rise_rate_mm_min']) if (has(key)) issues.push(`${key}: bản 4.0 chỉ dùng water_level_mm`);
    if (message.water_level_mm === null || message.water_level_mm === undefined) {
      issues.push('water_level_mm: thiếu mực nước ngập (bắt buộc với sensor "water")');
    } else {
      waterLevelMm = round(message.water_level_mm);
    }
  } else {
    for (const key of WATER_ONLY_KEYS) if (has(key)) issues.push(`${key}: ESP32 mưa (sensor "rain") không gửi mực nước`);
    for (const key of ['rain_rate_mm_s', 'rain_rate_mm_h', 'rain_mm_1h']) if (has(key)) issues.push(`${key}: bản 4.0 chỉ dùng rain_mm`);
    if (message.rain_mm === null || message.rain_mm === undefined) {
      issues.push('rain_mm: thiếu lượng mưa (bắt buộc với sensor "rain")');
    } else if (message.rain_mm < 0) {
      issues.push(`rain_mm: lượng mưa không được âm (${message.rain_mm})`);
    } else {
      rainMm = round(message.rain_mm);
    }
  }

  if (issues.length > 0) throw new IngestRejection(issues.join('; '));

  const time = resolveMeasuredAt(
    { time: message.time, date: message.date, measuredAt: null },
    options.receivedAt,
    options.mustHaveDeviceTime,
  );

  // Trường lạ + pin / sóng Wi-Fi (thuộc riêng từng ESP32) cất vào extra.
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!KNOWN_MESSAGE_KEYS.has(key)) extra[key] = value;
  }
  for (const key of ['battery_pct', 'rssi_dbm', 'temperature_c', 'humidity_pct']) if (has(key)) extra[key] = raw[key];
  Object.assign(extra, time.notes);
  if (JSON.stringify(extra).length > MAX_EXTRA_JSON_LENGTH) {
    throw new IngestRejection(`Các trường thêm quá dài (tối đa ${MAX_EXTRA_JSON_LENGTH} ký tự JSON)`);
  }

  return {
    nodeId: nodeId!,
    sensor,
    measuredAt: time.measuredAt,
    timeSource: time.timeSource,
    slotStart: toSlotStart(time.measuredAt),
    waterLevelMm,
    rainMm,
    location: message.location ? { latitude: message.location.lat, longitude: message.location.lng } : null,
    extra,
  };
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
