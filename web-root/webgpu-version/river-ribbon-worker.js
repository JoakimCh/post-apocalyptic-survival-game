import './world-relief.js?v=native-108-meet';
import { riverRibbon } from './river-ribbon.js?v=native-108-meet';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
