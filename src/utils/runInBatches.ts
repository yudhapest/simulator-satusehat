/** Menjalankan `run` untuk semua item, paling banyak `size` sekaligus, supaya server tidak dibanjiri. */
export async function runInBatches<T, R>(
  items: T[],
  size: number,
  run: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(...(await Promise.all(items.slice(start, start + size).map(run))));
  }
  return results;
}
