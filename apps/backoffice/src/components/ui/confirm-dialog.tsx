"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { ConfirmMessage } from "@/lib/confirm-messages";

/**
 * Confirmation before a consequential case action (confirm-consequential-actions design D1).
 * A native modal <dialog>: focus trap, inert background and Escape come from the browser.
 * Render it as a sibling of the action form, never inside it: both buttons are type="button",
 * so neither can submit the form by itself. Focus starts on Cancel.
 */
export function ConfirmDialog({ message, onConfirm, onCancel }: {
  /** The dialog is open while a message is given. */
  message: ConfirmMessage | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (message && !dialog.open) {
      dialog.showModal();
    } else if (!message && dialog.open) {
      dialog.close();
    }
  }, [message]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      // Escape: stop the browser closing it behind React's back, and cancel through state.
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(28rem,calc(100vw-32px))] rounded-[var(--radius-card,16px)] border border-lavender bg-white p-0 text-ink-900 shadow-xl backdrop:bg-ink-900/40"
    >
      {message && (
        <div className="space-y-4 p-5">
          <h2 id={titleId} className="text-base font-semibold">{message.title}</h2>
          <p id={bodyId} className="text-sm text-slate-700">{message.body}</p>
          <div className="flex flex-wrap justify-end gap-2">
            {/* showModal() focuses the autofocus element: Cancel, so a stray Enter sends nothing. */}
            <Button type="button" variant="secondary" autoFocus onClick={onCancel}>Cancel</Button>
            <Button type="button" variant={message.tone === "danger" ? "danger" : "primary"} onClick={onConfirm}>Confirm</Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
