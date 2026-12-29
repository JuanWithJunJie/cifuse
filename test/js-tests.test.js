import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyze} from '../src/engine.js';

const scan = (text, options) => analyze([{name: 'js.log', text}], options);
const fixture = readFileSync(new URL('./fixtures/js-test-failures.txt', import.meta.url), 'utf8');
const js = report => report.findings.filter(f => f.rule === 'js-test-failure');

test('groups Vitest and Jest failures by test, with file, line and assertion', () => {
  const report = scan(fixture);
  // The same test reported by both runners is one group counted twice.
  assert.deepEqual(js(report).map(f => f.count), [2, 1, 1]);
  assert.match(js(report)[0].evidence, /src\/cart\.test\.ts:12 .*cart > adds items: AssertionError: expected 3 to be 2/);
  assert.match(js(report)[1].evidence, /src\/cart\.test\.ts:20 .*cart > removes items/);
  assert.match(js(report)[2].evidence, /src\/broken\.test\.ts/);
  // No separate findings for the FAIL / Expected / Received restatements.
  assert.equal(report.findings.filter(f => /^(Expected|Received):/.test(f.evidence)).length, 0);
});

test('keeps a more specific diagnosis below a suite failure visible', () => {
  const report = scan(fixture);
  assert.ok(report.findings.some(f => f.rule === 'missing-module'));
});

test('does not treat mentions of FAIL or passing runs as failures', () => {
  assert.equal(js(scan('FAIL is a word\nTest Suites: 1 passed, 1 total\nTests: 3 passed')).length, 0);
  assert.equal(js(scan('PASS src/cart.test.ts\n  ● Console\n    log output')).length, 0);
});

test('localizes the rule title and hint', () => {
  const report = scan(fixture, {lang: 'pt-BR'});
  assert.equal(js(report)[0].title, 'Falha de teste Vitest / Jest');
});
