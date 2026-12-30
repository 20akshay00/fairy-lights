// Sizes a canvas for the screen's sharpness and returns a cleared context in CSS pixels.
export function prepare(canvas, width = canvas.clientWidth, height = canvas.clientHeight) {
  const scale = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext('2d');
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height };
}

export const FONT = "13px 'Familjen Grotesk', system-ui, sans-serif";

export const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
