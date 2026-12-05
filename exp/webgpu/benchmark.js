import { sharedModule } from './shared.js';
import { activeMode, requestedMode } from './renderer.js';

const { FlightBenchmark: OriginalBenchmark, FLIGHT_DURATION_MS } = await sharedModule('benchmark.js', true);
export { FLIGHT_DURATION_MS };

export class FlightBenchmark extends OriginalBenchmark {
  constructor(now, settings, ...timing) {
    super(now, {
      ...settings,
      renderer: activeMode,
      requestedRenderer: requestedMode,
      shaderProfile: activeMode === 'classic' ? 'original' : 'experimental-node',
      detailShader: activeMode === 'classic' ? settings.detailShader : null,
    }, ...timing);
  }

  frame(now, missing, ready, counts, programs) {
    const result = super.frame(now, missing, ready, {
      calls: counts.drawCalls ?? counts.calls,
      triangles: counts.triangles,
    }, programs);
    if (result.report && activeMode !== 'classic') result.report.shaderCompilesDuringRun = null;
    return result;
  }
}
