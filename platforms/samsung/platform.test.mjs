// Samsung (Tizen) adapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../../test/load-browser.mjs';

const Platform = () => loadApp([], { platform: 'samsung' }).Platform;
const same = (actual, expected, msg) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, msg);

test('Samsung remote keys: Return is Back, CH+/CH- and the colour buttons', () => {
  const k = Platform().keys;
  assert.equal(k[10009], 'back', 'Tizen Return/Back');
  assert.equal(k[427], 'chup', 'Tizen ChannelUp');
  assert.equal(k[428], 'chdown', 'Tizen ChannelDown');
  assert.equal(k[405], 'fav', 'Yellow');
});

test('asks the TV for the channel, colour and number buttons', () => {
  const asked = [];
  const win = { tizen: { tvinputdevice: { registerKeyBatch: (names) => asked.push(...names) } } };
  Platform().registerKeys(win);
  same(asked, ['ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
});

test('without a tizen object registering keys does nothing', () => {
  assert.doesNotThrow(() => Platform().registerKeys({}));
});

test('exit uses the Tizen app exit, window.close when there is none', () => {
  let how = '';
  Platform().exit({ close: () => { how = 'close'; },
    tizen: { application: { getCurrentApplication: () => ({ exit: () => { how = 'tizen'; } }) } } });
  assert.equal(how, 'tizen');
  Platform().exit({ close: () => { how = 'close'; } });
  assert.equal(how, 'close');
});

test('a Tizen key-registration error does not stop the app', () => {
  const win = { tizen: { tvinputdevice: { registerKeyBatch: () => { throw new Error('denied'); } } } };
  assert.doesNotThrow(() => Platform().registerKeys(win));
});
