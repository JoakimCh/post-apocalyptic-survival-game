import { riverRibbon } from './river-ribbon.js?v=native-66-rock';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
