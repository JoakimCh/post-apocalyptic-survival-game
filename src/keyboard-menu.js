import { KEY_ACTIONS, RESERVED_KEYS, SLOTS_PER_ACTION, keyLabel } from './key-bindings.js?v=rail-route-4';

// The menu's Keyboard tab: every action the keyboard drives, with two keys each. Click a key and
// press the one wanted; Escape cancels and Backspace empties the slot. A key already used
// elsewhere moves to the new action, and the tab says where it came from.
export function createKeyboardMenu({ panel, keys, isVisible }) {
  const list = panel.querySelector('#key-slots');
  const status = panel.querySelector('#key-status');
  const reset = panel.querySelector('#key-reset');
  const buttons = new Map();
  let group = null;
  for (const action of KEY_ACTIONS) {
    if (action.group !== group) {
      group = action.group;
      const heading = document.createElement('tr');
      heading.className = 'key-group';
      heading.innerHTML = `<th scope="rowgroup" colspan="${SLOTS_PER_ACTION + 1}">${group}</th>`;
      list.append(heading);
    }
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = action.name;
    row.append(name);
    const slots = [];
    for (let slot = 0; slot < SLOTS_PER_ACTION; slot++) {
      const cell = document.createElement('td');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'photo-button key-button';
      button.addEventListener('click', () => begin(action, slot));
      cell.append(button);
      row.append(cell);
      slots.push(button);
    }
    buttons.set(action.id, slots);
    list.append(row);
  }

  // The slot waiting for a key, if any.
  let waiting = null;
  function render() {
    for (const action of KEY_ACTIONS) {
      const codes = keys.keys(action.id);
      buttons.get(action.id).forEach((button, slot) => {
        const active = waiting?.action === action && waiting.slot === slot;
        button.textContent = active ? 'Press a key…' : keyLabel(codes[slot]);
        button.classList.toggle('key-waiting', active);
        button.setAttribute('aria-label', `${action.name}, key ${slot + 1}: ${active ? 'waiting for a key' : keyLabel(codes[slot])}`);
      });
    }
  }
  function begin(action, slot) {
    waiting = { action, slot };
    status.textContent = `Press a key for “${action.name}”. Escape cancels, Backspace clears.`;
    render();
  }
  function finish(message = '') {
    waiting = null;
    status.textContent = message;
    render();
  }
  // Read the key before anything else does, so the menu and the game ignore it.
  addEventListener('keydown', event => {
    if (!waiting) return;
    // The menu closed or the tab changed while waiting: the key belongs to the game again.
    if (!isVisible()) return finish();
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    const { action, slot } = waiting;
    if (event.code === 'Escape') return finish();
    if (event.code === 'Backspace') {
      keys.clear(action.id, slot);
      return finish(`Cleared key ${slot + 1} of “${action.name}”.`);
    }
    if (RESERVED_KEYS.has(event.code)) return finish(`${keyLabel(event.code)} is kept for menus.`);
    const before = keys.action(event.code);
    keys.assign(action.id, slot, event.code);
    const from = before && before !== action.id ? KEY_ACTIONS.find(other => other.id === before) : null;
    finish(from ? `${keyLabel(event.code)} moved here from “${from.name}”.` : '');
  }, { capture: true });
  reset.addEventListener('click', () => {
    keys.reset();
    finish('All keys are back to the defaults.');
  });
  keys.onChange(render);
  render();
}
