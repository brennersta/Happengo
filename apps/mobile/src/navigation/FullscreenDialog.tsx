import type { ReactNode } from "react";
import { Modal } from "react-native";

export type FullscreenDialogProps = {
  visible: boolean;
  onClose: () => void;
  label: string;
  transparent?: boolean;
  children: ReactNode;
};

export function FullscreenDialog({ visible, onClose, children, transparent }: FullscreenDialogProps) {
  return <Modal visible={visible} onRequestClose={onClose} transparent={transparent} animationType="fade">{children}</Modal>;
}
