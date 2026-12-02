import type { ReactNode } from "react";
import { Modal } from "react-native";

export type FullscreenDialogProps = {
  visible: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
};

export function FullscreenDialog({ visible, onClose, children }: FullscreenDialogProps) {
  return <Modal visible={visible} onRequestClose={onClose} animationType="fade">{children}</Modal>;
}
