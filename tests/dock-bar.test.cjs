const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadModule } = require('./helpers/load-module.cjs');

const dist = path.join(__dirname, '../liquid-glass@thinkingcoding1231.gmail.com/dist');
const { dockBarOrder, splitDockBar, dockBarCss, floatingDockBarFit, DOCK_BAR_CLASS } = loadModule(path.join(dist, 'dockBar.js'), {
  Main: {}, St: {}, ExtensionState: { ACTIVE: 1 }, AdaptiveTextColor: class { },
});

const button = (role, side, index) => ({ role, side, index });

test('buttons the order does not list yet go next to the apps, on their side of the top bar and in its order', () => {
  const order = dockBarOrder(['activities', 'apps', 'quickSettings', 'dateMenu'], [
    button('quickSettings', 'right', 3), button('vitals', 'right', 1), button('keyboard', 'right', 2),
    button('activities', 'left', 0), button('appMenu', 'left', 1), button('dateMenu', 'right', 0),
  ]);
  assert.deepEqual(order, ['activities', 'appMenu', 'apps', 'vitals', 'keyboard', 'quickSettings', 'dateMenu']);
});

test('an order without the apps gets them at its end, and tray icons are never written into it', () => {
  const order = dockBarOrder(['dateMenu'], [button('appindicator-:1.42', 'right', 0), button('dateMenu', 'right', 1)]);
  assert.deepEqual(order, ['dateMenu', 'apps']);
});

test('the order splits at the apps, with unlisted tray icons first on the right', () => {
  const entries = ['quickSettings', 'appindicator-:1.42', 'dateMenu', 'activities'].map(role => ({ role }));
  const { left, right } = splitDockBar(['dateMenu', 'activities', 'apps', 'quickSettings'], entries);
  assert.deepEqual(left.map(entry => entry.role), ['dateMenu', 'activities']);
  assert.deepEqual(right.map(entry => entry.role), ['appindicator-:1.42', 'quickSettings']);
});

test('the generated rules give a button its borders inside its padding and the theme\'s text color', () => {
  const css = dockBarCss(10, 18, '36, 31, 49');
  const rule = selector => css.split('}\n').find(block => block.startsWith(`${selector} {`));
  const button = rule(`.${DOCK_BAR_CLASS} .panel-button`);
  assert.match(button, /color: rgb\(36, 31, 49\);/);
  assert.match(button, /border: 10px solid transparent;/);
  assert.match(button, /-natural-hpadding: 20px;/);
  assert.match(button, /-minimum-hpadding: 15px;/);
  // The clock's borders are on its label, so its highlight is the label's.
  assert.match(rule(`.${DOCK_BAR_CLASS} .panel-button.clock-display`), /border: 0px solid transparent;/);
  assert.match(rule(`.${DOCK_BAR_CLASS} .panel-button.clock-display .clock`), /border: 10px solid transparent;/);
  assert.match(css, /screen-sharing-indicator \{\n  border: 18px solid transparent;/);
});

test('the room beside a button\'s content can be given', () => {
  const css = dockBarCss(12, 15, '255, 255, 255', 5);
  assert.match(css, /\.panel-button \{\n  color: rgb\(255, 255, 255\);\n  border: 12px solid transparent;\n  -natural-hpadding: 17px;\n  -minimum-hpadding: 15px;/);
});

test('on a floating dock the buttons\' highlights are as high as an app\'s and level with it', () => {
  // A box 58 px high, an app's highlight 34 px high from 10 px down: the dock's glass is centered on the apps.
  const fit = floatingDockBarFit([0, 58], [10, 44]);
  assert.deepEqual(fit, { border: 12, small: 15, room: 5, shift: -2 });
  const top = fit.shift + fit.border, bottom = 58 + fit.shift - fit.border;
  assert.deepEqual([top, bottom], [10, 44]);
  // A status icon (16 px, 4 px margins) has as much room beside it as above and below it.
  assert.equal(fit.room + 4, (bottom - top - 16) / 2);
});

test('a box lower than an app\'s highlight leaves the buttons no border, and a low highlight no room', () => {
  assert.deepEqual(floatingDockBarFit([5, 37], [3, 37]), { border: 0, small: 3, room: 5, shift: -1 });
  assert.equal(floatingDockBarFit([0, 30], [5, 25]).room, 0);
});
