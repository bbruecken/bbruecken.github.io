/** Packs a recording and writes its report away from the ride, so it never hitches. */
import './same-math.ts';
import { createTestTrack } from '../sim/ground.ts';
import { analyse } from './analyse.ts';
import { compactReport } from './compact.ts';
import { gzip, parseSession } from './record.ts';

export interface Job { id: number; text: string }
export interface Done { id: number; blob: Blob; report: string }

export async function work({ id, text }: Job): Promise<Done> {
  const blob = await gzip(text);
  let report: string;
  try {
    report = compactReport(analyse(parseSession(text).session, createTestTrack()));
  } catch (e) {
    report = `The report could not be made: ${e instanceof Error ? e.message : String(e)}. The recording beside it is complete.\n`;
  }
  return { id, blob, report };
}

// Only when running as a worker; tests import `work` directly.
if (typeof document === 'undefined' && typeof self !== 'undefined')
  self.onmessage = (e: MessageEvent<Job>) => void work(e.data).then((done) => self.postMessage(done));
