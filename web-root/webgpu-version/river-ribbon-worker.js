import { riverRibbon } from './river-ribbon.js?v=native-21-roadside-shop';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
