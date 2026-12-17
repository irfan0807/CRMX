/** Runs bcrypt off the main thread. Started by password.ts. */
import { parentPort } from 'worker_threads';
import bcrypt from 'bcryptjs';

parentPort!.on('message', async (msg: { id: number; op: 'hash' | 'compare'; a: string; b: string | number }) => {
  try {
    const result = msg.op === 'hash'
      ? await bcrypt.hash(msg.a, Number(msg.b))
      : await bcrypt.compare(msg.a, String(msg.b));
    parentPort!.postMessage({ id: msg.id, result });
  } catch (e: any) {
    parentPort!.postMessage({ id: msg.id, error: e?.message || String(e) });
  }
});
