const fs = require('fs');
const path = require('path');
const express = require('express');
const { listenOnLoopback, close } = require('./support/listenOnLoopback');

// #21 guard: a backend test that serves HTTP listens on 127.0.0.1 (support/listenOnLoopback).
// supertest's own request(app) listens on every address (::) and sends to 127.0.0.1: another
// program holding that port on 127.0.0.1 then answers instead (a test failing at random in the
// pre-commit hook, 2026-12-12). Every test file Jest runs is scanned (any __tests__ folder, at
// any depth, as jest.config.js's testMatch), comments left out.

const BACKEND = path.join(__dirname, '..');
const HELPER = path.join(__dirname, 'support', 'listenOnLoopback.js');

function testFiles(dir, insideTests = false) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : testFiles(full, insideTests || entry.name === '__tests__');
    return insideTests && entry.name.endsWith('.test.js') ? [full] : [];
  });
}

const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

// What a test file does that goes around 127.0.0.1, in words.
function offences(source) {
  const code = withoutComments(source);
  const out = [];
  if (/require\(\s*['"]supertest(\/[^'"]*)?['"]\s*\)/.test(code) && !/require\(\s*['"][./]*(\.\.\/)*support\/listenOnLoopback['"]\s*\)/.test(code)) {
    out.push('uses supertest without support/listenOnLoopback');
  }
  if (/\brequest\(\s*(app\b|express\s*\()/.test(code)) out.push('request(app): supertest listens on ::');
  for (const [call] of code.matchAll(/\.listen\([^)]*\)/g)) {
    if (!/['"]127\.0\.0\.1['"]/.test(call)) out.push(`${call}: listens on every address`);
  }
  return out;
}

test('the guard catches what it should (probe)', () => {
  expect(offences("const request = require('supertest');")).toHaveLength(1);
  expect(offences("const request = require('supertest');\nconst { listenOnLoopback } = require('./support/listenOnLoopback');")).toEqual([]);
  expect(offences("const request = require('supertest');\nconst { listenOnLoopback } = require('../support/listenOnLoopback');")).toEqual([]);
  // The helper imported, but the app still handed to supertest.
  expect(offences("require('./support/listenOnLoopback'); require('supertest'); await request(app).get('/');")).toHaveLength(1);
  expect(offences('await request(express()).get("/");')).toHaveLength(1);
  expect(offences('await request(server).get("/");')).toEqual([]);
  // A server of its own, on every address.
  expect(offences('const s = app.listen(0);')).toHaveLength(1);
  expect(offences('const s = app.listen();')).toHaveLength(1);
  expect(offences("const s = app.listen(0, '127.0.0.1', done);")).toEqual([]);
  // A comment describes; it doesn't do.
  expect(offences("// supertest's request(app) listens on ::\n/* app.listen(0) */")).toEqual([]);
  expect(offences("const url = 'http://127.0.0.1/x'; // not a comment start")).toEqual([]);
});

test('the guard covers the test files Jest runs (sanity)', () => {
  const files = testFiles(BACKEND).map((file) => path.relative(BACKEND, file));
  expect(files).toEqual(expect.arrayContaining(['__tests__/ratelimiters.test.js', '__tests__/mountSite.test.js']));
});

test('every test serving HTTP listens on 127.0.0.1 through the helper', () => {
  const offenders = testFiles(BACKEND)
    .filter((file) => file !== __filename && file !== HELPER)
    .flatMap((file) => offences(fs.readFileSync(file, 'utf8')).map((what) => `${path.relative(BACKEND, file)}: ${what}`));
  expect(offenders).toEqual([]);
});

test('the helper listens on 127.0.0.1', async () => {
  const server = await listenOnLoopback(express());
  try {
    expect(server.address().address).toBe('127.0.0.1');
  } finally {
    await close(server);
  }
});
