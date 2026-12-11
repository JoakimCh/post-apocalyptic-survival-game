import { riverRibbon } from './river-ribbon.js?v=native-94-travellers';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
