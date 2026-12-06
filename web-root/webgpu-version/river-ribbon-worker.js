import { riverRibbon } from './river-ribbon.js?v=native-23-horizon-normals';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
