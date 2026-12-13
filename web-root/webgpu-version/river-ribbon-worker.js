import './world-relief.js?v=native-109-worlds';
import { riverRibbon } from './river-ribbon.js?v=native-109-worlds';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
