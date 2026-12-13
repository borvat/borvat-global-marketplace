/** Browser-local test storage for the isolated shop. Never a server, WMS or Accounting store. */
export type ShopStorage = { read(): string | null; write(value: string): void; clear(): void };
export const TEST_STORAGE_KEY = "borvat.isolated-test-shop.v1";

export function browserTestStorage(connected = false): ShopStorage | null {
  const key = connected ? "borvat.connected-test-shop.v2" : TEST_STORAGE_KEY;
  try {
    const store = window.localStorage;
    return {
      read: () => store.getItem(key),
      write: (value) => store.setItem(key, value),
      clear: () => store.removeItem(key),
    };
  } catch {
    return null;
  }
}

export function memoryTestStorage(
  initial: string | null = null,
): ShopStorage & { value: string | null } {
  const box = {
    value: initial,
    read: () => box.value,
    write: (value: string) => {
      box.value = value;
    },
    clear: () => {
      box.value = null;
    },
  };
  return box;
}
