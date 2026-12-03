// Shared behaviour for the full-screen dialogs (map and menu) and the buttons over the game.

const outside = (dialog, event) => {
  const box = dialog.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
};

// Close a modal dialog when a press starts and ends outside it, on the backdrop. A drag that
// starts inside (panning the map) and ends outside does not count.
export function closeOnBackdrop(dialog, close = () => dialog.close()) {
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', event => {
    pressedOutside = event.target === dialog && outside(dialog, event);
  });
  dialog.addEventListener('click', event => {
    if (pressedOutside && event.target === dialog && outside(dialog, event)) close();
    pressedOutside = false;
  });
}

// Take focus off whatever control holds it, so keys such as Space go to the game rather than
// pressing that control again.
export function dropFocus() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) active.blur();
}

// Buttons over the game lose focus once clicked with a mouse or finger (a keyboard click has
// detail 0 and keeps it). Controls inside an open dialog keep theirs.
export function releaseClickedButtons(root = document) {
  root.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button || event.detail === 0 || button.closest('dialog[open]')) return;
    if (document.activeElement === button) button.blur();
  });
}
