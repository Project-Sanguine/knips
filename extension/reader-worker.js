// Runs the reader beside the page of knips that asked for it, so that it can be stopped.
import { read } from './reader.js';

onmessage = ({ data: { page, module } }) => read(page, module).then(postMessage, ({ message }) => postMessage({ why: message }));
