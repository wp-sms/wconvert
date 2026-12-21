import type { ReactNode, RefObject } from 'react';
import { __ } from '@wordpress/i18n';
import { Button } from '../components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';

/**
 * A consequential decision. **Red only for delete and remove** (ADR 0131):
 * a caller that destroys something passes `variant="destructive"`, and every
 * other confirm — publish, resume, pause, send again, a path change — keeps the
 * primary button, because a red Publish told the merchant it would break
 * something.
 *
 * **Nothing in this admin confirmed anything** until ADR 0039 — no `confirm(`,
 * no dialog, no "are you sure" anywhere in `resources/admin/src/`. That included
 * the retention radio, where one click schedules cron deletion of every [[Lead]]
 * older than 90 days, and the Delete beside Publish on the Optin list, which are
 * two buttons the same size in the same row.
 *
 * **It is CONTROLLED, and that is not a style preference.** The obvious shape is
 * a trigger inside the component that opens it — but the Optin list's Delete
 * lives inside a `DropdownMenu`, and a menu closes on select and unmounts
 * everything under it, taking the dialog with it before it can open. Hoisting
 * the open state to the row is the fix, and a controlled dialog is what makes
 * that expressible.
 *
 * **The confirm button names the outcome**, never "OK" — a merchant reading
 * "Delete Welcome discount" on the button has been told what pressing it does
 * without having to have read the sentence above it. The safe way out is the
 * cancel, and it is the one focus lands on.
 *
 * Radix supplies the focus trap, Esc-to-close and the ARIA (ADR 0036). What is
 * left is the words, and the words are the part that matters.
 *
 * **`returnFocusTo` is the one thing Radix cannot supply here**, and it was
 * found in a browser rather than reasoned about: a triggerless dialog has
 * nothing to restore focus to, so closing either of this admin's confirms left
 * the caret on `<body>` and a keyboard merchant back at the top of the
 * document. Radix restores to the `AlertDialogTrigger` it rendered, and this
 * component deliberately has none — the Optin list's Delete lives inside a
 * `DropdownMenu`, which unmounts a trigger under it before it can open. So the
 * caller names the control that opened it, and this puts the caret back.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  variant = 'default',
  confirmDisabled = false,
  keepOpenOnConfirm = false,
  cancelLabel,
  onConfirm,
  secondaryLabel,
  secondaryVariant = 'outline',
  secondaryDisabled = false,
  onSecondary,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  variant?: 'default' | 'destructive';
  confirmDisabled?: boolean;
  /** Keep the dialog controlled-open when Confirm starts async work that will close it on completion. */
  keepOpenOnConfirm?: boolean;
  cancelLabel?: string;
  onConfirm: () => void;
  secondaryLabel?: string;
  secondaryVariant?: 'default' | 'outline' | 'destructive';
  secondaryDisabled?: boolean;
  onSecondary?: () => void;
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          const node = returnFocusTo?.current;

          if (node !== null && node !== undefined) {
            event.preventDefault();
            node.focus();
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={confirmDisabled && secondaryDisabled}>{cancelLabel ?? __('Cancel', 'wconvert')}</AlertDialogCancel>
          {secondaryLabel && onSecondary && (
            <Button type="button" variant={secondaryVariant} disabled={secondaryDisabled} onClick={onSecondary}>
              {secondaryLabel}
            </Button>
          )}
          <AlertDialogAction
            variant={variant}
            disabled={confirmDisabled}
            onClick={(event) => {
              if (keepOpenOnConfirm) event.preventDefault();
              onConfirm();
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
