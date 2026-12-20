import { session } from './session.js';
const receive = session((message) => postMessage(message));
onmessage = (event) => receive(event.data);
