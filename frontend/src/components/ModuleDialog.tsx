import { ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * The window a lesson opens in.
 *
 * Long lessons must scroll INSIDE the window: the window is capped at 90% of the screen height
 * and only its content area scrolls, so the title bar and the close button stay in view. (The first version had
 * overflow-hidden and no height cap, which cut off everything below the fold with no way to
 * scroll.) Escape and a click on the dark backdrop close it, the page behind stops scrolling
 * while it is open, and focus moves into it.
 *
 * It is rendered in a portal on document.body. Inline, it was a child of the page's
 * `space-y-8` container, which puts a 32px top margin on every sibling after the first,
 * and a fixed element honours margins: the dim overlay started 32px too low and the dialog
 * sat off-centre. Outside the page layout no parent rule can move it.
 */
const ModuleDialog = ({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-card outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <h2 className="text-xl font-semibold text-foreground">{title}</h2>
          <button
            type="button"
            aria-label="Close lesson"
            className="shrink-0 rounded-full bg-muted p-2 text-foreground transition hover:bg-muted"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div
          data-testid="dialog-scroll-area"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-6"
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ModuleDialog;
