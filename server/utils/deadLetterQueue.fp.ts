export interface DeadLetterItem<T = unknown> {
  id: string;
  payload: T;
  error: string;
  failedAt: string;
  attempts: number;
}

export class DeadLetterQueue<T = unknown> {
  private readonly items: DeadLetterItem<T>[] = [];

  enqueue(id: string, payload: T, error: string, attempts = 1): DeadLetterItem<T> {
    const item: DeadLetterItem<T> = {
      id,
      payload,
      error,
      failedAt: new Date().toISOString(),
      attempts,
    };
    this.items.push(item);
    return item;
  }

  list(): DeadLetterItem<T>[] {
    return [...this.items];
  }

  drain(): DeadLetterItem<T>[] {
    return this.items.splice(0, this.items.length);
  }
}
