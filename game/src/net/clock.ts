/** The host's clock as seen from here, from timed round trips. */
export class ClockSync {
  private trips: { rtt: number; offset: number }[] = [];
  private offset = 0;
  private known = false;

  /** A rough first value, from the welcome message. */
  seed(host: number, local: number): void {
    this.trips = [];
    this.offset = host - local;
    this.known = false;
  }

  /** `sent` and `received` are local ms; `host` is the host's time in between. */
  sample(sent: number, host: number, received: number): void {
    const rtt = received - sent;
    if (!(rtt >= 0 && rtt < 10_000)) return;
    this.trips.push({ rtt, offset: host - (sent + received) / 2 });
    if (this.trips.length > 12) this.trips.shift();
    // The quickest trip was the least delayed, so its guess is the best one.
    const best = this.trips.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
    const off = best - this.offset;
    this.offset = this.known && Math.abs(off) < 100 ? this.offset + off * 0.2 : best;
    this.known = true;
  }

  now(local: number): number {
    return local + this.offset;
  }
}
