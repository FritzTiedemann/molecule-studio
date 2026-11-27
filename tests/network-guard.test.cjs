'use strict';
// Online AI providers must resolve to public addresses only (desktop/network-guard.cjs, used by ai-runtime.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isLocalAddress } = require('../desktop/network-guard.cjs');

test('local, private and reserved IPv4 addresses are refused', () => {
  for (const a of [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.178.1',
    '169.254.169.254',
    '100.64.0.1',
    '100.127.255.254',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '198.18.0.1',
  ]) {
    assert.ok(isLocalAddress(a), a);
  }
});

test('public IPv4 addresses pass', () => {
  for (const a of ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '100.63.255.255', '100.128.0.1', '104.18.32.47'])
    assert.ok(!isLocalAddress(a), a);
});

test('IPv6: loopback, unique local, link local, multicast and IPv4-mapped private addresses are refused', () => {
  for (const a of [
    '::1',
    '::',
    'fd00::1',
    'fc12:3456::1',
    'fe80::1%12',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:192.168.0.10',
    '::ffff:7f00:1',
    '64:ff9b::10.0.0.1',
    '[::1]',
  ]) {
    assert.ok(isLocalAddress(a), a);
  }
});

test('public IPv6 addresses pass, also IPv4-mapped public ones', () => {
  for (const a of ['2606:4700:4700::1111', '2a00:1450:4001:82a::200e', '::ffff:8.8.8.8'])
    assert.ok(!isLocalAddress(a), a);
});

test('anything that is not an IP address is treated as unsafe', () => {
  assert.ok(isLocalAddress('example.org'));
  assert.ok(isLocalAddress(''));
});
