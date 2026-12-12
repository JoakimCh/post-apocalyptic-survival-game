import { riverRibbon } from './river-ribbon.js?v=native-99-shortcuts';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
