import { riverRibbon } from './river-ribbon.js?v=native-67-profile';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
