// Loads MoveNet MultiPose and runs it on 256 x 256 RGBA pixels. Used from the worker, or directly as a fallback.
export const SIZE = 256;
const MODEL_BYTES = 12_598_500; // for the loading bar: compressed responses don't say how long they are

// The weights ship as base64 JSON, because some static hosts refuse to serve .bin files.
async function fetchModel(onProgress) {
  const get = async (name) => {
    const r = await fetch(new URL(`../model/${name}`, import.meta.url));
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r;
  };
  const [topology, weights] = await Promise.all([get('movenet-multipose.json').then((r) => r.json()), get('movenet-multipose.weights.json')]);
  const parts = []; let got = 0;
  for (const reader = weights.body.getReader(); ;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length; onProgress(Math.min(1, got / MODEL_BYTES));
  }
  const text = JSON.parse(await new Blob(parts).text())[0];
  const chars = atob(text), bytes = new Uint8Array(chars.length);
  for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
  return {
    format: topology.format, signature: topology.signature, modelTopology: topology.modelTopology,
    weightSpecs: topology.weightsManifest.flatMap((m) => m.weights), weightData: bytes.buffer,
  };
}

export async function createModel(onProgress, { needGpu = false } = {}) {
  const { tf, loadGraphModel } = await import('../vendor/tf.min.js');
  const gpu = await tf.setBackend('webgl').catch(() => false);
  if (!gpu && needGpu) throw new Error('no WebGL here');
  if (!gpu) await tf.setBackend('cpu');
  await tf.ready();
  const artifacts = await fetchModel((f) => onProgress(f * 0.85));
  const model = await loadGraphModel({ load: async () => artifacts });
  const run = async (pixels) => {
    const data = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.length); // canvas pixels arrive clamped, which fromPixels refuses
    const input = tf.tidy(() => tf.expandDims(tf.cast(tf.browser.fromPixels({ data, width: SIZE, height: SIZE }), 'int32'), 0));
    const out = model.execute(input);
    try { return await out.data(); } finally { input.dispose(); out.dispose(); }
  };
  await run(new Uint8Array(SIZE * SIZE * 4)); // compiles the GPU programs: the slow part, seconds on a phone
  onProgress(1);
  return run;
}
