import type { AnimationFrame, Board, DisplaySettings, GraphicsLibrary } from './types';

function bitmapBytes(pixels: number[], width: number, height: number, leastSignificantBitFirst: boolean) {
  const bytes: number[] = [];
  const bytesPerRow = Math.ceil(width / 8);
  for (let y = 0; y < height; y++) {
    for (let group = 0; group < bytesPerRow; group++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = group * 8 + bit;
        if (x < width && pixels[y * width + x]) byte |= leastSignificantBitFirst ? 1 << bit : 0x80 >> bit;
      }
      bytes.push(byte);
    }
  }
  return bytes;
}

function hexBytes(frame: AnimationFrame, display: DisplaySettings, library: GraphicsLibrary) {
  const bytes = bitmapBytes(frame.pixels, display.width, display.height, library === 'U8g2');
  const rows: string[] = [];
  for (let i = 0; i < bytes.length; i += 12) {
    rows.push(`  ${bytes.slice(i, i + 12).map((value) => `0x${value.toString(16).padStart(2, '0')}`).join(', ')}`);
  }
  return rows.join(',\n');
}

function u8g2Constructor(display: DisplaySettings) {
  if (display.driver === 'SH1106') return 'U8G2_SH1106_128X64_NONAME_F_HW_I2C';
  if (display.driver === 'SH1107') return 'U8G2_SH1107_128X64_F_HW_I2C';
  if (display.driver === 'SSD1309') return 'U8G2_SSD1309_128X64_NONAME0_F_HW_I2C';
  if (display.width === 128 && display.height === 32) return 'U8G2_SSD1306_128X32_UNIVISION_F_HW_I2C';
  if (display.width === 96 && display.height === 16) return 'U8G2_SSD1306_96X16_ER_F_HW_I2C';
  if (display.width === 64 && display.height === 48) return 'U8G2_SSD1306_64X48_ER_F_HW_I2C';
  return 'U8G2_SSD1306_128X64_NONAME_F_HW_I2C';
}

export function generateCode(name: string, frames: AnimationFrame[], display: DisplaySettings, _fps: number, loop: boolean, board: Board, library: GraphicsLibrary) {
  const identifier = name.replace(/[^a-zA-Z0-9_]/g, '_') || 'oled_animation';
  const safeName = /^[a-zA-Z_]/.test(identifier) ? identifier : `project_${identifier}`;
  const pinNote = board === 'Arduino UNO' || board === 'Arduino Nano'
    ? 'I2C: SDA=A4, SCL=A5'
    : board === 'ESP8266'
      ? 'I2C: SDA=D2, SCL=D1'
      : board === 'STM32'
        ? 'I2C pins depend on your selected STM32 board'
        : 'I2C pins depend on your board variant; check its pinout';
  const frameArrays = frames.map((frame, index) => {
    const bytes = hexBytes(frame, display, library);
    return `static const uint8_t ${safeName}_frame_${index}[] PROGMEM = {\n${bytes}\n};`;
  }).join('\n\n');
  const framePointers = frames.map((_, index) => `${safeName}_frame_${index}`).join(', ');
  const durations = frames.map((frame) => Math.round(frame.duration)).join(', ');
  const lastFrame = Math.max(0, frames.length - 1);
  const nextFrameIndex = loop ? '0' : String(lastFrame);
  const i2cAddress = /^0x[0-9a-f]{2}$/i.test(display.address) ? display.address : '0x3C';

  if (library === 'U8g2') {
    return `// OLED LOCAL | ${board} | ${display.driver}\n// ${pinNote}\n// Bitmap data is row-major XBM (least-significant bit first).\n#include <Arduino.h>\n#include <Wire.h>\n#include <U8g2lib.h>\n\n${u8g2Constructor(display)} ${safeName}(U8G2_R0, U8X8_PIN_NONE);\n\n${frameArrays}\n\nstatic const uint8_t* const ${safeName}_frames[] = { ${framePointers} };\nstatic const uint16_t ${safeName}_durations[] = { ${durations} };\nstatic uint8_t frameIndex = 0;\nstatic uint32_t lastFrameAt = 0;\n\nvoid setup() {\n  ${safeName}.setI2CAddress(${i2cAddress} * 2);\n  ${safeName}.begin();\n  lastFrameAt = millis();\n}\n\nvoid loop() {\n  const uint32_t now = millis();\n  if (now - lastFrameAt >= ${safeName}_durations[frameIndex]) {\n    lastFrameAt = now;\n    frameIndex++;\n    if (frameIndex >= ${frames.length}) frameIndex = ${nextFrameIndex};\n  }\n  ${safeName}.clearBuffer();\n  ${safeName}.drawXBMP(0, 0, ${display.width}, ${display.height}, ${safeName}_frames[frameIndex]);\n  ${safeName}.sendBuffer();\n}\n`;
  }

  const sh110x = display.driver === 'SH1106' || display.driver === 'SH1107';
  const className = display.driver === 'SH1107' ? 'Adafruit_SH1107' : 'Adafruit_SH1106G';
  const include = sh110x ? '#include <Adafruit_SH110X.h>' : '#include <Adafruit_SSD1306.h>';
  const displayObject = sh110x
    ? `${className} display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);`
    : 'Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);';
  const begin = sh110x
    ? 'if (!display.begin(OLED_ADDR, true)) while (true) delay(100);'
    : 'if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) while (true) delay(100);';
  const white = sh110x ? 'SH110X_WHITE' : 'SSD1306_WHITE';

  return `// OLED LOCAL | ${board} | ${display.driver}\n// ${pinNote}\n// Default I2C clock and board pins are used; check your board and display wiring.\n${display.driver === 'SSD1309' ? '// For SSD1309 panels, U8g2 is recommended; Adafruit SSD1306 compatibility depends on the panel.\n' : ''}#include <Arduino.h>\n#include <Wire.h>\n#include <Adafruit_GFX.h>\n${include}\n\n#define SCREEN_WIDTH ${display.width}\n#define SCREEN_HEIGHT ${display.height}\n#define OLED_ADDR ${i2cAddress}\n${displayObject}\n\n${frameArrays}\n\nstatic const uint8_t* const ${safeName}_frames[] = { ${framePointers} };\nstatic const uint16_t ${safeName}_durations[] = { ${durations} };\nstatic uint8_t frameIndex = 0;\nstatic uint32_t lastFrameAt = 0;\n\nvoid setup() {\n  Wire.begin();\n  ${begin}\n  display.clearDisplay();\n  lastFrameAt = millis();\n}\n\nvoid loop() {\n  const uint32_t now = millis();\n  if (now - lastFrameAt >= ${safeName}_durations[frameIndex]) {\n    lastFrameAt = now;\n    frameIndex++;\n    if (frameIndex >= ${frames.length}) frameIndex = ${nextFrameIndex};\n  }\n  display.clearDisplay();\n  display.drawBitmap(0, 0, ${safeName}_frames[frameIndex], SCREEN_WIDTH, SCREEN_HEIGHT, ${white});\n  display.display();\n}\n`;
}
