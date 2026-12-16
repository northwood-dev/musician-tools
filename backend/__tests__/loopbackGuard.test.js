const fs = require('fs');
const path = require('path');
const net = require('net');
const express = require('express');
const { listenOnLoopback, close } = require('./support/listenOnLoopback');

// #21 guard: a backend test that sends HTTP requests with supertest goes through a server that
// listens on 127.0.0.1 (support/listenOnLoopback). supertest's own request(app) listens on ::
// and sends to 127.0.0.1: another program holding that port on 127.0.0.1 then answers instead
// (a test failing at random in the pre-commit hook, 2026-12-12).

const TESTS = __dirname;
const files = fs.readdirSync(TESTS).filter((name) => name.endsWith('.test.js'));

// A file that requires supertest must also require the loopback helper.
function bareSupertest(source) {
  return /require\(['"]supertest['"]\)/.test(source) && !/require\(['"]\.\/support\/listenOnLoopback['"]\)/.test(source);
}

test('the guard catches what it should (probe)', () => {
  expect(bareSupertest("const request = require('supertest');")).toBe(true);
  expect(bareSupertest("const request = require('supertest');\nconst { listenOnLoopback } = require('./support/listenOnLoopback');")).toBe(false);
  expect(bareSupertest("const express = require('express');")).toBe(false);
});

test('every test using supertest listens on 127.0.0.1 through the helper', () => {
  const offenders = files.filter((name) => bareSupertest(fs.readFileSync(path.join(TESTS, name), 'utf8')));
  expect(offenders).toEqual([]);
});

test('the helper listens on 127.0.0.1, so it never shares a port another program holds there', async () => {
  // A stand-in for that other program: something already listening on 127.0.0.1.
  const other = net.createServer();
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  const server = await listenOnLoopback(express());
  try {
    expect(server.address().address).toBe('127.0.0.1');
    expect(server.address().port).not.toBe(other.address().port);
  } finally {
    await close(server);
    await new Promise((resolve) => other.close(resolve));
  }
});
