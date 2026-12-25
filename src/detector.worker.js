// Runs the detector off the main thread, so loading and looking never freeze the camera or the controls.
import { createModel } from './model.js?v=my32xoma';

let run = null;
onmessage = async ({ data }) => {
  try {
    if (data.load) { run = await createModel((progress) => postMessage({ progress }), { needGpu: true }); postMessage({ ready: true }); return; }
    const raw = await run(new Uint8Array(data.pixels));
    postMessage({ id: data.id, raw });
  } catch (e) { postMessage({ id: data.id, error: String(e?.message || e) }); }
};
