import type Clutter from 'gi://Clutter';
import type St from 'gi://St';

import { growthBarCarrying } from './growthBars.js';

// The gap (px) between the visible edge of a dock's glass at the bottom of the screen and the visible edge of the
// glass of a popup floating above it. App menus, previews, app names, the top bar's menus in the dock and Quick
// Settings all rest this far off it.
export const DOCK_POPUP_GAP = 4;

// Cancels the theme's bottom margin on top bar menus, which would lift them off the dock (stylesheet.css).
export const DOCK_MENU_CLASS = 'liquid-glass-dock-menu';

/** The stage y the glass of a popup floating above `source`'s dock ends at, or null unless `source` is on a dock at the bottom. */
export function floatingEdge(source: Clutter.Actor | null): number | null {
  const bar = growthBarCarrying(source);
  return bar && bar.growDirection < 0 ? bar.glassEdge() - DOCK_POPUP_GAP : null;
}

/**
 * How far to move `popup`, a menu opened from `source` above a dock, from where the shell puts it, so that its box ends
 * at the stage y `bottom`. The shell puts the box pointer's bottom at its source's top, with the body above the arrow.
 */
export function menuOffsetTo(popup: St.Widget, source: Clutter.Actor, bottom: number): number {
  popup.add_style_class_name(DOCK_MENU_CLASS);
  const rise = popup.get_theme_node().get_length('-arrow-rise');
  return bottom - (source.get_transformed_position()[1] - rise);
}

/**
 * The translation_y that ends `box`, the box of a menu, at the stage y `bottom`. Worked out from the layout, without
 * the translations open animations put on the box pointer, so it holds wherever the shell has put the box pointer
 * since: off a source that moved, or by another theme's gap.
 */
export function boxOffsetTo(box: Clutter.Actor, bottom: number): number {
  let y = box.get_allocation_box().y2;
  let scale = 1;
  for (let actor = box.get_parent(); actor; actor = actor.get_parent()) {
    const alloc = actor.get_allocation_box();
    const sy = actor.get_scale()[1];
    const pivot = actor.pivot_point.y * (alloc.y2 - alloc.y1);
    y = alloc.y1 + pivot + (y - pivot) * sy;
    scale *= sy;
  }
  return (bottom - y) / scale;
}
