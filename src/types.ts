export type DisplayDriver = 'SSD1306' | 'SH1106' | 'SSD1309' | 'SH1107' | 'Custom';
export type Tool = 'pencil' | 'eraser' | 'line' | 'rectangle' | 'circle' | 'fill' | 'text' | 'select' | 'move' | 'eyedropper';
export type Board = 'Arduino UNO' | 'Arduino Nano' | 'ESP8266' | 'ESP32' | 'ESP32-C3' | 'STM32';
export type GraphicsLibrary = 'Adafruit' | 'U8g2';

export interface DisplaySettings {
  driver: DisplayDriver;
  width: number;
  height: number;
  address: string;
}

export interface AnimationFrame {
  id: string;
  pixels: number[];
  duration: number;
  label: string;
}

export interface ProjectAsset {
  id: string;
  name: string;
  dataUrl: string;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  width: number;
  height: number;
  frames: AnimationFrame[];
}

export interface OledProject {
  format: 'oledlocal';
  version: 1;
  id: string;
  name: string;
  updatedAt: string;
  display: DisplaySettings;
  frames: AnimationFrame[];
  fps: number;
  loop: boolean;
  assets: ProjectAsset[];
  templates: ProjectTemplate[];
}

export interface DesktopBridge {
  autosave: (project: OledProject) => Promise<boolean>;
  loadAutosave: () => Promise<OledProject | null>;
  listProjects: () => Promise<OledProject[]>;
  saveAs: (project: OledProject) => Promise<string | null>;
}

declare global {
  interface Window {
    oledDesktop?: DesktopBridge;
  }
}
