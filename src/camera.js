export class CameraError extends Error { constructor(message, code) { super(message); this.code = code; } }

let stream = null;

// Wait for a real picture rather than for play(), whose promise iPhone Safari can reject or leave hanging.
async function firstFrame(video) {
  const until = performance.now() + 8000;
  while (!(video.videoWidth && video.readyState >= 2)) {
    if (performance.now() > until) { closeCamera(video); throw new CameraError('The camera opened but sent no picture. Close other apps using the camera, then tap Start again.', 'no-frames'); }
    if (video.paused) video.play().catch(() => {});
    await new Promise((r) => setTimeout(r, 250));
  }
}

export async function openCamera(video) {
  if (stream?.active && video.srcObject === stream) { await firstFrame(video); return; }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError(isSecureContext
      ? 'This browser doesn’t give pages a camera. Open the link in Safari or Chrome.'
      : 'Phones only share the camera with https pages. Open the https address of this game.', 'unsupported');
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  } catch (e) {
    const say = {
      NotAllowedError: 'Camera is blocked. On iPhone, tap the page menu in Safari’s address bar, open Website Settings and set Camera to Allow. Then tap Start again. If you opened this inside another app, open it in Safari.',
      NotFoundError: 'No camera found on this device.',
      NotReadableError: 'Another app is using the camera. Close it and tap Start again.',
    };
    throw new CameraError(say[e.name] || `The camera didn’t start (${e.name}). Tap Start to try again.`, e.name);
  }
  video.muted = true; video.playsInline = true; video.srcObject = stream;
  await firstFrame(video);
}
export function closeCamera(video) { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }
