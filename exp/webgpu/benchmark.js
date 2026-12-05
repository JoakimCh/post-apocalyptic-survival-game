import { sharedModule } from './shared.js?v=gpu-driven-1';
import { activeMode, performanceStats, requestedMode } from './renderer.js?v=gpu-driven-1';

const { FlightBenchmark: OriginalBenchmark, FLIGHT_DURATION_MS } = await sharedModule('benchmark.js', true);
export { FLIGHT_DURATION_MS };

const round = value => Math.round(value * 100) / 100;

export class FlightBenchmark extends OriginalBenchmark {
  constructor(now, settings, ...timing) {
    super(now, {
      ...settings,
      experiment: 'gpu-driven-1',
      renderer: activeMode,
      requestedRenderer: requestedMode,
      shaderProfile: activeMode === 'classic' ? 'original' : 'experimental-node',
      vegetation: performanceStats.vegetation,
      terrainSubmission: performanceStats.terrain,
      lighting: performanceStats.lighting,
      detailShader: activeMode === 'classic' ? settings.detailShader : null,
    }, ...timing);
    this.submission = [];
    this.peakPlantDraws = 0;
    this.peakPlantSlots = 0;
  }

  frame(now, missing, ready, counts, programs) {
    if (activeMode !== 'classic' && this.flightStarted !== null && now > this.lastFrame) {
      this.submission.push(performanceStats.submitMs);
      this.peakPlantDraws = Math.max(this.peakPlantDraws, performanceStats.plantDraws);
      this.peakPlantSlots = Math.max(this.peakPlantSlots, performanceStats.plantSlots);
    }
    const result = super.frame(now, missing, ready, {
      calls: counts.drawCalls ?? counts.calls,
      triangles: counts.triangles,
    }, programs);
    if (!result.report || activeMode === 'classic') return result;
    const report = result.report;
    report.shaderCompilesDuringRun = null;
    report.coarseTerrainMerged = performanceStats.coarseTerrainMerged;
    if (this.submission.length) {
      const times = this.submission.toSorted((a, b) => a - b);
      const percentile = p => round(times[Math.ceil(p * times.length) - 1]);
      report.cpuRenderSubmitMs = { median: percentile(0.5), p95: percentile(0.95) };
    }
    if (this.peakPlantDraws) {
      report.peakIndirectPlantCommands = this.peakPlantDraws;
      report.peakPlantBufferSlots = this.peakPlantSlots;
      // Three.js does not count indirect draws or their GPU-written triangle totals.
      report.drawCallAndTriangleCountsExcludeIndirectPlants = true;
    }
    return result;
  }
}
