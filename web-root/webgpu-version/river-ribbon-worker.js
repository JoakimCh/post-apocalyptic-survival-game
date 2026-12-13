import './world-relief.js?v=native-110-backups';
import { riverRibbon } from './river-ribbon.js?v=native-110-backups';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
