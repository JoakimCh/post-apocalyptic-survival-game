import { riverRibbon } from './river-ribbon.js?v=native-73-water';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
