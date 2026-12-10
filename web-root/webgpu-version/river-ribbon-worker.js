import { riverRibbon } from './river-ribbon.js?v=native-69-nature';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
