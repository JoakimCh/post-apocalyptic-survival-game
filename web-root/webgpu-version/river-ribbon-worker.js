import { riverRibbon } from './river-ribbon.js?v=native-60-tuning';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
