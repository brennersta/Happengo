export function samePlacePages<T extends { id: string }>(events: readonly T[], first: T): T[] {
  return [first, ...events.filter(({ id }) => id !== first.id)];
}

export function samePlaceDotWindow(count: number, current: number) {
  const length = Math.min(5, count);
  const start = Math.max(0, Math.min(current - 2, count - length));
  return Array.from({ length }, (_, offset) => {
    const index = start + offset;
    return {
      index,
      small: index !== current && ((offset === 0 && start > 0) || (offset === length - 1 && start + length < count)),
    };
  });
}
