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
 * Where `box` is laid out along one axis, without the translations open animations and this extension put on it and
 * on its ancestors: its [start, end] in stage px, and the stage px one of its own px takes.
 */
function layoutSpan(box: Clutter.Actor, vertical: boolean): [number, number, number] {
  const own = box.get_allocation_box();
  let span = vertical ? [own.y1, own.y2] : [own.x1, own.x2];
  let scale = 1;
  for (let actor = box.get_parent(); actor; actor = actor.get_parent()) {
    const alloc = actor.get_allocation_box();
    const s = actor.get_scale()[vertical ? 1 : 0];
    const origin = vertical ? alloc.y1 : alloc.x1;
    const pivot = vertical ? actor.pivot_point.y * (alloc.y2 - alloc.y1) : actor.pivot_point.x * (alloc.x2 - alloc.x1);
    span = span.map(v => origin + pivot + (v - pivot) * s);
    scale *= s;
  }
  return [span[0], span[1], scale];
}

/**
 * The translation_y that ends `box`, the box of a menu, at the stage y `bottom`. Worked out from the layout, so it
 * holds wherever the shell has put the box pointer since: off a source that moved, or by another theme's gap.
 */
export function boxOffsetTo(box: Clutter.Actor, bottom: number): number {
  const [, end, scale] = layoutSpan(box, true);
  return (bottom - end) / scale;
}

/** How far to move the span [start, end] to have it inside [low, high]; its start wins when it is wider. */
export function shiftInto(start: number, end: number, low: number, high: number): number {
  if (start < low) return low - start;
  if (end > high) return Math.max(high - end, low - start);
  return 0;
}

/**
 * The translation_x that keeps `box`, moved by `base`, inside the stage x range [left, right]. The shell keeps a
 * menu's box on screen, but the glass behind it reaches past the box and would be cut at the monitor's edge.
 */
export function boxShiftInto(box: Clutter.Actor, base: number, left: number, right: number): number {
  const [start, end, scale] = layoutSpan(box, false);
  return base + shiftInto(start + base * scale, end + base * scale, left, right) / scale;
}
