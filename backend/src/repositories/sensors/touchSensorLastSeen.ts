import { db } from '../../db/sharedDatabase.js';

/** Ghi "lần cuối nhận gói tin" của trạm và của riêng ESP32 vừa gửi (water / rain). */
export async function touchSensorLastSeen(nodeId: string, sensor: 'water' | 'rain', receivedAt: Date) {
  const column = sensor === 'water' ? 'last_water_at' : 'last_rain_at';
  await db().query(
    `UPDATE nodes
     SET last_message_at = GREATEST(COALESCE(last_message_at, $2), $2),
         ${column} = GREATEST(COALESCE(${column}, $2), $2)
     WHERE id = $1`,
    [nodeId, receivedAt],
  );
}
