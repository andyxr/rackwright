import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRel } from '../src/editor/io.ts';

test('artwork paths resolve against the skin file, inside the opened folder', () => {
  assert.equal(resolveRel('design/tracker/Tracker.skin.json', '../../res/Tracker.svg'), 'res/Tracker.svg');
  assert.equal(resolveRel('Tracker.skin.json', 'Tracker.svg'), 'Tracker.svg');
  assert.equal(resolveRel('a/b.skin.json', './img/x.png'), 'a/img/x.png');
  assert.equal(resolveRel('Tracker.skin.json', '../outside.svg'), null);
});
