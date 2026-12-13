import './world-relief.js?v=native-111-atlas';
import { riverRibbon } from './river-ribbon.js?v=native-111-atlas';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
