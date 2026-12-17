import { useEffect, type RefObject } from 'react';
import { redo, undo, type History } from './structure/history';
import type { DraftSnapshot } from './structure/draftEditLabel';
import { typesInto } from './builderHelpers';

/**
 * Unsaved-changes `beforeunload` warning and editor keyboard shortcuts
 * (Cmd/Ctrl+S to save, Cmd/Ctrl+Z and Ctrl+Y to undo/redo).
 */
export function useBuilderKeyboard({
  dirty,
  busy,
  saveRef,
  stepping,
}: {
  readonly dirty: boolean;
  readonly busy: boolean;
  readonly saveRef: RefObject<() => Promise<void>>;
  readonly stepping: (move: (held: History<DraftSnapshot>) => History<DraftSnapshot>) => () => void;
}) {
  useEffect(() => {
    if (!dirty) {
      return;
    }

    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // The wording is the browser's and has been for years; what this does is
      // opt in to being asked at all.
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 's') {
        if (event.target instanceof HTMLElement && event.target.closest('[role="dialog"], [role="alertdialog"]')) {
          return;
        }
        event.preventDefault();
        if (dirty && !busy) {
          void saveRef.current();
        }
        return;
      }

      if (key !== 'z' && !(key === 'y' && event.ctrlKey && !event.metaKey)) {
        return;
      }

      if (typesInto(event.target) || (event.target instanceof HTMLElement && event.target.closest('[role="dialog"], [role="alertdialog"]'))) {
        return;
      }

      event.preventDefault();
      stepping(key === 'y' || event.shiftKey ? redo : undo)();
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepping, dirty, busy, saveRef]);
}
