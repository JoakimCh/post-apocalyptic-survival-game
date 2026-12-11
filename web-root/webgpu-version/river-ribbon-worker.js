import { riverRibbon } from './river-ribbon.js?v=native-92-props';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
