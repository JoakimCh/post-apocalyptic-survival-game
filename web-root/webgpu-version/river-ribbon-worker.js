import { riverRibbon } from './river-ribbon.js?v=native-24-gpu-fence';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
