/* Bellekte istek sınırı (tek süreç, tek kullanıcı): anahtar başına dakikalık pencere. */

const WINDOW_MS = 60_000;

export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    /** Haritanın büyüyebileceği en çok kayıt; dolunca en eski pencere atılır. */
    private readonly maxKeys: number
  ) {}

  /** İsteği sayar. İzin varsa null, sınır aşıldıysa beklenecek saniye döner. */
  hit(key: string, now = Date.now()): number | null {
    let w = this.windows.get(key);
    // Saat geri sıçrarsa (Pi'de saat pili yok) eski pencere kilitli kalmasın.
    if (!w || now - w.start >= WINDOW_MS || now < w.start) {
      this.windows.delete(key); // yeniden eklenince sıranın sonuna geçer
      if (this.windows.size >= this.maxKeys) {
        this.windows.delete(this.windows.keys().next().value!);
      }
      w = { start: now, count: 0 };
      this.windows.set(key, w);
    }
    if (w.count >= this.limit) return Math.ceil((w.start + WINDOW_MS - now) / 1000);
    w.count++;
    return null;
  }

  get size(): number {
    return this.windows.size;
  }
}
