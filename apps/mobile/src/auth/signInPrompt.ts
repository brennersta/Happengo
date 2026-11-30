let open = false;
const listeners = new Set<() => void>();

export const signInPrompt = {
  getSnapshot: () => open,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    for (const listener of listeners) listener();
  },
};
