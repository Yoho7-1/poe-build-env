// A lane belongs to the calling Node process. Keep PoB hosts alive across batches.
// Results use the previous JSON wire format, including omission of undefined keys.
import { workerData } from 'node:worker_threads';
const { port, signal } = workerData;
function send(message) {
  port.postMessage(message);
  Atomics.add(signal, 0, 1);
  Atomics.notify(signal, 0);
}
try {
  const { runPob } = await import('./pob.mjs');
  port.on('message', job => {
    if (job === null) return port.close();
    const { xml, scenario, changes, full, timeout } = job;
    try {
      const result = runPob({ input: xml, scenario, changes, full, timeout });
      send({ json: JSON.stringify(result) });
    } catch (error) {
      send({ error: error.message });
    }
  });
} catch (error) {
  send({ fatal: error.message });
}
