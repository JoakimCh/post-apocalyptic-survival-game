import { riverRibbon } from './river-ribbon.js?v=native-52-rail-index';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
