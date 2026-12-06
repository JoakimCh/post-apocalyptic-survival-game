import { riverRibbon } from './river-ribbon.js?v=native-20-frame-trace';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
