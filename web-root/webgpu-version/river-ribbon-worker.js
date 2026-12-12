import { riverRibbon } from './river-ribbon.js?v=native-106-clock';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
