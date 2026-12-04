import { closeOnBackdrop, dropFocus } from './game-dialogs.js?v=mountain-river-1';
import { railwayTripDetails } from './railway-ride.js?v=mountain-river-1';

export function createStationTravel(dialog, plan, stateName, { onBoard, onClose }) {
  const form = dialog.querySelector('form');
  const choices = dialog.querySelector('#station-destinations');
  const submit = dialog.querySelector('#station-board');
  let origin, destinations, radios, padDirection = 0;
  form.addEventListener('submit', event => {
    event.preventDefault();
    const destination = destinations?.find(station => station.id === form.elements.destination.value);
    if (!dialog.open || !destination || !onBoard(origin, destination)) return;
    dialog.close();
  });
  dialog.querySelector('#station-travel-close').addEventListener('click', () => dialog.close());
  closeOnBackdrop(dialog);
  dialog.addEventListener('close', () => {
    origin = null;
    onClose();
    dropFocus();
  });

  return {
    get open() { return dialog.open; },
    show(station) {
      if (!plan || dialog.open) return false;
      origin = station;
      dialog.querySelector('h2').textContent = origin.name;
      destinations = plan.stations.filter(other => other !== origin);
      const trips = destinations.map(destination => ({ destination, ...railwayTripDetails(plan, origin, destination) }))
        .sort((a, b) => a.distance - b.distance);
      for (const row of choices.querySelectorAll('label')) row.remove();
      radios = trips.map(({ destination, distance, seconds, stops }, i) => {
        const label = document.createElement('label');
        label.className = 'station-option';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'destination';
        radio.value = destination.id;
        radio.checked = i === 0;
        const details = document.createElement('span');
        const name = document.createElement('strong');
        name.textContent = destination.name;
        const summary = document.createElement('small');
        summary.textContent = [
          stateName(destination.stateId), `${(distance / 1000).toFixed(1)} km`,
          `About ${Math.max(1, Math.ceil(seconds / 60))} min`, stops ? `${stops} stop${stops === 1 ? '' : 's'} en route` : 'Direct',
        ].filter(Boolean).join(' · ');
        details.append(name, summary);
        label.append(radio, details);
        choices.append(label);
        return radio;
      });
      submit.disabled = !radios.length;
      padDirection = 0;
      dialog.showModal();
      radios[0]?.focus();
      return true;
    },
    close() { if (dialog.open) dialog.close(); },
    gamepad(pad) {
      const direction = Math.abs(pad.moveZ) > 0.5 ? Math.sign(pad.moveZ) : 0;
      if (direction && direction !== padDirection) {
        const index = radios.findIndex(radio => radio.checked);
        const radio = radios[Math.max(0, Math.min(radios.length - 1, index + direction))];
        if (radio) { radio.checked = true; radio.focus(); }
      }
      padDirection = direction;
      if (pad.mapCenter) form.requestSubmit();
    },
  };
}
