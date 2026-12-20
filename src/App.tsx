import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownToLine, ArrowLeftRight, Brush, Check, ChevronDown, Circle, Code2,
  Copy, Download, Eraser, Eye, FileImage, FilePlus2, FolderOpen, Grid2X2,
  Image, Layers3, Minus, MousePointer2, Move, Pause, Pencil,
  Play, Plus, Redo2, RotateCcw, Save, ScanEye, Settings2, Shapes, Square,
  Trash2, Type, Undo2, Upload, WandSparkles, X, Zap
} from 'lucide-react';
import { decompressFrames, parseGIF } from 'gifuct-js';
import type { PointerEvent } from 'react';
import { generateCode } from './codegen';
import { drawLine, fillArea, makePixels, newFrame, pixelIndex, resizePixels, validateProject } from './pixels';
import { downloadFile, listProjects, loadProject, saveProject } from './storage';
import type { AnimationFrame, Board, DisplayDriver, GraphicsLibrary, OledProject, Tool } from './types';

type View = 'projects' | 'editor' | 'animation' | 'pixel-library' | 'animation-library';
type Point = { x: number; y: number };
type Selection = { left: number; top: number; right: number; bottom: number };
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const drivers: DisplayDriver[] = ['SSD1306', 'SH1106', 'SSD1309', 'SH1107', 'Custom'];
const presets = [
  { label: '128 × 64', width: 128, height: 64 },
  { label: '128 × 32', width: 128, height: 32 },
  { label: '96 × 16', width: 96, height: 16 },
  { label: '64 × 48', width: 64, height: 48 }
];
const tools: { id: Tool; label: string; icon: typeof Pencil; shortcut?: string }[] = [
  { id: 'pencil', label: 'Pencil', icon: Pencil, shortcut: 'B' },
  { id: 'eraser', label: 'Eraser', icon: Eraser, shortcut: 'E' },
  { id: 'line', label: 'Line', icon: Minus, shortcut: 'L' },
  { id: 'rectangle', label: 'Rectangle', icon: Square, shortcut: 'R' },
  { id: 'circle', label: 'Circle', icon: Circle, shortcut: 'C' },
  { id: 'fill', label: 'Fill', icon: Shapes, shortcut: 'G' },
  { id: 'text', label: 'Text', icon: Type, shortcut: 'T' },
  { id: 'select', label: 'Select', icon: MousePointer2, shortcut: 'S' },
  { id: 'move', label: 'Move', icon: Move, shortcut: 'M' },
  { id: 'eyedropper', label: 'Eyedropper', icon: ScanEye, shortcut: 'I' }
];

const initialProject = (): OledProject => ({
  format: 'oledlocal',
  version: 1,
  id: crypto.randomUUID(),
  name: 'Untitled OLED project',
  updatedAt: new Date().toISOString(),
  display: { driver: 'SSD1306', width: 128, height: 64, address: '0x3C' },
  frames: [{ ...newFrame(128, 64, 'Frame 1'), duration: 83 }],
  fps: 12,
  loop: true,
  assets: [],
  templates: []
});

function makeTemplate(kind: string, width: number, height: number) {
  const pixels = makePixels(width, height);
  const set = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height) pixels[pixelIndex(x, y, width)] = 1;
  };
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  if (kind === 'heart') {
    const shape = ['01100110', '11111111', '11111111', '01111110', '00111100', '00011000'];
    shape.forEach((row, ry) => [...row].forEach((value, rx) => { if (value === '1') set(cx - 4 + rx, cy - 3 + ry); }));
  } else if (kind === 'smile') {
    for (let angle = 0; angle < Math.PI * 2; angle += 0.1) {
      set(Math.round(cx + Math.cos(angle) * 11), Math.round(cy + Math.sin(angle) * 11));
    }
    [[-4, -3], [4, -3]].forEach(([x, y]) => set(cx + x, cy + y));
    for (let x = -5; x <= 5; x++) set(cx + x, cy + 3 + Math.round((x * x) / 20));
  } else if (kind === 'rocket') {
    drawLine(pixels, width, height, cx, cy - 12, cx - 5, cy - 4, 1);
    drawLine(pixels, width, height, cx, cy - 12, cx + 5, cy - 4, 1);
    drawLine(pixels, width, height, cx - 5, cy - 4, cx - 5, cy + 7, 1);
    drawLine(pixels, width, height, cx + 5, cy - 4, cx + 5, cy + 7, 1);
    drawLine(pixels, width, height, cx - 5, cy + 7, cx - 9, cy + 11, 1);
    drawLine(pixels, width, height, cx + 5, cy + 7, cx + 9, cy + 11, 1);
    drawLine(pixels, width, height, cx - 9, cy + 11, cx + 9, cy + 11, 1);
    [[0, -3], [-2, 5], [-1, 10], [0, 12], [1, 10], [2, 5]].forEach(([x, y]) => set(cx + x, cy + y));
  } else {
    const hill = Math.floor(height * 0.65);
    drawLine(pixels, width, height, 0, hill, Math.floor(width * 0.35), Math.floor(height * 0.25), 1);
    drawLine(pixels, width, height, Math.floor(width * 0.35), Math.floor(height * 0.25), Math.floor(width * 0.68), hill, 1);
    drawLine(pixels, width, height, Math.floor(width * 0.48), hill, Math.floor(width * 0.72), Math.floor(height * 0.38), 1);
    drawLine(pixels, width, height, Math.floor(width * 0.72), Math.floor(height * 0.38), width - 1, hill, 1);
    drawLine(pixels, width, height, 0, hill, width - 1, hill, 1);
    for (let x = 0; x < width; x += 2) set(x, height - 2);
  }
  return pixels;
}

function countLit(pixels: number[]) { return pixels.reduce((sum, pixel) => sum + (pixel ? 1 : 0), 0); }

function makeAnimationFrames(pixels: number[], width: number, height: number, label: string) {
  return [0, 2, 4].map((offset) => {
    const shifted = makePixels(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) shifted[pixelIndex((x + offset) % width, y, width)] = pixels[pixelIndex(x, y, width)];
    }
    return { ...newFrame(width, height, `${label} · ${offset / 2 + 1}`), pixels: shifted, duration: 140 };
  });
}

function frameDifference(previous: number[] | undefined, current: number[]) {
  if (!previous) return { changed: countLit(current), added: countLit(current), removed: 0 };
  let changed = 0;
  let added = 0;
  let removed = 0;
  current.forEach((value, index) => {
    if (value !== previous[index]) {
      changed++;
      if (value) added++;
      else removed++;
    }
  });
  return { changed, added, removed };
}

function App() {
  const [project, setProject] = useState<OledProject>(initialProject);
  const [storedProjects, setStoredProjects] = useState<OledProject[]>([]);
  const [view, setView] = useState<View>('editor');
  const [tool, setTool] = useState<Tool>('pencil');
  const [currentFrame, setCurrentFrame] = useState(0);
  const [brushColor, setBrushColor] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [status, setStatus] = useState('All changes saved locally');
  const [codeOpen, setCodeOpen] = useState(false);
  const [board, setBoard] = useState<Board>('ESP32');
  const [library, setLibrary] = useState<GraphicsLibrary>('Adafruit');
  const [codeCopied, setCodeCopied] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [frameGuide, setFrameGuide] = useState(false);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [customWidth, setCustomWidth] = useState(128);
  const [customHeight, setCustomHeight] = useState(64);
  const [customMode, setCustomMode] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const dragRef = useRef<{ start: Point; last: Point; pixels: number[]; selection?: Selection } | null>(null);

  const frame = project.frames[currentFrame] ?? project.frames[0];
  const display = project.display;
  const code = useMemo(
    () => generateCode(project.name, project.frames, display, project.fps, project.loop, board, library),
    [project.name, project.frames, display, project.fps, project.loop, board, library]
  );

  const updateProject = useCallback((updater: (value: OledProject) => OledProject) => {
    setProject((value) => ({ ...updater(value), updatedAt: new Date().toISOString() }));
  }, []);

  const updatePixels = useCallback((pixels: number[]) => {
    updateProject((value) => ({
      ...value,
      frames: value.frames.map((item, index) => index === currentFrame ? { ...item, pixels } : item)
    }));
  }, [currentFrame, updateProject]);

  useEffect(() => {
    let active = true;
    loadProject().then((saved) => {
      if (active && saved && validateProject(saved)) {
        setProject(saved);
        setStatus('Recovered your local project');
      }
    }).catch((error: unknown) => {
      console.error('Could not restore local project:', error);
      if (active) setStatus('Could not load local autosave');
    }).finally(() => {
      if (active) setHydrated(true);
    });
    listProjects().then((saved) => { if (active) setStoredProjects(saved.filter(validateProject)); }).catch((error: unknown) => {
      console.error('Could not list locally saved projects:', error);
    });
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstall);
    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', onInstall);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.clearTimeout(saveTimer.current);
    setStatus('Saving locally…');
    saveTimer.current = window.setTimeout(() => {
      saveProject(project).then(() => setStatus('All changes saved locally')).catch((error: unknown) => {
        console.error('Could not save local project:', error);
        setStatus('Local save failed — export a backup');
      }).then(() => listProjects().then(setStoredProjects)).catch((error: unknown) => {
        console.error('Could not refresh locally saved projects:', error);
      });
    }, 500);
    return () => window.clearTimeout(saveTimer.current);
  }, [project, hydrated]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame) return;
    const scale = 8;
    canvas.width = display.width * scale;
    canvas.height = display.height * scale;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingEnabled = false;
    context.fillStyle = '#090d12';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#e5fff4';
    frame.pixels.forEach((value, index) => {
      if (value) context.fillRect((index % display.width) * scale, Math.floor(index / display.width) * scale, scale, scale);
    });
    context.strokeStyle = 'rgba(116, 145, 137, .2)';
    context.lineWidth = 1;
    for (let x = 0; x <= display.width; x++) {
      const position = x * scale + 0.5;
      context.beginPath(); context.moveTo(position, 0); context.lineTo(position, canvas.height); context.stroke();
    }
    for (let y = 0; y <= display.height; y++) {
      const position = y * scale + 0.5;
      context.beginPath(); context.moveTo(0, position); context.lineTo(canvas.width, position); context.stroke();
    }
    if (selected) {
      context.strokeStyle = '#50e9a6';
      context.setLineDash([5, 3]);
      context.lineWidth = 2;
      context.strokeRect(selected.left * scale + 1, selected.top * scale + 1,
        (selected.right - selected.left + 1) * scale - 2, (selected.bottom - selected.top + 1) * scale - 2);
      context.setLineDash([]);
    }
  }, [display.width, display.height, frame, selected]);

  useEffect(() => {
    if (!playing || project.frames.length < 2) return;
    const timer = window.setTimeout(() => {
      if (currentFrame >= project.frames.length - 1) {
        if (project.loop) setCurrentFrame(0);
        else setPlaying(false);
      } else setCurrentFrame((index) => index + 1);
    }, project.frames[currentFrame]?.duration ?? Math.round(1000 / project.fps));
    return () => window.clearTimeout(timer);
  }, [playing, currentFrame, project.frames, project.fps, project.loop]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.ctrlKey && event.key.toLowerCase() === 's') { event.preventDefault(); void saveNow(); return; }
      const selectedTool = tools.find((item) => item.shortcut?.toLowerCase() === event.key.toLowerCase());
      if (selectedTool) setTool(selectedTool.id);
      if (event.key === ' ') { event.preventDefault(); setPlaying((value) => !value); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(display.width - 1, Math.floor((event.clientX - rect.left) / rect.width * display.width))),
      y: Math.max(0, Math.min(display.height - 1, Math.floor((event.clientY - rect.top) / rect.height * display.height)))
    };
  };

  const clampSelection = (start: Point, end: Point): Selection => ({
    left: Math.min(start.x, end.x), top: Math.min(start.y, end.y),
    right: Math.max(start.x, end.x), bottom: Math.max(start.y, end.y)
  });

  const drawShape = (start: Point, end: Point, original: number[], activeTool: Tool) => {
    const pixels = [...original];
    if (activeTool === 'line') drawLine(pixels, display.width, display.height, start.x, start.y, end.x, end.y, brushColor);
    if (activeTool === 'rectangle') {
      drawLine(pixels, display.width, display.height, start.x, start.y, end.x, start.y, brushColor);
      drawLine(pixels, display.width, display.height, end.x, start.y, end.x, end.y, brushColor);
      drawLine(pixels, display.width, display.height, end.x, end.y, start.x, end.y, brushColor);
      drawLine(pixels, display.width, display.height, start.x, end.y, start.x, start.y, brushColor);
    }
    if (activeTool === 'circle') {
      const radius = Math.max(1, Math.round(Math.hypot(end.x - start.x, end.y - start.y)));
      let x = radius;
      let y = 0;
      let error = 1 - radius;
      while (x >= y) {
        [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]].forEach(([dx, dy]) => {
          const px = start.x + dx; const py = start.y + dy;
          if (px >= 0 && py >= 0 && px < display.width && py < display.height) pixels[pixelIndex(px, py, display.width)] = brushColor;
        });
        y++;
        if (error < 0) error += 2 * y + 1;
        else { x--; error += 2 * (y - x) + 1; }
      }
    }
    return pixels;
  };

  const onCanvasDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (playing) setPlaying(false);
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = getCanvasPoint(event);
    const original = [...frame.pixels];
    if (tool === 'fill') { fillArea(original, display.width, display.height, point.x, point.y, brushColor); updatePixels(original); return; }
    if (tool === 'eyedropper') { setBrushColor(original[pixelIndex(point.x, point.y, display.width)]); return; }
    if (tool === 'text') {
      const text = window.prompt('Text to place on the OLED canvas:');
      if (text) {
        const stamp = document.createElement('canvas');
        stamp.width = display.width; stamp.height = display.height;
        const context = stamp.getContext('2d');
        if (context) {
          context.fillStyle = '#000'; context.fillRect(0, 0, stamp.width, stamp.height);
          context.fillStyle = '#fff'; context.font = '8px monospace'; context.textBaseline = 'top';
          context.fillText(text, point.x, point.y);
          const data = context.getImageData(0, 0, stamp.width, stamp.height).data;
          data.forEach((value, index) => { if (index % 4 === 0 && value > 100) original[Math.floor(index / 4)] = brushColor; });
          updatePixels(original);
        }
      }
      return;
    }
    if (tool === 'pencil' || tool === 'eraser') {
      original[pixelIndex(point.x, point.y, display.width)] = tool === 'eraser' ? 0 : brushColor;
      updatePixels(original);
      dragRef.current = { start: point, last: point, pixels: [...frame.pixels] };
      return;
    }
    const activeSelection = selected && point.x >= selected.left && point.x <= selected.right && point.y >= selected.top && point.y <= selected.bottom ? selected : undefined;
    dragRef.current = { start: point, last: point, pixels: original, selection: activeSelection };
    if (tool === 'select') setSelected(clampSelection(point, point));
  };

  const onCanvasMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const point = getCanvasPoint(event);
    const pixels = [...drag.pixels];
    if (tool === 'pencil' || tool === 'eraser') {
      drawLine(pixels, display.width, display.height, drag.last.x, drag.last.y, point.x, point.y, tool === 'eraser' ? 0 : brushColor);
      updatePixels(pixels);
    } else if (tool === 'line' || tool === 'rectangle' || tool === 'circle') {
      updatePixels(drawShape(drag.start, point, drag.pixels, tool));
    } else if (tool === 'select') {
      setSelected(clampSelection(drag.start, point));
    } else if (tool === 'move' && drag.selection) {
      const dx = point.x - drag.start.x; const dy = point.y - drag.start.y;
      const { left, right, top, bottom } = drag.selection;
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) pixels[pixelIndex(x, y, display.width)] = 0;
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
        const nx = x + dx; const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < display.width && ny < display.height) {
          pixels[pixelIndex(nx, ny, display.width)] = drag.pixels[pixelIndex(x, y, display.width)];
        }
      }
      updatePixels(pixels);
      setSelected({ left: Math.max(0, left + dx), right: Math.min(display.width - 1, right + dx), top: Math.max(0, top + dy), bottom: Math.min(display.height - 1, bottom + dy) });
    }
    dragRef.current = { ...drag, last: point, pixels: tool === 'pencil' || tool === 'eraser' ? pixels : drag.pixels };
  };

  const onCanvasUp = () => { dragRef.current = null; };

  const saveNow = async () => {
    try {
      await saveProject(project);
      setStoredProjects(await listProjects());
      setStatus('All changes saved locally');
    } catch (error) {
      console.error('Could not save this project locally:', error);
      setStatus('Local save failed — export a backup');
    }
  };

  const addFrame = (duplicate = false) => {
    const source = project.frames[currentFrame];
    const next: AnimationFrame = duplicate
      ? { ...source, id: crypto.randomUUID(), pixels: [...source.pixels], label: `Frame ${project.frames.length + 1}` }
      : newFrame(display.width, display.height, `Frame ${project.frames.length + 1}`);
    updateProject((value) => ({ ...value, frames: [...value.frames.slice(0, currentFrame + 1), next, ...value.frames.slice(currentFrame + 1)] }));
    setCurrentFrame(currentFrame + 1);
    setSelected(null);
  };

  const deleteFrame = () => {
    if (project.frames.length <= 1) { setStatus('A project needs at least one frame'); return; }
    updateProject((value) => ({ ...value, frames: value.frames.filter((_, index) => index !== currentFrame) }));
    setCurrentFrame(Math.max(0, currentFrame - 1));
  };

  const setResolution = (width: number, height: number) => {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 8 || height < 8 || width > 512 || height > 512) {
      setStatus('Resolution must be between 8 and 512 pixels'); return;
    }
    updateProject((value) => ({
      ...value,
      display: { ...value.display, width, height },
      frames: value.frames.map((item) => ({ ...item, pixels: resizePixels(item.pixels, value.display.width, value.display.height, width, height) }))
    }));
    setCustomWidth(width); setCustomHeight(height); setSelected(null);
  };

  const openProjectFile = async (file?: File) => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!validateProject(parsed)) throw new Error('This file is not a valid OLED LOCAL project.');
      setProject(parsed); setCurrentFrame(0); setSelected(null); setStatus(`Opened ${parsed.name}`);
    } catch (error) {
      console.error('Project open failed:', error);
      setStatus(error instanceof Error ? error.message : 'Could not open project file');
    }
  };

  const importImage = async (file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read image.'));
        reader.onerror = () => reject(reader.error ?? new Error('Could not read image.'));
        reader.readAsDataURL(file);
      });
      const asset = { id: crypto.randomUUID(), name: file.name, dataUrl };
      let importedFrames: AnimationFrame[] = [];
      if (file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')) {
        const parsed = parseGIF(await file.arrayBuffer());
        const decoded = decompressFrames(parsed, true);
        const surface = document.createElement('canvas');
        surface.width = parsed.lsd.width; surface.height = parsed.lsd.height;
        const context = surface.getContext('2d');
        if (!context) throw new Error('Could not create image decoder canvas.');
        let previousGifFrame: typeof decoded[number] | undefined;
        let restoreSurface: ImageData | null = null;
        for (let index = 0; index < decoded.length; index++) {
          const gifFrame = decoded[index];
          if (previousGifFrame?.disposalType === 2) {
            context.clearRect(previousGifFrame.dims.left, previousGifFrame.dims.top, previousGifFrame.dims.width, previousGifFrame.dims.height);
          } else if (previousGifFrame?.disposalType === 3 && restoreSurface) {
            context.putImageData(restoreSurface, 0, 0);
          }
          restoreSurface = gifFrame.disposalType === 3 ? context.getImageData(0, 0, surface.width, surface.height) : null;
          const imageData = new ImageData(new Uint8ClampedArray(gifFrame.patch), gifFrame.dims.width, gifFrame.dims.height);
          context.putImageData(imageData, gifFrame.dims.left, gifFrame.dims.top);
          const scaled = document.createElement('canvas');
          scaled.width = display.width; scaled.height = display.height;
          const scaledContext = scaled.getContext('2d');
          if (!scaledContext) throw new Error('Could not resize imported GIF frame.');
          scaledContext.drawImage(surface, 0, 0, display.width, display.height);
          const rgba = scaledContext.getImageData(0, 0, display.width, display.height).data;
          const pixels = makePixels(display.width, display.height);
          rgba.forEach((_, offset) => {
            if (offset % 4 === 0) {
              const brightness = rgba[offset] * 0.299 + rgba[offset + 1] * 0.587 + rgba[offset + 2] * 0.114;
              pixels[offset / 4] = rgba[offset + 3] > 20 && brightness >= 128 ? 1 : 0;
            }
          });
          importedFrames.push({
            id: crypto.randomUUID(), pixels,
            duration: Math.min(10000, Math.max(1, gifFrame.delay || Math.round(1000 / project.fps))),
            label: `GIF ${index + 1}`
          });
          previousGifFrame = gifFrame;
        }
      } else {
        const image = new window.Image();
        image.src = dataUrl;
        await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Image file could not be decoded.')); });
        const canvas = document.createElement('canvas');
        canvas.width = display.width; canvas.height = display.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not create image conversion canvas.');
        context.fillStyle = '#000'; context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, display.width, display.height);
        const rgba = context.getImageData(0, 0, display.width, display.height).data;
        const pixels = makePixels(display.width, display.height);
        rgba.forEach((_, offset) => {
          if (offset % 4 === 0) {
            const brightness = rgba[offset] * 0.299 + rgba[offset + 1] * 0.587 + rgba[offset + 2] * 0.114;
            pixels[offset / 4] = brightness >= 128 ? 1 : 0;
          }
        });
        importedFrames = [{ id: crypto.randomUUID(), pixels, duration: 100, label: file.name.replace(/\.[^.]+$/, '') }];
      }
      updateProject((value) => ({
        ...value,
        assets: [...value.assets, asset],
        frames: importedFrames.length > 1
          ? [...value.frames.slice(0, currentFrame), ...importedFrames, ...value.frames.slice(currentFrame + 1)]
          : value.frames.map((item, index) => index === currentFrame ? { ...item, pixels: importedFrames[0].pixels, label: item.label } : item)
      }));
      if (importedFrames.length > 1) setCurrentFrame(currentFrame);
      setView(file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif') ? 'animation' : view);
      setStatus(`Imported ${file.name} · ${importedFrames.length} frame${importedFrames.length === 1 ? '' : 's'}`);
    } catch (error) {
      console.error('Image import failed:', error);
      setStatus(error instanceof Error ? error.message : 'Image import failed');
    }
  };

  const newProject = () => {
    if (!window.confirm('Start a new project? Your current work is autosaved locally.')) return;
    void saveProject(project).then(() => {
      setProject(initialProject()); setCurrentFrame(0); setSelected(null); setView('editor');
    }).catch((error: unknown) => {
      console.error('Could not preserve the current project before creating a new one:', error);
      setStatus('Could not save this project — export a backup before starting another');
    });
  };

  const exportProject = () => downloadFile(`${project.name.replace(/[\\/:*?"<>|]/g, '_') || 'project'}.oledlocal`, JSON.stringify(project, null, 2));
  const addLibraryArt = (name: string) => {
    const pixels = makeTemplate(name.toLowerCase(), display.width, display.height);
    updatePixels(pixels); setView('editor'); setSelected(null); setStatus(`${name} added to the canvas`);
  };

  const setFrameDuration = (duration: number) => {
    updateProject((value) => ({ ...value, frames: value.frames.map((item, index) => index === currentFrame ? { ...item, duration: Math.max(1, Math.min(10000, duration)) } : item) }));
  };

  const saveTemplate = () => {
    const name = window.prompt('Name this template:');
    if (!name?.trim()) return;
    const sourceFrames = view === 'animation-library' ? project.frames : [frame];
    updateProject((value) => ({
      ...value,
      templates: [...value.templates, {
        id: crypto.randomUUID(), name: name.trim(), width: display.width, height: display.height,
        frames: sourceFrames.map((item, index) => ({ ...item, id: crypto.randomUUID(), pixels: [...item.pixels], label: `${name.trim()} · ${index + 1}` }))
      }]
    }));
    setStatus(`Saved “${name.trim()}” as a template`);
  };

  const createAnimationFromCurrent = () => {
    const frames = makeAnimationFrames(frame.pixels, display.width, display.height, frame.label || 'Artwork');
    updateProject((value) => ({ ...value, frames }));
    setCurrentFrame(0);
    setView('animation');
    setPlaying(false);
    setStatus('Created a 3-frame loop from the current artwork');
  };

  const navItems: { id: View; label: string; icon: typeof Grid2X2 }[] = [
    { id: 'projects', label: 'Projects', icon: Layers3 },
    { id: 'editor', label: 'Pixel Editor', icon: Grid2X2 },
    { id: 'animation', label: 'Animation Studio', icon: Activity },
    { id: 'pixel-library', label: 'Pixel Library', icon: Image },
    { id: 'animation-library', label: 'Animation Library', icon: WandSparkles }
  ];
  const libraryItems = [
    ...['Heart', 'Smile', 'Rocket', 'Mountains'].map((name, index) => ({ id: `builtin-${name}`, name, index, template: undefined as OledProject['templates'][number] | undefined })),
    ...project.templates.map((template, index) => ({ id: `saved-${template.id}`, name: template.name, index: index + 4, template }))
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><span /><span /><span /><span /></div>
          <div><strong>OLED<span>LOCAL</span></strong><small>PIXEL STUDIO <i /></small></div>
        </div>
        <div className="project-title">
          <span className="project-dot" />
          <input aria-label="Project name" value={project.name} onChange={(event) => updateProject((value) => ({ ...value, name: event.target.value }))} />
          <span className="saved-status"><i />{status}</span>
        </div>
        <div className="top-actions">
          <button className="top-action" onClick={newProject} title="New project"><FilePlus2 size={15} /> <span>New</span></button>
          <button className="top-action" onClick={() => fileInputRef.current?.click()} title="Open .oledlocal project"><FolderOpen size={15} /> <span>Open</span></button>
          <button className="top-action" onClick={() => void saveNow()} title="Save project locally"><Save size={15} /> <span>Save</span></button>
          <button className="top-action" onClick={() => importInputRef.current?.click()} title="Import image"><Upload size={15} /> <span>Import</span></button>
          <button className="top-action" onClick={exportProject} title="Export .oledlocal file"><ArrowDownToLine size={15} /> <span>Export</span></button>
          <button className="generate-button" onClick={() => setCodeOpen(true)}><Code2 size={15} /> Generate code</button>
          <div className="download-app-wrap">
            <button className="download-app-button" onClick={() => setDownloadMenuOpen((value) => !value)} aria-expanded={downloadMenuOpen}>
              <Download size={15} /> <span>Download app</span> <ChevronDown size={12} />
            </button>
            {downloadMenuOpen && (
              <div className="download-app-menu">
                <div className="download-menu-heading">
                  <span className="download-menu-icon"><Zap size={15} /></span>
                  <div><b>OLED LOCAL for Windows</b><small>Works offline · No account</small></div>
                </div>
                <a href={`${import.meta.env.BASE_URL}downloads/OLED-LOCAL-Portable-1.0.0.exe`} download onClick={() => setDownloadMenuOpen(false)}>
                  <span><b>Portable app</b><small>331 MB · No installation required</small></span>
                  <Download size={15} />
                </a>
                <a href={`${import.meta.env.BASE_URL}downloads/OLED-LOCAL-Setup-1.0.0.exe`} download onClick={() => setDownloadMenuOpen(false)}>
                  <span><b>Windows installer</b><small>353 MB · Start Menu & desktop shortcuts</small></span>
                  <Download size={15} />
                </a>
                {installPrompt && (
                  <button className="pwa-install-option" onClick={() => {
                    setDownloadMenuOpen(false);
                    void installPrompt.prompt().then(() => installPrompt.userChoice).then(() => setInstallPrompt(null)).catch((error: unknown) => {
                      console.error('PWA installation was not completed:', error);
                      setStatus('Could not start installation');
                    });
                  }}>
                    <span><b>Install in this browser</b><small>Chrome or Edge PWA</small></span>
                    <ArrowDownToLine size={15} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <input ref={fileInputRef} className="hidden-input" type="file" accept=".oledlocal,application/json" onChange={(event) => { void openProjectFile(event.target.files?.[0]); event.currentTarget.value = ''; }} />
        <input ref={importInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/bmp,image/gif,.bmp" onChange={(event) => { void importImage(event.target.files?.[0]); event.currentTarget.value = ''; }} />
      </header>

      <div className="workspace">
        <nav className="left-nav" aria-label="Workspace sections">
          <div className="nav-section-label">STUDIO</div>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${view === id ? 'active' : ''}`} onClick={() => setView(id)} title={label}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>{id === 'animation' && project.frames.length > 1 && <b>{project.frames.length}</b>}
            </button>
          ))}
          <div className="nav-bottom">
            <div className="offline-card"><span className="offline-icon"><Zap size={14} /></span><div><b>LOCAL MODE</b><small>Your work stays here</small></div><i /></div>
            <button className="nav-item support-item" onClick={() => setCodeOpen(true)}><Code2 size={16} /><span>Code generator</span></button>
            <div className="version">OLED LOCAL <span>v1.0</span></div>
          </div>
        </nav>

        <main className="main-area">
          {view === 'projects' ? (
            <section className="library-page">
              <div className="page-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h1>Projects</h1><p>Saved on this device. No account, no cloud, no limits.</p></div><button className="primary-button" onClick={newProject}><Plus size={16} /> New project</button></div>
              <div className="project-card-grid">
                {storedProjects.map((saved) => (
                  <button className="project-card" key={saved.id} onClick={() => { setProject(saved); setCurrentFrame(0); setSelected(null); setView('editor'); }}>
                    <div className="project-thumb"><div className="thumb-screen"><MiniPreview pixels={saved.frames[0]?.pixels ?? []} width={saved.display.width} height={saved.display.height} /></div><span className="thumb-badge">{saved.id === project.id ? 'OPEN' : 'SAVED'}</span></div>
                    <div className="project-card-info"><div><b>{saved.name}</b><small>{saved.display.width} × {saved.display.height} · {saved.frames.length} frame{saved.frames.length === 1 ? '' : 's'}</small></div><ChevronDown size={16} /></div>
                    <div className="project-card-foot"><span>Saved on this device</span><span>{new Date(saved.updatedAt).toLocaleDateString()}</span></div>
                  </button>
                ))}
                <button className="new-project-card" onClick={() => fileInputRef.current?.click()}><span><FolderOpen size={20} /></span><b>Open a project</b><small>Choose an .oledlocal file</small></button>
              </div>
            </section>
          ) : view === 'pixel-library' || view === 'animation-library' ? (
            <section className="library-page">
              <div className="page-heading"><div><div className="eyebrow">{view === 'pixel-library' ? 'START WITH A SPARK' : 'FRAME BY FRAME'}</div><h1>{view === 'pixel-library' ? 'Pixel library' : 'Animation library'}</h1><p>{view === 'pixel-library' ? 'A few tiny ideas, ready to make your own.' : 'Use a starter loop, then shape it in the animation studio.'}</p></div><div className="library-heading-actions">{view === 'pixel-library' && <button className="secondary-button" onClick={createAnimationFromCurrent}><Activity size={14} /> Animate current art</button>}<button className="secondary-button" onClick={saveTemplate}><Save size={14} /> Save as template</button><button className="secondary-button" onClick={() => importInputRef.current?.click()}><FileImage size={15} /> Import image</button></div></div>
              <div className="library-grid">
                {libraryItems.map(({ id, name, index, template }) => (
                  <button className="library-card" key={id} onClick={() => {
                    if (view === 'animation-library') {
                      const source = template
                        ? template.frames.map((item) => ({ ...item, id: crypto.randomUUID(), pixels: resizePixels(item.pixels, template.width, template.height, display.width, display.height) }))
                        : makeAnimationFrames(makeTemplate(name.toLowerCase(), display.width, display.height), display.width, display.height, name);
                      updateProject((value) => ({ ...value, frames: source }));
                      setCurrentFrame(0); setView('animation'); setStatus(`${name} starter animation created`);
                    } else if (template) {
                      updatePixels(resizePixels(template.frames[0].pixels, template.width, template.height, display.width, display.height));
                      setView('editor'); setStatus(`${name} added to the canvas`);
                    } else addLibraryArt(name);
                  }}>
                    <div className="library-art"><MiniPreview pixels={template ? resizePixels(template.frames[0].pixels, template.width, template.height, 64, 40) : makeTemplate(name.toLowerCase(), 64, 40)} width={64} height={40} /></div>
                    <div className="library-card-meta"><div><b>{name}</b><small>{view === 'pixel-library' ? 'Monochrome pixel art' : `${template?.frames.length ?? 3}-frame animation`}</small></div><span>{index === 0 ? 'POPULAR' : template ? 'YOUR TEMPLATE' : 'STARTER'}</span></div>
                    <div className="library-card-open">{view === 'pixel-library' ? 'Open in editor' : 'Create animation'} <ArrowLeftRight size={14} /></div>
                  </button>
                ))}
                <button className="library-import-card" onClick={() => importInputRef.current?.click()}><Plus size={20} /><b>Bring your own art</b><span>PNG · JPG · BMP · GIF</span></button>
              </div>
            </section>
          ) : (
            <>
              <div className="editor-heading">
                <div><div className="eyebrow">{view === 'animation' ? 'FRAME-BY-FRAME ANIMATION' : 'MONOCHROME DISPLAY DESIGN'}</div><h1>{view === 'animation' ? 'Animation studio' : 'Pixel editor'} <span className="heading-chip">{display.width} × {display.height}</span></h1></div>
                <div className="editor-heading-actions"><span className="live-indicator"><i /> LIVE PREVIEW</span><button className="icon-button" title="Reset zoom" onClick={() => setZoom(1)}><ScanEye size={16} /></button></div>
              </div>
              <div className="editor-layout">
                <section className="canvas-column">
                  <div className="canvas-toolbar">
                    <div className="toolbar-tools">
                      {tools.map(({ id, label, icon: Icon, shortcut }) => <button key={id} className={`tool-button ${tool === id ? 'selected' : ''}`} title={`${label}${shortcut ? ` · ${shortcut}` : ''}`} aria-label={label} onClick={() => setTool(id)}><Icon size={16} /></button>)}
                    </div>
                    <span className="toolbar-divider" />
                    <button className={`color-chip ${brushColor ? 'white-chip' : 'black-chip'}`} title={`Current color: ${brushColor ? 'white' : 'black'} (click to switch)`} onClick={() => setBrushColor(brushColor ? 0 : 1)}><span /></button>
                    <div className="zoom-controls"><button onClick={() => setZoom((value) => Math.max(.5, +(value - .25).toFixed(2)))} aria-label="Zoom out"><Minus size={13} /></button><span>{Math.round(zoom * 100)}%</span><button onClick={() => setZoom((value) => Math.min(3, +(value + .25).toFixed(2)))} aria-label="Zoom in"><Plus size={13} /></button></div>
                  </div>
                  <div className="canvas-stage">
                    <div className="canvas-frame-label"><span><span className="small-dot" />{frame?.label ?? 'Frame'}</span><span>{display.width} × {display.height} PX</span></div>
                    <div className="canvas-mount">
                      <div className="canvas-surface" style={{ width: `min(100%, ${Math.round(display.width * 8 * zoom)}px)`, aspectRatio: `${display.width} / ${display.height}` }}>
                        <div className="screen-bezel"><div className="screen-inner">
                          <canvas ref={canvasRef} onPointerDown={onCanvasDown} onPointerMove={onCanvasMove} onPointerUp={onCanvasUp} onPointerCancel={onCanvasUp} aria-label={`${display.width} by ${display.height} OLED pixel canvas`} />
                        </div></div>
                      </div>
                    </div>
                    <div className="canvas-hint"><span>TOOL <b>{tool.toUpperCase()}</b></span><span><kbd>SPACE</kbd> play/pause <i /> <kbd>CTRL S</kbd> save</span><span>{countLit(frame?.pixels ?? [])} lit pixels</span></div>
                  </div>
                  <div className={`timeline-panel ${view === 'animation' ? 'animation-timeline' : ''}`}>
                    <div className="timeline-header">
                      <div className="timeline-title"><Layers3 size={15} /><b>FRAMES</b><span>{project.frames.length}</span></div>
                      <div className="timeline-actions">
                        <button className="transport-button" title="Previous frame" onClick={() => setCurrentFrame((value) => Math.max(0, value - 1))}><Undo2 size={14} /></button>
                        <button className="play-button" title={playing ? 'Pause' : 'Play'} onClick={() => setPlaying((value) => !value)}>{playing ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}</button>
                        <button className="transport-button" title="Stop and return to first frame" onClick={() => { setPlaying(false); setCurrentFrame(0); }}><Square size={12} fill="currentColor" /></button>
                        <button className="transport-button" title="Next frame" onClick={() => setCurrentFrame((value) => (value + 1) % project.frames.length)}><Redo2 size={14} /></button>
                        <span className="timeline-divider" />
                        <button className="transport-button" title="Duplicate current frame" onClick={() => addFrame(true)}><Copy size={14} /></button>
                        <button className="transport-button" title="Delete current frame" onClick={deleteFrame}><Trash2 size={14} /></button>
                        <button className="add-frame-button" onClick={() => addFrame(false)}><Plus size={14} /> Frame</button>
                      </div>
                    </div>
                    <div className="frames-strip">
                      {project.frames.map((item, index) => (
                        <button key={item.id} className={`frame-cell ${index === currentFrame ? 'current' : ''}`} onClick={() => { setCurrentFrame(index); setPlaying(false); }}>
                          <span className="frame-thumb"><MiniPreview pixels={item.pixels} width={display.width} height={display.height} /></span>
                          <span className="frame-meta"><b>{String(index + 1).padStart(2, '0')}</b><small>{item.duration}ms</small></span>
                        </button>
                      ))}
                    </div>
                    <div className="timeline-footer">
                      <label title="Changing FPS sets every frame to the matching duration"><span>FPS</span><input type="number" min="1" max="60" value={project.fps} onChange={(event) => {
                        const fps = Math.max(1, Math.min(60, Number(event.target.value) || 1));
                        updateProject((value) => ({ ...value, fps, frames: value.frames.map((item) => ({ ...item, duration: Math.max(1, Math.round(1000 / fps)) })) }));
                      }} /></label>
                      <label><span>FRAME DURATION</span><input type="number" min="1" max="10000" step="10" value={frame?.duration ?? 100} onChange={(event) => setFrameDuration(Math.max(1, Math.min(10000, Number(event.target.value) || 1)))} /><small>ms</small></label>
                      <label className="loop-toggle"><input type="checkbox" checked={project.loop} onChange={(event) => updateProject((value) => ({ ...value, loop: event.target.checked }))} /><span className="toggle-track" /><span>Loop</span></label>
                      <button className={`guide-toggle ${frameGuide ? 'on' : ''}`} onClick={() => setFrameGuide((value) => !value)}><Eye size={13} /> Frame guide</button>
                    </div>
                    {frameGuide && <div className="frame-guide">
                      <b>FRAME-BY-FRAME EXPLANATION</b>
                      {project.frames.map((item, index) => {
                        const diff = frameDifference(project.frames[index - 1]?.pixels, item.pixels);
                        return <div key={item.id}><span>{String(index + 1).padStart(2, '0')}</span><strong>{item.label}</strong><small>{index === 0 ? 'Starting pose' : `${diff.changed} pixels changed · ${diff.added} on · ${diff.removed} off`} · {item.duration} ms</small></div>;
                      })}
                    </div>}
                  </div>
                </section>

                <aside className="settings-panel">
                  <div className="settings-top"><div><Settings2 size={15} /><b>PROPERTIES</b></div><button title="Reset zoom" onClick={() => setZoom(1)}><RotateCcw size={14} /></button></div>
                  <div className="settings-section">
                    <div className="section-title"><span>DISPLAY</span><span className="online-tag"><i /> CONNECTED</span></div>
                    <label className="field-label">DRIVER</label>
                    <select value={display.driver} onChange={(event) => updateProject((value) => ({ ...value, display: { ...value.display, driver: event.target.value as DisplayDriver } }))}>{drivers.map((driver) => <option key={driver}>{driver}</option>)}</select>
                    <label className="field-label">RESOLUTION</label>
                    <select value={customMode || !presets.some((item) => item.width === display.width && item.height === display.height) ? 'custom' : `${display.width}x${display.height}`} onChange={(event) => {
                      if (event.target.value === 'custom') {
                        setCustomWidth(display.width); setCustomHeight(display.height); setCustomMode(true); return;
                      }
                      const [width, height] = event.target.value.split('x').map(Number); setCustomMode(false); setResolution(width, height);
                    }}>{presets.map((preset) => <option key={preset.label} value={`${preset.width}x${preset.height}`}>{preset.label} px</option>)}<option value="custom">Custom resolution</option></select>
                    {(customMode || !presets.some((item) => item.width === display.width && item.height === display.height)) && <div className="custom-dimensions"><label><span>W</span><input type="number" min="8" max="512" value={customWidth} onChange={(event) => setCustomWidth(Number(event.target.value))} /></label><span>×</span><label><span>H</span><input type="number" min="8" max="512" value={customHeight} onChange={(event) => setCustomHeight(Number(event.target.value))} /></label><button onClick={() => setResolution(customWidth, customHeight)}>Apply</button></div>}
                    <label className="field-label">I²C ADDRESS</label>
                    <select value={display.address} onChange={(event) => updateProject((value) => ({ ...value, display: { ...value.display, address: event.target.value } }))}><option>0x3C</option><option>0x3D</option></select>
                  </div>
                  <div className="settings-section">
                    <div className="section-title"><span>DRAWING</span><span className="settings-icon"><Brush size={13} /></span></div>
                    <label className="field-label">PIXEL COLOR</label>
                    <div className="color-options"><button className={brushColor === 1 ? 'active' : ''} onClick={() => setBrushColor(1)}><i className="color-white" /> OLED white</button><button className={brushColor === 0 ? 'active' : ''} onClick={() => setBrushColor(0)}><i className="color-black" /> Erase</button></div>
                    <p className="muted-copy">One-bit monochrome · {display.width * display.height} pixels</p>
                  </div>
                  <div className="settings-section">
                    <div className="section-title"><span>ANIMATION</span><Activity size={13} /></div>
                    <div className="setting-row"><span>Frames</span><b>{project.frames.length}</b></div>
                    <div className="setting-row"><span>Playback</span><b>{project.fps} FPS</b></div>
                    <div className="setting-row"><span>Loop playback</span><button className={`mini-switch ${project.loop ? 'on' : ''}`} onClick={() => updateProject((value) => ({ ...value, loop: !value.loop }))}><i /></button></div>
                  </div>
                  <div className="settings-section code-settings">
                    <div className="section-title"><span>CODE TARGET</span><Code2 size={13} /></div>
                    <select value={board} onChange={(event) => setBoard(event.target.value as Board)}><option>Arduino UNO</option><option>Arduino Nano</option><option>ESP8266</option><option>ESP32</option><option>ESP32-C3</option><option>STM32</option></select>
                    <select value={library} onChange={(event) => setLibrary(event.target.value as GraphicsLibrary)}><option value="Adafruit">Adafruit GFX + SSD1306</option><option value="U8g2">U8g2</option></select>
                    <button className="generate-side-button" onClick={() => setCodeOpen(true)}><Code2 size={14} /> Generate firmware <span>→</span></button>
                  </div>
                  <div className="settings-foot"><span><Zap size={12} /> Auto-saved locally</span><button onClick={exportProject}><Download size={12} /> Backup</button></div>
                </aside>
              </div>
            </>
          )}
        </main>
      </div>

      {codeOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCodeOpen(false); }}>
        <section className="code-modal" role="dialog" aria-modal="true" aria-labelledby="code-title">
          <header><div className="modal-icon"><Code2 size={18} /></div><div><h2 id="code-title">Firmware generator</h2><p>Ready-to-upload Arduino C++ from your canvas.</p></div><button className="icon-button" onClick={() => setCodeOpen(false)} aria-label="Close"><X size={18} /></button></header>
          <div className="code-options">
            <label><span>BOARD</span><select value={board} onChange={(event) => setBoard(event.target.value as Board)}><option>Arduino UNO</option><option>Arduino Nano</option><option>ESP8266</option><option>ESP32</option><option>ESP32-C3</option><option>STM32</option></select></label>
            <label><span>DISPLAY LIBRARY</span><select value={library} onChange={(event) => setLibrary(event.target.value as GraphicsLibrary)}><option value="Adafruit">Adafruit GFX + SSD1306</option><option value="U8g2">U8g2</option></select></label>
            <div className="code-ready"><Check size={14} /> {project.frames.length} frame{project.frames.length === 1 ? '' : 's'} · {display.width} × {display.height}</div>
          </div>
          {display.driver === 'SSD1309' && library === 'Adafruit' && <div className="code-warning">For SSD1309 panels, U8g2 is recommended; Adafruit SSD1306 compatibility varies by panel.</div>}
          <div className="code-preview"><div className="code-file-tab"><span />{project.name.replace(/\W+/g, '_') || 'oled_animation'}.ino <span className="code-line-count">{code.split('\n').length} lines</span></div><pre><code>{code}</code></pre></div>
          <footer><span className="code-note"><i /> Includes initialization, bitmap arrays &amp; playback timing</span><div><button className="secondary-button" onClick={() => {
            navigator.clipboard.writeText(code).then(() => { setCodeCopied(true); window.setTimeout(() => setCodeCopied(false), 1800); }).catch((error: unknown) => { console.error('Copy failed:', error); setStatus('Clipboard unavailable — download the sketch instead'); });
          }}>{codeCopied ? <Check size={15} /> : <Copy size={15} />}{codeCopied ? 'Copied' : 'Copy code'}</button><button className="primary-button" onClick={() => downloadFile(`${project.name.replace(/\W+/g, '_') || 'oled_animation'}.ino`, code, 'text/plain')}><Download size={15} /> Download .ino</button></div></footer>
        </section>
      </div>}
    </div>
  );
}

function MiniPreview({ pixels, width, height }: { pixels: number[]; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const scale = 4;
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.fillStyle = '#09100f'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#d9ffed';
    pixels.forEach((value, index) => { if (value) context.fillRect((index % width) * scale, Math.floor(index / width) * scale, scale, scale); });
  }, [pixels, width, height]);
  return <canvas ref={ref} className="mini-canvas" />;
}

export default App;
