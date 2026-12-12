import { regionAtWorld } from '../shared/terrain.js?v=roadside-28';
import { clockLabel, hourOfDay } from '../shared/world-time.js?v=roadside-28';

const $ = id => document.getElementById(id);

export function photoLink(url, hour) {
  // Replay the camera itself, even for a shot taken behind the walker.
  for (const key of ['drive', 'mode', 'gun', 'bench', 'suite', 'party', 'join']) url.searchParams.delete(key);
  url.searchParams.set('hour', hourOfDay(hour));
  url.searchParams.set('paused', '1');
  return url.href;
}

export function photoPlace({ x, y, z, yaw, pitch }, ground, seed, build, options) {
  const { u, v } = regionAtWorld(x, z, seed);
  const degrees = (Math.round(-yaw * 180 / Math.PI) % 360 + 360) % 360;
  const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
  const height = ground == null ? '' : ' (' + (y - ground).toFixed(1) + ' m above ground)';
  return `${clockLabel(options.hour)} · ${compass} ${degrees}° · x ${x.toFixed(1)} · z ${z.toFixed(1)} · y ${y.toFixed(1)}${height} · ` +
    `yaw ${yaw.toFixed(3)} · pitch ${pitch.toFixed(3)} · cell ${Math.floor(u)}, ${Math.floor(v)} · ` +
    `terrain ${options.distance} m · seed ${seed} · ${build}`;
}

export function setupPhoto({ canvas, view, seed, build, options, clock, viewLink, suspend, resume }) {
  const dialog = $('photo');
  const controls = $('photo-controls');
  const image = $('photo-image');
  const save = $('photo-save');
  const status = $('photo-status');
  const fallback = $('photo-link');
  let pending = false, link, imageURL, shot;

  $('enter-photo').onclick = () => {
    $('menu').open = false;
    pending = true;
  };
  $('photo-hide').onclick = () => {
    controls.hidden = true;
    dialog.focus();
  };
  dialog.onclick = event => {
    if (event.target !== dialog || !controls.hidden) return;
    controls.hidden = false;
    $('photo-resume').focus();
  };
  dialog.onkeydown = event => {
    if (controls.hidden && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      controls.hidden = false;
      $('photo-resume').focus();
    }
  };
  $('photo-copy').onclick = async () => {
    const current = shot;
    try {
      await navigator.clipboard.writeText(link);
      if (current === shot) status.textContent = 'Link copied';
    } catch {
      if (current !== shot) return;
      fallback.value = link;
      fallback.hidden = false;
      fallback.select();
      status.textContent = 'Select and copy the link';
    }
  };
  $('photo-resume').onclick = () => dialog.close();
  dialog.onclose = () => {
    shot = null;
    image.removeAttribute('src');
    save.removeAttribute('href');
    if (imageURL) URL.revokeObjectURL(imageURL);
    imageURL = null;
    clock.at = performance.now();
    resume();
    canvas.focus({ preventScroll: true });
  };

  // Read the WebGPU canvas immediately after submission, before it presents.
  // The PNG doubles as a still that keeps its aspect ratio on rotation.
  function afterRender(ground) {
    if (!pending) return;
    pending = false;
    const current = shot = {};
    clock.start = options.hour;
    link = photoLink(viewLink(), options.hour);
    $('photo-place').textContent = photoPlace(view, ground, seed, build, options);
    controls.hidden = false;
    fallback.hidden = save.hidden = true;
    status.textContent = 'Preparing PNG…';
    suspend();
    dialog.showModal();
    canvas.toBlob(blob => {
      if (current !== shot) return;
      if (!blob) {
        status.textContent = 'PNG unavailable. You can still copy the view link.';
        return;
      }
      imageURL = URL.createObjectURL(blob);
      image.src = save.href = imageURL;
      save.download = `mosaic-${seed}-${Math.round(view.x)}-${Math.round(view.z)}.png`;
      save.hidden = false;
      status.textContent = '';
    });
  }
  return { dialog, afterRender };
}
