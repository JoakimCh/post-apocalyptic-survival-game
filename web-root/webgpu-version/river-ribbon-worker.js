import { riverRibbon } from './river-ribbon.js?v=native-83-dogs';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
