import { riverRibbon } from './river-ribbon.js?v=native-88-lab';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
