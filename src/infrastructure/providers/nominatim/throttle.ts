/** Ejecuta las tareas de una en una, separando sus inicios al menos `minIntervalMs`. */
export class Throttle {
  private tail: Promise<unknown> = Promise.resolve();
  private queued = 0;
  private nextStart = 0;

  constructor(
    private readonly minIntervalMs: number,
    private readonly maxQueued: number,
  ) {}

  get isFull(): boolean {
    return this.queued >= this.maxQueued;
  }

  /** `task` recibe `markStart`, que debe llamar justo antes de consumir el recurso limitado. */
  run<T>(task: (markStart: () => Promise<void>) => Promise<T>): Promise<T> {
    this.queued += 1;
    const markStart = async () => {
      const wait = this.nextStart - performance.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.nextStart = performance.now() + this.minIntervalMs;
    };
    const result = this.tail
      .then(() => task(markStart))
      .finally(() => {
        this.queued -= 1;
      });
    this.tail = result.catch(() => undefined);
    return result;
  }
}
