import { PREDICTION_HORIZON_MIN } from '../config/modelRules.js';
import { findLatestNodeModel } from '../repositories/models/findLatestNodeModel.js';
import { predictWithCoefficients } from '../training/predictWithCoefficients.js';
import { toCoefficientVector } from '../training/toCoefficientVector.js';

/** Đầu vào công thức, đúng đơn vị lúc học: H (mm), V (mm/5 phút), R (mm/5 phút), S (m). */
export interface ForecastInputs {
  hMm: number;
  vMm5min: number;
  rainMm: number;
  tideM: number;
}

export interface Forecast {
  depthCm: number;
  horizonMinutes: number;
  modelVersion: number;
}

/**
 * MÁY CHỦ DỰ BÁO độ ngập 5 phút tới bằng công thức mới nhất của trạm:
 *   Ĥ(t+5) = a0 + aH·H + aV·V + aR·R + aS·S
 * Trạm chưa có công thức (chưa đủ dữ liệu để học lần đầu) → null: không đoán bừa.
 */
export async function forecastDepth(nodeId: string, inputs: ForecastInputs): Promise<Forecast | null> {
  const model = await findLatestNodeModel(nodeId);
  const coefficients = toCoefficientVector(model);
  if (!model || !coefficients) return null;
  const mm = predictWithCoefficients(coefficients, {
    measuredAt: new Date(),
    features: [inputs.hMm, inputs.vMm5min, inputs.rainMm, inputs.tideM],
    target: Number.NaN,
  });
  if (!Number.isFinite(mm)) return null;
  return { depthCm: Math.round(mm) / 10, horizonMinutes: PREDICTION_HORIZON_MIN, modelVersion: model.version };
}
