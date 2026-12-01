const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// With growth out of edges off, the dock's names, previews and menus stay and float with glass of their own. The
// built modules run with the shell's actors stubbed; no GNOME session is needed.
function loadClass(file, name, bindings) {
  const code = fs.readFileSync(path.join(__dirname, '../liquid-glass@thinkingcoding1231.gmail.com/dist', file), 'utf8')
    .replace(/^import[\s\S]*?;\n/gm, '').replace(/export class /g, 'class ');
  return new Function(...Object.keys(bindings), `${code}\nreturn ${name};`)(...Object.values(bindings));
}
class Signals {
  handlers = new Map();
  next = 1;
  connect(name, fn) { const id = this.next++; this.handlers.set(id, { name, fn }); return id; }
  disconnect(id) { assert.ok(this.handlers.delete(id), `unknown signal ${id}`); }
  emit(name, ...args) { for (const h of [...this.handlers.values()]) if (h.name === name) h.fn(this, ...args); }
}
class Settings extends Signals {
  values = { 'grow-out-of-edges': false, 'dock-menus-grow': true, 'dock-window-previews': true,
    'enable-extra-menu-glass': true, 'panel-menu-tint-color': '#ffffff' };
  get_boolean(k) { return this.values[k] ?? false; }
  get_string(k) { return this.values[k]; }
  get_int() { return 10; }
  get_double() { return 0.1; }
  set(k, value) { this.values[k] = value; this.emit(`changed::${k}`); }
}
class Widget {
  classes = new Set(); mapped = true; visible = true; parent = null; children = [];
  constructor(name = '') { this.name = name; }
  get_name() { return this.name; }
  get_parent() { return this.parent; }
  get_children() { return this.children; }
  connect() { return 1; }
  disconnect() {}
  add(child) { child.parent = this; this.children.push(child); return child; }
  add_child(child) { this.add(child); }
  add_style_class_name(name) { this.classes.add(name); }
  remove_style_class_name(name) { this.classes.delete(name); }
  has_style_class_name(name) { return this.classes.has(name); }
}
class Label extends Widget {}

function labelFixture(growing, floatingEdge = () => null) {
  const settings = new Settings();
  const glasses = [];
  class Glass {
    visible = false; opacity = 0; destroyed = false;
    constructor(params) { this.params = params; glasses.push(this); }
    setPadding() {} setIsDock() {} setShadowMaxRadius() {} setTintColor() {} setTintStrength() {} setBlurRadius() {}
    setBrightness() {} setContrast() {} setSaturation() {} setCornerRadius() {} setResolution() {}
    setGlassGeometry(...rect) { this.geometry = rect; } syncSources() {} cleanup() {}
    show() { this.visible = true; } hide() { this.visible = false; } destroy() { this.destroyed = true; }
    get_next_sibling() { return null; }
  }
  const uiGroup = new Widget('uiGroup');
  uiGroup.set_child_below_sibling = () => {};
  const monitor = { x: 0, y: 0, width: 1920, height: 1080 };
  const steps = [];
  let stage;
  const dash = new Widget('dashtodockDashContainer');
  // Dash to Dock's methods are the class's own, which the patched ones on the instance call.
  class Item extends Widget {
    label = new Label(); child = null;
    showLabel() { this.label.visible = this.label.mapped = true; }
    hideLabel() { this.label.visible = this.label.mapped = false; }
  }
  const item = dash.add(new Item());
  item.label.get_transformed_position = () => [item.label.alloc.x1, item.label.alloc.y1];
  // Where the label was put, and the box it is laid out in: Dash to Dock moves it before the next layout pass.
  item.label.x = 100; item.label.y = 900;
  item.label.alloc = { x1: 100, y1: 900, w: 80, h: 24 };
  item.label.get_allocation_box = () => ({
    x1: item.label.alloc.x1, y1: item.label.alloc.y1,
    get_width: () => item.label.alloc.w, get_height: () => item.label.alloc.h,
  });
  item.label.get_paint_opacity = () => 255;
  uiGroup.add(item.label);
  const C = loadClass('dockLabels.js', 'DockLabels', {
    Clutter: { EventType: { MOTION: 1, ENTER: 2 }, EVENT_PROPAGATE: false },
    GLib: { get_monotonic_time: () => 1e12 },
    St: { Label, Settings: { get: () => ({ enable_animations: false }) } },
    Main: { layoutManager: { uiGroup, findMonitorForActor: () => monitor } },
    global: { stage: { connect: (_n, fn) => { stage = fn; return 1; }, disconnect() {},
      get_event_actor: () => item } },
    isActorValid: actor => !!actor, ensureGlassAllocated() {}, placeScreenGlass() {},
    dashOf: actor => (actor === item ? dash : null), GLASS_SHADOW_MAX_RADIUS: 180, floatingEdge,
    startSyncLoop: (_s, _f, loop) => { steps.push(loop); }, stopStageLoop() {}, hexToColorArray: () => [1, 1, 1],
    BarGrowth: class {
      holding = false;
      edge() { return null; } start() { return false; } holdAtRest() { return growing.value; } release() {}
    },
    BackdropGlass: Glass,
  });
  const labels = new C('', settings, { log() {} });
  labels.setup();
  stage({}, { type: () => 1 });
  const frame = () => steps.at(-1)?.step();
  return { settings, glasses, item, labels, frame, steps };
}

test('a name label floats on glass of its own while nothing grows out of the dock', () => {
  const f = labelFixture({ value: false });
  f.item.showLabel();
  assert.equal(f.glasses.length, 1);
  assert.equal(f.glasses[0].visible, true);
  assert.equal(f.glasses[0].params.owner, 'dock-label');
  assert.ok(f.item.label.classes.has('liquid-glass-transparent'));
  f.item.hideLabel();
  // Dash to Dock fades it out first: the glass stays until the label is gone.
  f.item.label.visible = f.item.label.mapped = true;
  f.frame();
  assert.equal(f.glasses[0].destroyed, false);
  f.item.label.visible = f.item.label.mapped = false;
  f.frame();
  assert.equal(f.glasses[0].destroyed, true);
  assert.ok(!f.item.label.classes.has('liquid-glass-transparent'));
});

test('a name label grown out of the dock has no glass of its own, and floats once the dock lets go', () => {
  const growing = { value: true };
  const f = labelFixture(growing);
  f.item.showLabel();
  assert.equal(f.glasses.length, 0);
  growing.value = false;
  f.frame();
  assert.equal(f.glasses.length, 1);
  growing.value = true;
  f.frame();
  assert.equal(f.glasses[0].destroyed, true);
  assert.ok(f.item.label.classes.has('liquid-glass-transparent'));
});

test('a name label keeps the theme\'s look when the menus have no glass', () => {
  const f = labelFixture({ value: false });
  f.settings.values['enable-extra-menu-glass'] = false;
  f.item.showLabel();
  assert.equal(f.glasses.length, 0);
  assert.ok(!f.item.label.classes.has('liquid-glass-transparent'));
});

function previewFixture() {
  const settings = new Settings();
  let stage;
  const timers = [];
  const dash = new Widget('dashtodockDashContainer');
  const C = loadClass('dockPreviews.js', 'DockPreviews', {
    Clutter: { EventType: { MOTION: 1, ENTER: 2, BUTTON_PRESS: 3, TOUCH_BEGIN: 4 }, EVENT_PROPAGATE: false,
      ModifierType: { BUTTON1_MASK: 1, BUTTON2_MASK: 2, BUTTON3_MASK: 4 } },
    GLib: { timeout_add: (_p, _ms, fn) => timers.push(fn), PRIORITY_DEFAULT: 0, SOURCE_CONTINUE: true, SOURCE_REMOVE: false,
      Source: { remove() {} }, filename_to_uri: p => p, build_filenamev: p => p.join('/') },
    BoxPointer: { PopupAnimation: { NONE: 0, FULL: 1 } },
    Main: { modalCount: 0, extensionManager: { lookup: () => null } },
    global: { stage: { connect: (_n, fn) => { stage = fn; return 1; }, disconnect() {}, get_event_actor: () => dash } },
    isActorValid: actor => !!actor, dashOf: actor => actor,
    EDGE_GROWTH_KEY: 'grow-out-of-edges',
  });
  const previews = new C(settings, { error() {} });
  previews.setup();
  previews._menuClass = class {};
  return { settings, previews, timers, hover: () => stage({}, { type: () => 1 }) };
}

test('window previews open on hover with growth out of edges off', () => {
  const f = previewFixture();
  assert.equal(f.settings.get_boolean('grow-out-of-edges'), false);
  assert.equal(f.previews._enabled, true);
  f.hover();
  assert.equal(f.timers.length, 1);
});

test('window previews stay away while their own switch is off, whatever the master says', () => {
  const f = previewFixture();
  f.settings.values['grow-out-of-edges'] = true;
  f.settings.values['dock-window-previews'] = false;
  assert.equal(f.previews._enabled, false);
  f.hover();
  assert.equal(f.timers.length, 0);
});

test('open window previews close when growth out of edges or the dock\'s menus flip, to open again the other way', () => {
  const f = previewFixture();
  let closed = 0;
  f.previews._close = () => { closed++; };
  f.settings.set('grow-out-of-edges', true);
  f.settings.set('dock-menus-grow', false);
  assert.equal(closed, 2);
});

function dockMenuFixture(settings) {
  class Popup {}
  class Actor {}
  class Widget extends Actor { classes = new Set(['dock-app-menu']); has_style_class_name(n) { return this.classes.has(n); } connect() { return 1; } disconnect() {} }
  const uiGroup = Object.assign(new Signals(), { get_children: () => children });
  const children = [];
  const instances = [];
  class Manager {
    constructor(_p, _s, _l, target) { this.menu = target.menu; this.cleaned = 0; instances.push(this); }
    setup() {} cleanup() { this.cleaned++; }
  }
  const C = loadClass('panelMenuManager.js', 'DockMenuManager', {
    Main: { layoutManager: { uiGroup } }, PopupMenu: { PopupMenu: Popup }, Clutter: { Actor }, St: { Widget },
    UIManager: Manager, GLib: {}, isActorValid: () => true, DOCK_BAR_CLASS: 'dock-bar',
  });
  const manager = new C('', settings, { log() {} });
  manager.setup();
  const open = () => {
    const menu = Object.assign(new Popup(), { box: {}, sourceActor: null });
    const actor = Object.assign(new Widget(), { _delegate: menu });
    menu.actor = actor;
    children.push(actor);
    uiGroup.emit('child-added', actor);
    return menu;
  };
  return { manager, instances, open };
}

test('a dock app menu gets glass of its own with growth out of edges off, by the other menus\' switch', () => {
  const settings = new Settings();
  const f = dockMenuFixture(settings);
  f.open();
  assert.equal(f.instances.length, 1);
  // Growing or floating is decided as it opens, so the glass stays when the settings flip.
  settings.set('dock-menus-grow', false);
  settings.set('grow-out-of-edges', true);
  assert.equal(f.instances[0].cleaned, 0);
  settings.set('enable-extra-menu-glass', false);
  assert.equal(f.instances[0].cleaned, 1);
  f.open();
  assert.equal(f.instances.length, 1);
  f.manager.cleanup();
});

test('a name label has no glass until it is laid out where it was put', () => {
  const f = labelFixture({ value: false });
  const label = f.item.label;
  // Still where it last was, and 10 px of margin taller than it will be.
  label.alloc = { x1: 100, y1: 930, w: 80, h: 34 };
  f.item.showLabel();
  assert.equal(f.glasses[0].visible, false);
  label.alloc = { x1: 100, y1: 900, w: 80, h: 24 };
  f.frame();
  assert.equal(f.glasses[0].visible, true);
  assert.deepEqual(f.glasses[0].geometry?.slice(2), [80 + 40, 24 + 40]);
});

test('a floating name label is moved to rest the dock popups\' gap off the dock once it is laid out', () => {
  const f = labelFixture({ value: false }, () => 1010);
  const label = f.item.label;
  f.item.showLabel();
  // Dash to Dock left it 12 px higher than that, 24 px tall.
  assert.equal(f.glasses[0].visible, false);
  f.frame();
  assert.equal(label.y, 900 + 1010 - (900 + 24));
  assert.equal(f.glasses[0].visible, false);
  label.alloc = { x1: 100, y1: label.y, w: 80, h: 24 };
  f.frame();
  assert.equal(f.glasses[0].visible, true);
  assert.equal(label.y, 986);
});
