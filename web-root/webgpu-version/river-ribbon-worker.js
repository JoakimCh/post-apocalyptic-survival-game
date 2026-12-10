import { riverRibbon } from './river-ribbon.js?v=native-35-fuel-sign';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
