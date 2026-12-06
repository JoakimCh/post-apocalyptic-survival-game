import { riverRibbon } from './river-ribbon.js?v=native-22-packed-normals';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
