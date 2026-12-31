// Runs the reader beside the page of knips that asked for it, so that it can be stopped.
import * as reader from './reader.js';

onmessage = ({ data: { work, what, module } }) => reader[work](what, module).then(postMessage, ({ message }) => postMessage({ why: message }));
