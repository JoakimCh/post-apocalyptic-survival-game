import { riverRibbon } from './river-ribbon.js?v=native-82-guns';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
