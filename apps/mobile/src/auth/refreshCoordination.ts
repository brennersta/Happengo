/** Native refresh coordination is process-local in the token manager. */
export function withRefreshLock<T>(work: () => Promise<T>): Promise<T> {
  return work();
}

export function observeRefreshToken(_listener: (cleared: boolean) => void) {}
