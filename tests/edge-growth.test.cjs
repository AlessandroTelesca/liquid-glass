const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadModule } = require('./helpers/load-module.cjs');

const { edgeGrowth, EDGE_GROWTH_KEY } = loadModule(path.join(__dirname,
  '../liquid-glass@thinkingcoding1231.gmail.com/dist/edgeGrowth.js'));
const settings = values => ({ get_boolean: key => values[key] ?? false });

test('growth out of edges needs both its own setting and the master switch', () => {
  assert.equal(EDGE_GROWTH_KEY, 'grow-out-of-edges');
  assert.equal(edgeGrowth(settings({ [EDGE_GROWTH_KEY]: true, 'dock-attach-to-edge': true }), 'dock-attach-to-edge'), true);
  assert.equal(edgeGrowth(settings({ [EDGE_GROWTH_KEY]: false, 'dock-attach-to-edge': true }), 'dock-attach-to-edge'), false);
  assert.equal(edgeGrowth(settings({ [EDGE_GROWTH_KEY]: true }), 'dock-attach-to-edge'), false);
});
