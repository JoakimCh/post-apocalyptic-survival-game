import { riverRibbon } from './river-ribbon.js?v=native-41-city-orbit';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
