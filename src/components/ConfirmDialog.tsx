import type { ReactNode } from "react";
import { OverlayPanel } from "./OverlayPanel";
import { usePanelClose } from "../hooks/usePanelClose";
import { Button } from "./Button";
import "./ConfirmDialog.css";

interface ConfirmDialogProps {
   isOpen: boolean;
   title: string;
   detail: string;
   children?: ReactNode;
   confirmLabel?: string;
   cancelLabel?: string;
   variant?: "default" | "danger";
   isConfirming?: boolean;
   onCancel: () => void;
   /** Without it, the dialog only tells something. */
   onConfirm?: () => void;
}

export function ConfirmDialog({
   isOpen,
   title,
   detail,
   children,
   confirmLabel,
   cancelLabel = "Cancel",
   variant = "default",
   isConfirming = false,
   onCancel,
   onConfirm,
}: ConfirmDialogProps) {
   // Every close path, including a hardware back, plays the same closing animation the other
   // panels use before the parent state clears.
   const { isClosing, close: closePanel } = usePanelClose(isOpen, onCancel);

   if (!isOpen && !isClosing) {
      return null;
   }

   return (
      <OverlayPanel
         className="confirm-dialog"
         closeLabel={cancelLabel}
         labelledBy="confirm-dialog-title"
         dialogRole="alertdialog"
         isClosing={isClosing}
         onClose={closePanel}
      >
         <h2 id="confirm-dialog-title">{title}</h2>
         <p>{detail}</p>
         {children}
         <div className="confirm-dialog__actions">
            <Button disabled={isConfirming} onClick={closePanel}>
               {cancelLabel}
            </Button>
            {onConfirm ? (
               <Button variant={variant === "danger" ? "danger" : "primary"} disabled={isConfirming} onClick={onConfirm}>
                  {isConfirming ? "Working..." : confirmLabel}
               </Button>
            ) : null}
         </div>
      </OverlayPanel>
   );
}
