import { useEffect, useRef } from "react";
import type { FullscreenDialogProps } from "./FullscreenDialog";

export function FullscreenDialog({ visible, onClose, label, children, transparent }: FullscreenDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !visible) return;
    if (!node.open) node.showModal();
    return () => { if (node.open) node.close(); };
  }, [visible]);

  return <dialog ref={ref} aria-label={label} onCancel={(event) => {
    event.preventDefault();
    onClose();
  }} style={{
    display: visible ? "flex" : "none",
    position: "fixed", inset: 0, width: "100%", height: "100%", maxWidth: "none", maxHeight: "none",
    padding: 0, border: 0, margin: 0, overflow: "hidden", background: transparent ? "transparent" : undefined,
  }}>{visible ? children : null}</dialog>;
}
