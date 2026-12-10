import { riverRibbon } from './river-ribbon.js?v=native-62-ground';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
