import { riverRibbon } from './river-ribbon.js?v=native-84-touch';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
