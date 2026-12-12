import { riverRibbon } from './river-ribbon.js?v=native-104-fastback';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
