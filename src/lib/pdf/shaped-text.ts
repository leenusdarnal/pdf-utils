import { degrees, rgb, type PDFPage } from 'pdf-lib';
import notoSansDevanagariUrl from './fonts/NotoSansDevanagari.ttf?url';

type HarfBuzzApi = typeof import('harfbuzzjs');

interface ShapedGlyph {
  path: string;
  xAdvance: number;
  yAdvance: number;
  xOffset: number;
  yOffset: number;
}

interface ShapedLine {
  glyphs: ShapedGlyph[];
  width: number;
}

interface ShapedTextLayout {
  lines: ShapedLine[];
  width: number;
  height: number;
  scale: number;
}

export interface ShapedTextOptions {
  x: number;
  y: number;
  fontSize: number;
  color: ReturnType<typeof rgb>;
  opacity?: number;
  rotation?: number;
}

let enginePromise: Promise<{
  face: InstanceType<HarfBuzzApi['Face']>;
  font: InstanceType<HarfBuzzApi['Font']>;
}> | null = null;

export function containsDevanagariText(value: string): boolean {
  return /[\u0900-\u097f]/u.test(value);
}

async function getShapingEngine() {
  if (!enginePromise) {
    enginePromise = Promise.all([
      import('harfbuzzjs'),
      fetch(notoSansDevanagariUrl).then(async (response) => {
        if (!response.ok) {
          throw new Error('The bundled Devanagari font could not be loaded.');
        }
        return new Uint8Array(await response.arrayBuffer());
      })
    ])
      .then(([harfbuzz, fontBytes]) => {
        const buffer = fontBytes.buffer.slice(
          fontBytes.byteOffset,
          fontBytes.byteOffset + fontBytes.byteLength
        ) as ArrayBuffer;
        const blob = new harfbuzz.Blob(buffer);
        const face = new harfbuzz.Face(blob);
        const font = new harfbuzz.Font(face);
        font.setScale(face.upem, face.upem);
        return { face, font };
      })
      .catch((error) => {
        enginePromise = null;
        throw error;
      });
  }
  return enginePromise;
}

function serializeGlyphPath(commands: ReturnType<InstanceType<HarfBuzzApi['Font']>['glyphToJson']>) {
  return commands
    .map(({ type, values }) => {
      if (type === 'Z') return 'Z';
      const svgValues = values.map((value, index) =>
        index % 2 === 1 ? -value : value
      );
      return type + svgValues.join(' ');
    })
    .join(' ');
}

async function layoutDevanagariText(
  value: string,
  fontSize: number
): Promise<ShapedTextLayout> {
  if (!containsDevanagariText(value)) {
    throw new Error('Enter Devanagari text to use the bundled Devanagari font.');
  }
  if (!Number.isFinite(fontSize) || fontSize <= 0 || fontSize > 96) {
    throw new Error('Text size must be greater than 0 and no more than 96 points.');
  }

  const { face, font } = await getShapingEngine();
  const supportedCharacters = new Set(face.collectUnicodes());
  for (const character of Array.from(value)) {
    if (character === '\n' || character === '\r' || character === '\t') continue;
    const codePoint = character.codePointAt(0);
    if (
      codePoint !== undefined &&
      codePoint !== 0x200c &&
      codePoint !== 0x200d &&
      !supportedCharacters.has(codePoint)
    ) {
      throw new Error(
        'The bundled font does not support every character in this text. Use Devanagari and basic Latin characters.'
      );
    }
  }

  const scale = fontSize / face.upem;
  const lines: ShapedLine[] = value.replace(/\r\n?/g, '\n').split('\n').map((line) => {
    const buffer = new (getShapingEngineBufferConstructor())();
    buffer.addText(line);
    buffer.guessSegmentProperties();
    const harfbuzz = getShapingApi();
    harfbuzz.shape(font, buffer);
    const infos = buffer.getGlyphInfos();
    const positions = buffer.getGlyphPositions();
    const glyphs: ShapedGlyph[] = [];
    let width = 0;

    for (let index = 0; index < infos.length; index += 1) {
      const glyphId = infos[index].codepoint;
      if (glyphId === 0) {
        throw new Error(
          'The bundled font could not shape one or more characters in this Devanagari text.'
        );
      }
      const position = positions[index];
      glyphs.push({
        path: serializeGlyphPath(font.glyphToJson(glyphId)),
        xAdvance: position.xAdvance * scale,
        yAdvance: position.yAdvance * scale,
        xOffset: position.xOffset * scale,
        yOffset: position.yOffset * scale
      });
      width += position.xAdvance * scale;
    }
    return { glyphs, width: Math.max(0, width) };
  });

  return {
    lines,
    width: Math.max(0, ...lines.map((line) => line.width)),
    height: Math.max(fontSize * 1.2, fontSize * 1.2 * lines.length),
    scale
  };
}

let shapingApi: HarfBuzzApi | null = null;
let shapingBufferConstructor: HarfBuzzApi['Buffer'] | null = null;

function getShapingApi(): HarfBuzzApi {
  if (!shapingApi) {
    throw new Error('The Devanagari text engine is not initialized.');
  }
  return shapingApi;
}

function getShapingEngineBufferConstructor(): HarfBuzzApi['Buffer'] {
  if (!shapingBufferConstructor) {
    throw new Error('The Devanagari text engine is not initialized.');
  }
  return shapingBufferConstructor;
}

async function prepareTextEngine() {
  if (!shapingApi) {
    shapingApi = await import('harfbuzzjs');
    shapingBufferConstructor = shapingApi.Buffer;
  }
}

export async function measureDevanagariText(
  value: string,
  fontSize: number
): Promise<{ width: number; height: number }> {
  await prepareTextEngine();
  const layout = await layoutDevanagariText(value, fontSize);
  return { width: layout.width, height: layout.height };
}

function rotatePoint(x: number, y: number, rotation: number) {
  const radians = (rotation * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return {
    x: x * cosine - y * sine,
    y: x * sine + y * cosine
  };
}

export async function drawDevanagariText(
  page: PDFPage,
  value: string,
  options: ShapedTextOptions
): Promise<{ width: number; height: number }> {
  await prepareTextEngine();
  const layout = await layoutDevanagariText(value, options.fontSize);
  const rotation = options.rotation ?? 0;
  const lineHeight = options.fontSize * 1.2;

  for (let lineIndex = 0; lineIndex < layout.lines.length; lineIndex += 1) {
    const line = layout.lines[lineIndex];
    let penX = 0;
    let penY = -lineIndex * lineHeight;

    for (const glyph of line.glyphs) {
      if (glyph.path) {
        const localOrigin = rotatePoint(
          penX + glyph.xOffset,
          penY + glyph.yOffset,
          rotation
        );
        page.drawSvgPath(glyph.path, {
          x: options.x + localOrigin.x,
          y: options.y + localOrigin.y,
          scale: layout.scale,
          color: options.color,
          opacity: options.opacity ?? 1,
          rotate: degrees(rotation)
        });
      }
      penX += glyph.xAdvance;
      penY += glyph.yAdvance;
    }
  }

  return { width: layout.width, height: layout.height };
}
