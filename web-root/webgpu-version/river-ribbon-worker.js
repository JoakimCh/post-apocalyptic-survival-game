import './world-relief.js?v=native-107-photo';
import { riverRibbon } from './river-ribbon.js?v=native-107-photo';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
