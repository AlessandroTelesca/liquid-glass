const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Every popup floating above a dock at the bottom ends the same gap off the dock's glass. The built module runs with
// the dock stubbed; no GNOME session is needed.
function load(bar) {
  const code = fs.readFileSync(path.join(__dirname, '../liquid-glass@thinkingcoding1231.gmail.com/dist/dockPopups.js'), 'utf8')
    .replace(/^import[\s\S]*?;\n/gm, '').replace(/^export /gm, '');
  return new Function('growthBarCarrying', `${code}\nreturn { DOCK_POPUP_GAP, DOCK_MENU_CLASS, floatingEdge, menuOffsetTo, boxOffsetTo, shiftInto, boxShiftInto };`)(() => bar);
}
const dock = (growDirection, edge) => ({ growDirection, glassEdge: () => edge });
const source = top => ({ get_transformed_position: () => [0, top] });
const popup = rise => {
  const classes = new Set();
  return { classes, add_style_class_name: c => classes.add(c), get_theme_node: () => ({ get_length: () => rise }) };
};

test('a popup above a dock at the bottom ends the gap off its glass', () => {
  const m = load(dock(-1, 1000));
  assert.equal(m.floatingEdge({}), 1000 - m.DOCK_POPUP_GAP);
});

test('a popup that does not open from a dock at the bottom has no edge to rest at', () => {
  assert.equal(load(null).floatingEdge({}), null);
  assert.equal(load(dock(1, 100)).floatingEdge({}), null);
});

test('menus of every kind end at the same edge whatever their arrow rise, expand and source', () => {
  const m = load(dock(-1, 1000));
  const edge = m.floatingEdge({});
  // The box pointer's bottom is at its source's top and the body sits above the arrow; the glass reaches past the box.
  for (const [rise, expand, top] of [[6, 3, 940], [8, 12, 950], [0, 0, 960]]) {
    const p = popup(rise);
    const offset = m.menuOffsetTo(p, source(top), edge - expand);
    assert.equal(top - rise + offset + expand, edge);
    assert.ok(p.classes.has(m.DOCK_MENU_CLASS));
  }
});

// An actor as boxOffsetTo() reads it: its allocation in its parent, its scale and pivot, and a translation it ignores.
const actor = (parent, y1, y2, { scale = 1, pivot = 0, ty = 0 } = {}) => ({
  get_parent: () => parent,
  get_allocation_box: () => ({ y1, y2 }),
  get_scale: () => [scale, scale],
  pivot_point: { y: pivot },
  translation_y: ty,
});

test('a menu box is moved to end at the edge from where it is laid out, whatever moved its box pointer', () => {
  const m = load(dock(-1, 1000));
  const stage = actor(null, 0, 1080);
  // The box pointer is laid out 470 px down and slid 30 px by an open animation; the box sits 10 px into it.
  const pointer = actor(stage, 470, 1020, { ty: 30 });
  const box = actor(pointer, 10, 535, { ty: -9 });
  assert.equal(m.boxOffsetTo(box, 1000), 1000 - (470 + 535));
});

test('a scaled box pointer scales the move of the box in it', () => {
  const m = load(dock(-1, 1000));
  const stage = actor(null, 0, 1080);
  // Scaled to half from its top: the box's bottom, 500 px into it, is 250 px below its top.
  const pointer = actor(stage, 400, 1000, { scale: 0.5, pivot: 0 });
  const box = actor(pointer, 0, 500);
  const offset = m.boxOffsetTo(box, 700);
  assert.equal(400 + (500 + offset) * 0.5, 700);
});

test('a span inside the range stays, one past an edge is moved in, and a wider one keeps its start in', () => {
  const m = load(null);
  assert.equal(m.shiftInto(100, 500, 0, 1920), 0);
  assert.equal(m.shiftInto(1150, 1926, 18, 1902), 1902 - 1926);
  assert.equal(m.shiftInto(-10, 300, 18, 1902), 28);
  assert.equal(m.shiftInto(0, 2000, 18, 1902), 18);
});

test('a menu box at the end of a dock is moved in from where it is laid out, with its glass, on a scaled box pointer', () => {
  const m = load(null);
  const span = (parent, x1, x2, { scale = 1, pivot = 0 } = {}) => ({
    get_parent: () => parent, get_allocation_box: () => ({ x1, x2 }), get_scale: () => [scale, scale], pivot_point: { x: pivot },
  });
  const stage = span(null, 0, 1920);
  // The shell put the box pointer 6 px off the right edge; the glass reaches 12 px past the box.
  const box = span(span(stage, 1138, 1914), 0, 776);
  const offset = m.boxShiftInto(box, 0, 18, 1902);
  assert.equal(1138 + 776 + offset + 12, 1920 - 6);
  // An x offset already set counts: the box is moved only as far as it is still out.
  assert.equal(m.boxShiftInto(box, -4, 18, 1902), offset);
  // Scaled to 0.99 around its middle, the box ends 3.88 px short of where it is laid out, and its move is scaled too.
  const scaled = span(span(stage, 1138, 1914, { scale: 0.99, pivot: 0.5 }), 0, 776);
  const shifted = m.boxShiftInto(scaled, 0, 18, 1902);
  assert.ok(Math.abs(1138 + 388 + 388 * 0.99 + shifted * 0.99 - 1902) < 1e-9);
});
