import type { ThemeId } from '../diorama/types';
import { chiliCapsaicinXrayTheme } from './chiliCapsaicinXray';
import { cozyNightTheme } from './cozyNight';
import { geminiHeliumTheme } from './geminiHelium';
import { hairClipperXrayTheme } from './hairClipperXray';
import { lumberjackTheme } from './lumberjack';
import { offshoreOilRigTheme } from './offshoreOilRig';
import { palmOilPlantationTheme } from './palmOilPlantation';
import { rainyStreetTheme } from './rainyStreet';
import { santaDeliveryTheme } from './santaDelivery';
import { sunsetCampfireTheme } from './sunsetCampfire';
import type { ThemeCategory, ThemePlugin } from './types';
import { winterIceTheme } from './winterIce';

export type ThemeCategoryFilter = 'Semua' | ThemeCategory;

export const THEME_CATEGORY_FILTERS: readonly ThemeCategoryFilter[] = [
  'Semua',
  'Ambient',
  'Edukasi',
];

/**
 * Central Theme Plugin Registry — add any new Ambient or Edukasi theme here
 * and the Canvas renderer, Web Audio synthesizer, MediaRecorder export,
 * category filter, search bar, and camera-mode selector pick it up automatically!
 */
export const THEME_PLUGINS: readonly ThemePlugin[] = [
  winterIceTheme,
  rainyStreetTheme,
  sunsetCampfireTheme,
  cozyNightTheme,
  lumberjackTheme,
  offshoreOilRigTheme,
  santaDeliveryTheme,
  palmOilPlantationTheme,
  geminiHeliumTheme,
  hairClipperXrayTheme,
  chiliCapsaicinXrayTheme,
];

export const THEME_REGISTRY: Record<ThemeId, ThemePlugin> = THEME_PLUGINS.reduce(
  (acc, plugin) => {
    acc[plugin.id] = plugin;
    return acc;
  },
  {} as Record<ThemeId, ThemePlugin>
);

export function getThemePlugin(id: ThemeId): ThemePlugin {
  return THEME_REGISTRY[id] ?? THEME_PLUGINS[0];
}

/**
 * Pure deterministic theme filter supporting category tabs ("Semua", "Ambient", "Edukasi")
 * and instant keyword search across theme name, subtitle, category, and keywords.
 */
export function filterThemes(
  category: ThemeCategoryFilter,
  query: string
): ThemePlugin[] {
  const normalized = query.trim().toLowerCase();
  return THEME_PLUGINS.filter((plugin) => {
    if (category !== 'Semua' && plugin.category !== category) {
      return false;
    }
    if (!normalized) return true;
    const haystack = `${plugin.label} ${plugin.subtitle} ${plugin.category} ${plugin.keywords.join(' ')}`.toLowerCase();
    return haystack.includes(normalized);
  });
}
