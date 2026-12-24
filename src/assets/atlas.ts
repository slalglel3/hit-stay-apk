import chipsAtlasJson from './chips_atlas.json';
import dieAtlasJson from './die_d8_atlas.json';

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteAtlasMeta {
  size: { w: number; h: number };
  frames: Record<string, AtlasFrame>;
}

export const CHIPS_ATLAS_URL = './assets/chips_atlas.webp';
export const DIE_ATLAS_URL = './assets/die_d8_atlas.webp';
export const CASINO_TABLE_URL = './assets/casino_table_emerald.webp';
export const DIE_TRAY_URL = './assets/die_tray_gold.webp';
export const TROPHY_GOLD_URL = './assets/trophy_gold.webp';

const FALLBACK_CHIP_FRAME: AtlasFrame = { x: 0, y: 0, w: 128, h: 128 };
const FALLBACK_DIE_FRAME: AtlasFrame = { x: 0, y: 0, w: 160, h: 160 };

/**
 * Normalizes `concept-asset pack-atlas` JSON output (`{ atlas, width, height, frames }`)
 * as well as `{ size: { w, h }, frames }` variants into a strict SpriteAtlasMeta shape.
 */
export function getAtlasMeta(raw: unknown): SpriteAtlasMeta {
  if (!raw || typeof raw !== 'object') {
    return { size: { w: 1, h: 1 }, frames: {} };
  }
  const rec = raw as Record<string, unknown>;
  const sizeObj =
    rec.size && typeof rec.size === 'object'
      ? (rec.size as Record<string, unknown>)
      : null;

  const w = Number(rec.width ?? sizeObj?.w ?? 1) || 1;
  const h = Number(rec.height ?? sizeObj?.h ?? 1) || 1;

  const rawFrames =
    rec.frames && typeof rec.frames === 'object'
      ? (rec.frames as Record<string, unknown>)
      : {};

  const frames: Record<string, AtlasFrame> = {};
  for (const [key, value] of Object.entries(rawFrames)) {
    if (!value || typeof value !== 'object') continue;
    const f = value as Record<string, unknown>;
    const nested =
      f.frame && typeof f.frame === 'object'
        ? (f.frame as Record<string, unknown>)
        : f;
    frames[key] = {
      x: Number(nested.x ?? 0) || 0,
      y: Number(nested.y ?? 0) || 0,
      w: Number(nested.w ?? 0) || 0,
      h: Number(nested.h ?? 0) || 0,
    };
  }

  return { size: { w, h }, frames };
}

export const CHIPS_ATLAS: SpriteAtlasMeta = getAtlasMeta(chipsAtlasJson);
export const DIE_ATLAS: SpriteAtlasMeta = getAtlasMeta(dieAtlasJson);

const CHIP_FRAME_COUNT = 6;

export function getChipFrame(denom: 1 | 5 | 10, frameIdx: number): AtlasFrame {
  const safeIdx =
    ((Math.floor(frameIdx) % CHIP_FRAME_COUNT) + CHIP_FRAME_COUNT) %
    CHIP_FRAME_COUNT;
  const key = `chip_${denom}_${safeIdx}`;
  return (
    CHIPS_ATLAS.frames[key] ??
    CHIPS_ATLAS.frames[`chip_${denom}_0`] ??
    FALLBACK_CHIP_FRAME
  );
}

export function getDieFrame(key: string): AtlasFrame {
  return (
    DIE_ATLAS.frames[key] ??
    DIE_ATLAS.frames.d8_rest ??
    DIE_ATLAS.frames.d8_0 ??
    FALLBACK_DIE_FRAME
  );
}
