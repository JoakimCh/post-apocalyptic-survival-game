import { riverRibbon } from './river-ribbon.js?v=native-39-city-field';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
