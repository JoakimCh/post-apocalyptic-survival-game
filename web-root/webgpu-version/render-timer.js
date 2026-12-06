// Sample the render pass sparsely and map the copy asynchronously so timing never blocks a frame.
export function createRenderTimer(device) {
  const querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
  const resolve = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const readback = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const writes = { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
  let frame = 0;
  let busy = false;
  let latest = null;
  let failure = null;

  return {
    sample(token) {
      if (token === undefined || ++frame % 12 !== 0 || busy) return undefined;
      return writes;
    },
    resolve(encoder) {
      encoder.resolveQuerySet(querySet, 0, 2, resolve, 0);
      encoder.copyBufferToBuffer(resolve, 0, readback, 0, 16);
    },
    submitted(token) {
      busy = true;
      readback.mapAsync(GPUMapMode.READ).then(() => {
        const [start, end] = new BigUint64Array(readback.getMappedRange());
        if (end > start) latest = { token, ms: Number(end - start) / 1e6 };
        readback.unmap();
      }).catch(error => {
        // A lost device rejects the read. Keep the reason: zero samples is not a measurement.
        failure = error?.message || String(error);
      }).finally(() => {
        busy = false;
      });
    },
    take() {
      const result = latest;
      latest = null;
      return result;
    },
    get failure() { return failure; },
  };
}
