import { riverRibbon } from './river-ribbon.js?v=native-26-brick-courses';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
