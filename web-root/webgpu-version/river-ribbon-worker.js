import { riverRibbon } from './river-ribbon.js?v=native-74-capture';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
