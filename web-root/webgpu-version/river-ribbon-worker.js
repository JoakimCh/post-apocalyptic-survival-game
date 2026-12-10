import { riverRibbon } from './river-ribbon.js?v=native-36-fuel-collision';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
