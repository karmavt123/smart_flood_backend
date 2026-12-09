import { appConfig } from '../config/appConfig.js';
import { isFloodingLevel } from '../domain/isFloodingLevel.js';
import { forecastDepth } from '../forecast/forecastDepth.js';
import { getTideMeters } from '../forecast/tideService.js';
import { broadcastStationUpdate } from '../realtime/realtimeHub.js';
import { ensureNodeExists } from '../repositories/nodes/ensureNodeExists.js';
import { findNodeRecord } from '../repositories/nodes/findNodeRecord.js';
import { setNodeLocationIfMissing } from '../repositories/nodes/setNodeLocationIfMissing.js';
import { upsertSlotReading } from '../repositories/readings/upsertSlotReading.js';
import { insertSensorSample } from '../repositories/sensors/insertSensorSample.js';
import { summarizeSlot } from '../repositories/sensors/summarizeSlot.js';
import { touchSensorLastSeen } from '../repositories/sensors/touchSensorLastSeen.js';
import { getFloodedRoadsForStation } from '../roads/getFloodedRoadsForStation.js';
import { loadStations } from '../services/loadStations.js';
import type { IngestResult } from './IngestResult.js';
import type { ParsedSensorMessage } from './ParsedSensorMessage.js';

/**
 * XỬ LÝ 1 GÓI TIN BẢN 4.0 (đã kiểm tra hợp lệ) — trạm có 2 ESP32:
 *   1. Lưu nguyên gói tin vào sensor_samples (trùng → bỏ qua).
 *   2. Gom ô 5 phút của trạm: mực nước mới nhất + tổng mưa.
 *   3. Có mực nước → ghi dòng readings của mốc đó, kèm triều (máy chủ tự lấy) và V (cài theo trạm).
 *      Đủ cả mưa + triều + trạm đã có công thức → máy chủ dự báo 5 phút tới. Thiếu thứ gì thì KHÔNG dự báo.
 *      Chưa có mực nước (gói mưa tới trước) → chờ, gói mực nước tới sẽ ghép.
 *   4. Gói trực tiếp → cập nhật "lần cuối nhận" của trạm và của ESP32 đó, đẩy realtime cho app.
 */
export function handleSensorMessage(
  message: ParsedSensorMessage,
  channel: 'mqtt' | 'admin-test' | 'import',
  receivedAt: Date,
): Promise<IngestResult> {
  // 2 ESP32 của 1 trạm thường gửi CÙNG LÚC (cùng mốc 5 phút). Xử lý song song thì gói tới sau có thể
  // ghi đè dòng readings bằng bản gom cũ (thiếu gói kia) → xử lý lần lượt từng gói của CÙNG 1 trạm.
  return runOneAtATime(message.nodeId, () => processSensorMessage(message, channel, receivedAt));
}

/** Hàng đợi theo trạm: việc mới của 1 trạm chỉ bắt đầu khi việc trước của trạm đó xong (thành công hay lỗi). */
const stationQueues = new Map<string, Promise<unknown>>();

function runOneAtATime<T>(nodeId: string, task: () => Promise<T>): Promise<T> {
  const previous = stationQueues.get(nodeId) ?? Promise.resolve();
  const current = previous.then(task, task);
  const settled = current.catch(() => undefined);
  stationQueues.set(nodeId, settled);
  void settled.then(() => {
    if (stationQueues.get(nodeId) === settled) stationQueues.delete(nodeId); // dọn khi không còn việc chờ
  });
  return current;
}

async function processSensorMessage(
  message: ParsedSensorMessage,
  channel: 'mqtt' | 'admin-test' | 'import',
  receivedAt: Date,
): Promise<IngestResult> {
  const isLive = channel !== 'import';
  await ensureNodeExists(message.nodeId);
  if (message.location) await setNodeLocationIfMissing(message.nodeId, message.location);

  const saved = await insertSensorSample(message, channel, receivedAt);
  if (isLive) await touchSensorLastSeen(message.nodeId, message.sensor, receivedAt);
  if (!saved) return { ok: true, nodeId: message.nodeId, status: 'duplicate', newModelVersion: null };

  const slot = await summarizeSlot(message.nodeId, message.slotStart);
  if (slot.waterLevelMm !== null) {
    const node = await findNodeRecord(message.nodeId);
    const drain = node?.drain_mm_5min ?? appConfig.defaultDrainMm5min;
    const tideM = getTideMeters(message.slotStart);
    const forecast =
      slot.rainMm !== null && tideM !== null
        ? await forecastDepth(message.nodeId, { hMm: slot.waterLevelMm, vMm5min: drain, rainMm: slot.rainMm, tideM })
        : null;

    await upsertSlotReading({
      nodeId: message.nodeId,
      slotStart: message.slotStart,
      receivedAt,
      timeSource: slot.waterTimeSource ?? message.timeSource,
      floodDepthCm: Math.round(slot.waterLevelMm * 100) / 1000,
      rainMm: slot.rainMm,
      tideCm: tideM === null ? null : Math.round(tideM * 1_000_000) / 10_000,
      drainMm5min: drain,
      predictedDepthCm: forecast?.depthCm ?? null,
      forecastMinutes: forecast?.horizonMinutes ?? null,
      modelVersion: forecast?.modelVersion ?? null,
      source: slot.waterSource ?? channel,
      extra: {
        packet: '4.0',
        ...(message.extra.is_test === true ? { is_test: true } : {}),
        water_samples: slot.waterCount,
        rain_samples: slot.rainCount,
        // Vì sao mốc này không có dự báo — app / admin đọc để giải thích.
        forecast_missing:
          forecast !== null
            ? null
            : slot.rainMm === null
              ? 'no_rain'
              : tideM === null
                ? 'no_tide'
                : 'no_model',
      },
    });
  }

  if (isLive) {
    const [station] = await loadStations({ includeInactive: true, nodeId: message.nodeId });
    if (station?.isActive) {
      broadcastStationUpdate(station);
      if (station.isFloodInfoUsable && isFloodingLevel(station.floodLevel)) void getFloodedRoadsForStation(station);
    }
  }
  return { ok: true, nodeId: message.nodeId, status: 'saved', newModelVersion: null };
}
