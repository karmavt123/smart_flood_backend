import type { RequestHandler } from 'express';

import { HttpError } from '../../http/HttpError.js';
import { readQueryNumber } from '../../http/readQueryNumber.js';
import { toSensorSampleDto } from '../../mappers/toSensorSampleDto.js';
import { listSensorSamples } from '../../repositories/sensors/listSensorSamples.js';

/**
 * GET /api/v1/admin/nodes/:nodeId/samples?limit=200&sensor=water|rain
 * Gói tin NGUYÊN GỐC của từng ESP32 (bản 4.0), trước khi máy chủ ghép thành 1 dòng / 5 phút.
 * Dùng để kiểm tra từng con ESP32 có gửi đều, có trễ hay mất gói không.
 */
export const getSensorSamples: RequestHandler = async (request, response) => {
  const nodeId = String(request.params.nodeId);
  const limit = Math.round(readQueryNumber(request.query.limit, 'limit', { min: 1, max: 1000, fallback: 200 }));
  const sensorText = request.query.sensor;
  if (sensorText !== undefined && sensorText !== '' && sensorText !== 'water' && sensorText !== 'rain') {
    throw new HttpError(400, 'Tham số sensor phải là water hoặc rain');
  }
  const sensor = sensorText === 'water' || sensorText === 'rain' ? sensorText : null;
  const samples = await listSensorSamples(nodeId, sensor, limit);
  response.json({ nodeId, sensor, samples: samples.map(toSensorSampleDto) });
};
