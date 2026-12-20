import type { AnimationFrame } from './types';

export const makePixels = (width: number, height: number) => Array<number>(width * height).fill(0);
export const pixelIndex = (x: number, y: number, width: number) => y * width + x;
export const newFrame = (width: number, height: number, label = 'Frame'): AnimationFrame => ({
  id: crypto.randomUUID(),
  pixels: makePixels(width, height),
  duration: 100,
  label
});

export function drawLine(pixels: number[], width: number, height: number, x0: number, y0: number, x1: number, y1: number, value: number) {
  let dx = Math.abs(x1 - x0);
  let sx = x0 < x1 ? 1 : -1;
  let dy = -Math.abs(y1 - y0);
  let sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  while (true) {
    if (x0 >= 0 && y0 >= 0 && x0 < width && y0 < height) pixels[pixelIndex(x0, y0, width)] = value;
    if (x0 === x1 && y0 === y1) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x0 += sx; }
    if (twice <= dx) { error += dx; y0 += sy; }
  }
}

export function fillArea(pixels: number[], width: number, height: number, startX: number, startY: number, value: number) {
  const start = pixelIndex(startX, startY, width);
  const target = pixels[start];
  if (target === value) return;
  const stack: number[] = [start];
  while (stack.length) {
    const index = stack.pop()!;
    if (pixels[index] !== target) continue;
    pixels[index] = value;
    const x = index % width;
    const y = Math.floor(index / width);
    if (x > 0) stack.push(index - 1);
    if (x < width - 1) stack.push(index + 1);
    if (y > 0) stack.push(index - width);
    if (y < height - 1) stack.push(index + width);
  }
}

export function resizePixels(source: number[], sourceWidth: number, sourceHeight: number, width: number, height: number) {
  const resized = makePixels(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor(x * sourceWidth / width));
      const sourceY = Math.min(sourceHeight - 1, Math.floor(y * sourceHeight / height));
      resized[pixelIndex(x, y, width)] = source[pixelIndex(sourceX, sourceY, sourceWidth)] ?? 0;
    }
  }
  return resized;
}

export function validateProject(value: unknown): value is import('./types').OledProject {
  if (!value || typeof value !== 'object') return false;
  const project = value as Partial<import('./types').OledProject>;
  const display = project.display;
  if (project.format !== 'oledlocal' || project.version !== 1 || typeof project.id !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(project.id)
    || typeof project.name !== 'string' || typeof project.updatedAt !== 'string'
    || !display || !Number.isInteger(display.width) || !Number.isInteger(display.height)
    || display.width < 8 || display.height < 8 || display.width > 512 || display.height > 512
    || !['SSD1306', 'SH1106', 'SSD1309', 'SH1107', 'Custom'].includes(display.driver)
    || !['0x3C', '0x3D'].includes(display.address)
    || !Number.isInteger(project.fps) || project.fps! < 1 || project.fps! > 60
    || typeof project.loop !== 'boolean' || !Array.isArray(project.frames) || project.frames.length === 0
    || !Array.isArray(project.templates) || !Array.isArray(project.assets)) return false;

  const validFrames = (frames: unknown, width: number, height: number) => Array.isArray(frames)
    && frames.length > 0
    && frames.every((frame) => frame && typeof frame === 'object'
      && typeof frame.id === 'string'
      && typeof frame.label === 'string'
      && Number.isFinite(frame.duration) && frame.duration >= 1 && frame.duration <= 10000
      && Array.isArray(frame.pixels) && frame.pixels.length === width * height
      && frame.pixels.every((pixel: unknown) => pixel === 0 || pixel === 1));

  return validFrames(project.frames, display.width, display.height)
    && project.templates.every((template) => template && typeof template.id === 'string'
      && typeof template.name === 'string' && Number.isInteger(template.width) && Number.isInteger(template.height)
      && template.width >= 8 && template.height >= 8 && template.width <= 512 && template.height <= 512
      && validFrames(template.frames, template.width, template.height))
    && project.assets.every((asset) => asset && typeof asset.id === 'string'
      && typeof asset.name === 'string' && typeof asset.dataUrl === 'string');
}
