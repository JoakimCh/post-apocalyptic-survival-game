import { riverRibbon } from './river-ribbon.js?v=native-68-vegetation';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
