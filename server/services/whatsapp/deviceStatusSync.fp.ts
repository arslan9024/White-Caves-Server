// server/services/whatsapp/deviceStatusSync.fp.ts (< 350 lines | AEG-042, AEG-046)
import fs from 'node:fs';
import path from 'node:path';

export interface DeviceStatusRecord {
  readonly phoneNumber: string;
  readonly deviceLinked: boolean;
  readonly linkedAt: string;
  readonly sessionId: string;
}

/**
 * Atomically writes `deviceLinked: true` to `data/device-status/<digits>.json`
 * via temp-file + rename so concurrent readers never observe partial JSON.
 */
export function writeAtomicDeviceStatus(
  digits: string,
  sessionId: string,
  baseDir: string = path.resolve(process.cwd(), 'data', 'device-status'),
): string {
  const cleanDigits = digits.replace(/\D/g, '');
  if (!cleanDigits) {
    throw new Error('Cannot write device status without phone digits');
  }
  fs.mkdirSync(baseDir, { recursive: true });
  const targetPath = path.join(baseDir, `${cleanDigits}.json`);
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  const payload: DeviceStatusRecord = {
    phoneNumber: cleanDigits,
    deviceLinked: true,
    linkedAt: new Date().toISOString(),
    sessionId,
  };
  fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, targetPath);
  return targetPath;
}
