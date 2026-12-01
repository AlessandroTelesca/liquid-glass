import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { isActorValid, ensureGlassAllocated, placeScreenGlass, dashOf, GLASS_SHADOW_MAX_RADIUS } from './actors.js';
import { startSyncLoop, stopStageLoop, hexToColorArray } from './animation.js';
import { BarGrowth } from './barGrowth.js';
import { floatingEdge } from './dockPopups.js';
import { BackdropGlass } from './rendering/backdropGlass.js';
const TRANSPARENT = 'liquid-glass-transparent';
// How often a dock is looked over again for items it added, while the pointer is on it (ms).
const RESCAN_MS = 1000;
// Room around the glass rect for the shader's edge effects.
const SHADER_PADDING = 20;
// How far (px) a label's allocation may be from where it was put before it counts as not laid out yet.
const LAYOUT_TOLERANCE = 1.5;

function dockItems(dash) {
    const items = [];
    const walk = (actor) => {
        if (actor.label instanceof St.Label && typeof actor.showLabel === 'function' && typeof actor.hideLabel === 'function') {
            items.push(actor);
            return;
        }
        for (const child of actor.get_children())
            walk(child);
    };
    walk(dash);
    return items;
}

function actorRect(actor) {
    if (!actor || !isActorValid(actor) || !actor.mapped)
        return null;
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    if (!Number.isFinite(x) || !Number.isFinite(y) || !(w >= 1) || !(h >= 1))
        return null;
    return [x, y, w, h];
}

/** Glass of its own behind a name label that floats above the dock, in the other menus' look, fading with the label. */
class LabelGlass {
    _settings;
    _label;
    _glass;

    constructor(path, _settings, logger, _label) {
        this._settings = _settings;
        this._label = _label;
        const glass = new BackdropGlass({
            extensionPath: path, settings: _settings, logger, owner: 'dock-label', outline: 'panel-menu',
        });
        this._glass = glass;
        glass.reactive = false;
        glass.setPadding(SHADER_PADDING);
        glass.setIsDock(false);
        glass.setShadowMaxRadius(GLASS_SHADOW_MAX_RADIUS);
        glass.setTintColor(...hexToColorArray(_settings.get_string('panel-menu-tint-color')));
        glass.setTintStrength(_settings.get_double('panel-menu-tint-strength'));
        glass.setBlurRadius(_settings.get_int('panel-menu-blur-radius'));
        glass.setBrightness(_settings.get_double('panel-menu-brightness'));
        glass.setContrast(_settings.get_double('panel-menu-contrast'));
        glass.setSaturation(_settings.get_double('panel-menu-saturation'));
        Main.layoutManager.uiGroup.add_child(glass);
    }

    /**
     * Puts the glass behind the label where it is now. The label is first moved to end at the stage y `bottom`, the gap
     * from the dock that the dock's other popups keep, where Dash to Dock has left more between them.
     */
    follow(bottom) {
        const glass = this._glass;
        const label = this._label;
        const uiGroup = Main.layoutManager.uiGroup;
        // Right below the label, so the glass reads the stage before the label is drawn.
        if (label.get_parent() === uiGroup && glass.get_next_sibling() !== label)
            uiGroup.set_child_below_sibling(glass, label);
        // The label as it is laid out: until then its allocation is where it was and the size getters answer its preferred
        // size, margins and all, which would leave the glass a pill that is not the label's.
        const box = label.get_allocation_box();
        const [x, y] = label.get_transformed_position();
        const [w, h] = [box.get_width(), box.get_height()];
        const placed = Math.abs(box.x1 - label.x) <= LAYOUT_TOLERANCE && Math.abs(box.y1 - label.y) <= LAYOUT_TOLERANCE;
        const monitor = Main.layoutManager.findMonitorForActor(label);
        if (!monitor || !placed || ![x, y].every(Number.isFinite) || !(w > 1) || !(h > 1)) {
            if (glass.visible)
                glass.hide();
            return;
        }
        const top = bottom === null ? y : Math.round(bottom - h);
        if (Math.abs(top - y) > 0.5) {
            label.y += top - y;
            if (glass.visible)
                glass.hide();
            return;
        }
        ensureGlassAllocated(glass);
        if (!glass.visible)
            glass.show();
        glass.opacity = label.get_paint_opacity();
        glass.setCornerRadius(Math.min(this._settings.get_double('panel-menu-corner-radius'), h / 2));
        const p = SHADER_PADDING;
        const rect = { x: x - p - monitor.x, y: y - p - monitor.y, w: w + p * 2, h: h + p * 2 };
        placeScreenGlass(glass, monitor.x, monitor.y, monitor.width, monitor.height, rect);
        glass.setResolution(monitor.width, monitor.height);
        glass.setGlassGeometry(rect.x, rect.y, rect.w, rect.h);
        // After the geometry setters, so the relays cover this frame's rect.
        glass.syncSources();
    }

    destroy() {
        this._glass.cleanup();
        if (isActorValid(this._glass))
            this._glass.destroy();
    }
}

/**
 * The name label of one dock item. It grows out of the dock's glass in place of Dash to Dock's fade; where nothing
 * grows out of the dock, it floats above it on glass of its own.
 */
class LabelGrowth {
    _path;
    _settings;
    _logger;
    _item;
    _shown;
    _label;
    _growth;
    _drawn = false;
    _glass = null;
    showing = false;

    constructor(_path, _settings, _logger, _item, _shown) {
        this._path = _path;
        this._settings = _settings;
        this._logger = _logger;
        this._item = _item;
        this._shown = _shown;
        this._label = _item.label;
        this._growth = new BarGrowth({
            key: 'top-bar-menus-grow',
            content: () => (isActorValid(this._label) ? this._label : null),
            shown: () => isActorValid(this._label) && this._label.mapped,
            scale: () => 1,
            source: () => this._source(),
            button: () => actorRect(this._source()),
            expand: () => 0,
            radius: () => _settings.get_double('panel-menu-corner-radius'),
            intervalMs: () => _settings.get_int('panel-menu-animation-interval-ms'),
            speed: () => _settings.get_double('panel-menu-morph-speed'),
            // The growth fades the label in and out itself.
            hold: () => this._label.remove_transition('opacity'),
            closed: () => {
                this._setDrawn(false);
                if (!this.showing && isActorValid(this._label))
                    this._label.hide();
            },
        });
        _item.showLabel = () => this._show();
        _item.hideLabel = () => this._hide();
    }

    _source() {
        const item = this._item;
        if (!isActorValid(item))
            return null;
        return item.child && isActorValid(item.child) && item.child.mapped ? item.child : item;
    }

    _show() {
        const animate = St.Settings.get().enable_animations;
        Object.getPrototypeOf(this._item).showLabel.call(this._item);
        this.showing = true;
        if (!isActorValid(this._label) || !this._label.visible)
            return;
        // Dash to Dock leaves a gap between the label and the dock, which the glass would fill.
        const edge = this._growth.edge();
        if (edge) {
            // Not laid out yet: its size still counts the theme's margin.
            const height = this._label.get_preferred_height(-1)[1] - this._label.margin_top - this._label.margin_bottom;
            this._label.y = Math.round(edge.direction < 0 ? edge.y - height : edge.y);
        }
        // Dash to Dock has started its fade, which the growth takes over.
        this._setDrawn(animate ? this._growth.start(true) : this._growth.holdAtRest());
        this._shown(this);
        this.sync();
    }

    _hide() {
        this.showing = false;
        if (this._growth.holding && St.Settings.get().enable_animations && isActorValid(this._label)) {
            this._label.remove_all_transitions();
            if (this._growth.start(false))
                return;
        }
        this._growth.release();
        // Floating, the glass stays while Dash to Dock fades the label out, and sync() takes it away after.
        if (!this._glass)
            this._setDrawn(false);
        if (isActorValid(this._label))
            Object.getPrototypeOf(this._item).hideLabel.call(this._item);
        if (this._glass)
            this._shown(this);
    }

    /** Whether the label has glass of its own, which sync() has to follow while the label fades out. */
    get floating() {
        return this._glass !== null;
    }

    /**
     * At rest, the glass follows the label and the dock, and lets the label go when the dock's glass goes. The label
     * then floats on glass of its own, as the other menus do (enable-extra-menu-glass).
     */
    sync() {
        const label = this._label;
        if (!isActorValid(label))
            return;
        // Not up yet: Dash to Dock has only begun to show it.
        if (this.showing && !label.mapped)
            return;
        const up = label.visible && label.mapped;
        if (this.showing && up && this._growth.holdAtRest()) {
            this._setGlass(false);
            this._setDrawn(true);
            return;
        }
        const own = up && this._settings.get_boolean('enable-extra-menu-glass');
        this._setGlass(own);
        this._setDrawn(own);
        this._glass?.follow(floatingEdge(this._source()));
    }

    _setGlass(on) {
        if (on && !this._glass) {
            try {
                this._glass = new LabelGlass(this._path, this._settings, this._logger, this._label);
            }
            catch (e) {
                this._logger.log(`[Liquid Glass] Could not give a dock app's name glass: ${e}`);
            }
        }
        else if (!on && this._glass) {
            this._glass.destroy();
            this._glass = null;
        }
    }

    // Whether glass, the dock's or its own, is the label's background, rather than the theme's.
    _setDrawn(drawn) {
        if (drawn === this._drawn || !isActorValid(this._label))
            return;
        this._drawn = drawn;
        if (drawn)
            this._label.add_style_class_name(TRANSPARENT);
        else
            this._label.remove_style_class_name(TRANSPARENT);
    }

    cleanup() {
        this._growth.release();
        this._setGlass(false);
        this._setDrawn(false);
        if (isActorValid(this._item)) {
            delete this._item.showLabel;
            delete this._item.hideLabel;
        }
        if (!this.showing && isActorValid(this._label))
            this._label.hide();
    }
}

/**
 * Makes the name labels of the docks' apps grow out of the dock's glass, as the dock's menus do, while
 * dock-menus-grow is on (and growth out of edges as a whole). Otherwise they float above the dock on glass of their
 * own. A dock's items are hooked as the pointer comes onto it: moving from one app to the next,
 * Dash to Dock shows the next name at once.
 */
export class DockLabels {
    _path;
    _settings;
    _logger;
    _items = new Map();
    _scanned = new WeakMap();
    _showing = new Set();
    _eventId = 0;
    _frameSyncId = 0;
    _frameSignalId = 0;

    constructor(_path, _settings, _logger) {
        this._path = _path;
        this._settings = _settings;
        this._logger = _logger;
    }

    setup() {
        this._eventId = global.stage.connect('captured-event', (_stage, event) => {
            const type = event.type();
            if (type === Clutter.EventType.MOTION || type === Clutter.EventType.ENTER)
                this._scan(dashOf(global.stage.get_event_actor(event)));
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _scan(dash) {
        if (!dash)
            return;
        const now = GLib.get_monotonic_time();
        if (now - (this._scanned.get(dash) ?? -Infinity) < RESCAN_MS * 1000)
            return;
        this._scanned.set(dash, now);
        for (const item of dockItems(dash))
            this._hook(item);
    }

    _hook(item) {
        if (this._items.has(item))
            return;
        const growth = new LabelGrowth(this._path, this._settings, this._logger, item, shown => this._follow(shown));
        const destroyId = item.connect('destroy', () => {
            this._items.delete(item);
            this._showing.delete(growth);
            growth.cleanup();
        });
        this._items.set(item, { growth, destroyId });
    }

    // Follows the labels that are up, each frame, until none is.
    _follow(growth) {
        this._showing.add(growth);
        startSyncLoop(this._frameSignalSlot, this._frameSlot, {
            alive: () => this._showing.size > 0,
            honourFreeze: false,
            errorTag: 'DockLabels',
            step: () => {
                for (const label of this._showing) {
                    if (label.showing || label.floating)
                        label.sync();
                    else
                        this._showing.delete(label);
                }
            },
        });
    }

    cleanup() {
        stopStageLoop(this._frameSignalSlot, this._frameSlot);
        global.stage.disconnect(this._eventId);
        for (const [item, { growth, destroyId }] of this._items) {
            item.disconnect(destroyId);
            growth.cleanup();
        }
        this._items.clear();
        this._showing.clear();
    }

    get _frameSlot() {
        return { get: () => this._frameSyncId, set: (id) => { this._frameSyncId = id; } };
    }

    get _frameSignalSlot() {
        return { get: () => this._frameSignalId, set: (id) => { this._frameSignalId = id; } };
    }
}
