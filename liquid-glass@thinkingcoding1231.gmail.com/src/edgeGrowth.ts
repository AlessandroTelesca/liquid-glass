import type Gio from 'gi://Gio';

/** The switch that turns off every growth out of an edge at once, leaving the individual settings as they are. */
export const EDGE_GROWTH_KEY = 'grow-out-of-edges';

/** Whether the setting `key` is on and growth out of edges is not switched off as a whole. */
export function edgeGrowth(settings: Gio.Settings, key: string): boolean {
  return settings.get_boolean(EDGE_GROWTH_KEY) && settings.get_boolean(key);
}
