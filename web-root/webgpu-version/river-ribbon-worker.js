import { riverRibbon } from './river-ribbon.js?v=native-53-road-furniture';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
