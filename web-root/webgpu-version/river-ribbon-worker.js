import { riverRibbon } from './river-ribbon.js?v=native-44-open-buildings';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
