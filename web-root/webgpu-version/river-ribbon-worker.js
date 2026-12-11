import { riverRibbon } from './river-ribbon.js?v=native-86-horizon';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
