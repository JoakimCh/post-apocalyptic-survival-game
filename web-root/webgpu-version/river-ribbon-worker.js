import './world-relief.js?v=native-112-handling';
import { riverRibbon } from './river-ribbon.js?v=native-112-handling';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
