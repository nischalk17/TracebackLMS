import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import ModuleDialog from './ModuleDialog';

const setup = (onClose = vi.fn()) => {
  render(
    <ModuleDialog title="Hash tables" onClose={onClose}>
      <p>Lesson body</p>
    </ModuleDialog>
  );
  return onClose;
};

describe('ModuleDialog', () => {
  it('is an accessible modal dialog with the lesson title, and takes focus', () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Hash tables' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('heading', { name: 'Hash tables' })).toBeInTheDocument();
    expect(screen.getByText('Lesson body')).toBeInTheDocument();
    expect(dialog).toHaveFocus();
  });

  it('keeps long lessons scrollable: the window is height-capped and only its content scrolls', () => {
    // jsdom does not lay out or scroll, so this guards the classes that make scrolling work
    // (a real browser check lives in the manual test checklist). The original bug was
    // overflow-hidden with no height cap, which clipped long lessons.
    setup();
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('max-h-[90vh]');
    expect(dialog.className).toContain('overflow-hidden');
    const area = screen.getByTestId('dialog-scroll-area');
    expect(area.className).toContain('overflow-y-auto');
    expect(area.className).toContain('min-h-0');
    expect(area).toContainElement(screen.getByText('Lesson body'));
    // the close button is outside the scrolling area, so it stays visible
    expect(area).not.toContainElement(screen.getByRole('button', { name: 'Close lesson' }));
  });

  it('closes with the button, with Escape and with a click on the backdrop, but not on a click inside', async () => {
    const onClose = setup();
    await userEvent.click(screen.getByText('Lesson body'));
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Close lesson' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);

    // the backdrop is the dialog's parent
    await userEvent.click(screen.getByRole('dialog').parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('stops the page behind from scrolling while open and restores it afterwards', () => {
    document.body.style.overflow = 'auto';
    const { unmount } = render(
      <ModuleDialog title="t" onClose={() => undefined}>
        x
      </ModuleDialog>
    );
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });

  it('is rendered on document.body, so a parent\'s layout rules cannot shift it', () => {
    // Regression: inline, the overlay sat inside a Tailwind `space-y-8` container, which gave it
    // a 32px top margin, so the dim layer started 32px below the top of the screen.
    const { container } = render(
      <div className="space-y-8">
        <p>first</p>
        <ModuleDialog title="t" onClose={() => undefined}>
          x
        </ModuleDialog>
      </div>
    );
    const overlay = screen.getByRole('dialog').parentElement as HTMLElement;
    expect(overlay.parentElement).toBe(document.body);
    expect(container.contains(overlay)).toBe(false);
    expect(overlay.className).toContain('inset-0');
  });

  it('stops listening for Escape after it closes', async () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <ModuleDialog title="t" onClose={onClose}>
        x
      </ModuleDialog>
    );
    unmount();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });
});
