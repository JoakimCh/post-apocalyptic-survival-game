// Track streaming milestones for the capture tool independently of HUD refreshes.
function recordTimeline(now, stream, plan, horizonReady) {
  // When this view's coverage, refinement and horizon were first complete, in seconds since the
  // page started or the last captureMove (the capture tool reports them).
  const timeline = window.captureTimeline ??= { since: now };
  const seconds = (now - timeline.since) / 1000;
  if (plan.gaps === 0) timeline.covered ??= seconds;
  if (plan.gaps === 0 && !plan.refinements) timeline.refined ??= seconds;
  if (horizonReady) timeline.horizon ??= seconds;
  timeline.peakRefinements = Math.max(timeline.peakRefinements ?? 0, plan.refinements);
  timeline.built ??= stream.built ?? 0;
  const tiles = (stream.built ?? 0) - timeline.built;
  timeline.buildMs ??= stream.buildMs ?? 0;
  timeline.roundTripMs ??= stream.roundTripMs ?? 0;
  if (tiles === timeline.tiles) return;
  timeline.tiles = tiles;
  if (tiles) {
    timeline.meanBuild = ((stream.buildMs - timeline.buildMs) / timeline.tiles).toFixed(0);
    timeline.meanRoundTrip = ((stream.roundTripMs - timeline.roundTripMs) / timeline.tiles).toFixed(0);
  }
}

export function createFrameHud(hud, stream, horizon) {
  let hudStart = performance.now();
  let frameCount = 0;
  function update(now, metrics, plan, horizonReady, car) {
    frameCount++;
    recordTimeline(now, stream, plan, horizonReady);
    const horizonStatus = horizonReady ? ''
      : horizon.failed ? ' · horizon unavailable' : ' · loading horizon';
    if (now - hudStart > 500) {
      const fps = Math.round(frameCount * 1000 / (now - hudStart));
      const carStatus = car ? `${Math.round(car.speed * 3.6)} km/h · gear ${car.drivetrain.gear} · ` : '';
      hud.textContent = `${carStatus}${fps} FPS · ${metrics.width}×${metrics.height} · ${metrics.drawCommands} draws · ${plan.gaps ? `${plan.gaps} coarse tiles loading` : `${metrics.tiles} tiles${plan.refinements ? ` · refining ${plan.refinements}` : ''}`}${horizonStatus}`;
      frameCount = 0;
      hudStart = now;
    }
    return horizonStatus;
  }
  return { update, get frameCount() { return frameCount; } };
}
