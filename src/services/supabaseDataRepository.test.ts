import { describe, expect, it } from 'vitest';
import { createSerialQueue, fetchAllPages } from './supabaseDataRepository';

describe('fetchAllPages', () => {
  it('fetches multiple pages until a short page is returned', async () => {
    const dataset = Array.from({ length: 5 }, (_, i) => ({ id: i + 1 }));
    const ranges: Array<[number, number]> = [];

    const result = await fetchAllPages(async (from, to) => {
      ranges.push([from, to]);
      return { data: dataset.slice(from, to + 1), error: null };
    }, 2);

    expect(result).toEqual(dataset);
    expect(ranges).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
  });

  it('throws when a page returns an error', async () => {
    await expect(
      fetchAllPages(async () => ({ data: null, error: { message: 'boom' } }), 2)
    ).rejects.toThrow('boom');
  });

  it('stops cleanly when a page returns an exact empty array after a full page', async () => {
    const dataset = [{ id: 1 }, { id: 2 }];
    const ranges: Array<[number, number]> = [];

    const result = await fetchAllPages(async (from, to) => {
      ranges.push([from, to]);
      return { data: dataset.slice(from, to + 1), error: null };
    }, 2);

    expect(result).toEqual(dataset);
    expect(ranges).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });
});

describe('createSerialQueue', () => {
  it('runs enqueued tasks strictly sequentially in FIFO order', async () => {
    const queue = createSerialQueue();
    const order: string[] = [];

    const p1 = queue.enqueue(async () => {
      order.push('start-1');
      await new Promise((r) => setTimeout(r, 20));
      order.push('end-1');
      return 1;
    });
    const p2 = queue.enqueue(async () => {
      order.push('start-2');
      order.push('end-2');
      return 2;
    });

    await expect(Promise.all([p1, p2])).resolves.toEqual([1, 2]);
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'end-2']);
  });

  it('continues processing subsequent tasks after a rejection', async () => {
    const queue = createSerialQueue();

    const p1 = queue.enqueue(async () => {
      throw new Error('fail-1');
    });
    const p2 = queue.enqueue(async () => 'ok-2');

    await expect(p1).rejects.toThrow('fail-1');
    await expect(p2).resolves.toBe('ok-2');
  });
});
