export class CameraError extends Error { constructor(message, code) { super(message); this.code = code; } }

let stream = null;
export async function openCamera(video) {
  if (stream?.active && video.srcObject === stream) { await video.play().catch(() => {}); return; }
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
      NotAllowedError: 'Camera is blocked. Allow it for this page, then tap Start again. In the Claude app, open the link in Safari or Chrome instead.',
      NotFoundError: 'No camera found on this device.',
      NotReadableError: 'Another app is using the camera. Close it and tap Start again.',
    };
    throw new CameraError(say[e.name] || `The camera didn’t start (${e.name}). Tap Start to try again.`, e.name);
  }
  video.srcObject = stream;
  await video.play();
}
export function closeCamera(video) { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }
