'use strict';
// Which IP addresses count as "this computer or a local network". An online AI provider must resolve to a public
// address only, so a typed or pasted address cannot make Molecule Studio send data (and the API key) into the
// user's own network (router, printer, NAS, cloud metadata service).
const net = require('node:net');

const V4_PRIVATE = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

const v4Number = address => address.split('.').reduce((n, part) => n * 256 + Number(part), 0);

function isLocalV4(address) {
  const value = v4Number(address);
  return V4_PRIVATE.some(
    ([base, bits]) => Math.floor(value / 2 ** (32 - bits)) === Math.floor(v4Number(base) / 2 ** (32 - bits)),
  );
}

/** The 8 groups of an IPv6 address as numbers (handles "::" and an embedded IPv4 tail). */
function v6Groups(address) {
  let text = address.toLowerCase().replace(/%.*$/, '');
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    const n = v4Number(v4[1]);
    text = text.slice(0, -v4[1].length) + Math.floor(n / 65536).toString(16) + ':' + (n % 65536).toString(16);
  }
  const [head, tail] = text.split('::');
  const part = s => (s ? s.split(':').map(g => parseInt(g, 16) || 0) : []);
  const front = part(head),
    back = tail === undefined ? [] : part(tail);
  return [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill(0), ...back].slice(0, 8);
}

function isLocalV6(address) {
  const g = v6Groups(address);
  if (g.every(x => x === 0)) return true; // ::
  if (g.slice(0, 7).every(x => x === 0) && g[7] === 1) return true; // ::1
  // IPv4-mapped (::ffff:a.b.c.d), IPv4-compatible and NAT64 (64:ff9b::a.b.c.d): judge the IPv4 address.
  const embedded = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  if (g.slice(0, 5).every(x => x === 0) && (g[5] === 0xffff || g[5] === 0)) return isLocalV4(embedded);
  if (g[0] === 0x64 && g[1] === 0xff9b) return isLocalV4(embedded);
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  return false;
}

/** True for loopback, private, link-local, carrier-grade NAT, reserved and multicast addresses. */
function isLocalAddress(address) {
  const kind = net.isIP(
    String(address)
      .replace(/^\[|\]$/g, '')
      .replace(/%.*$/, ''),
  );
  if (kind === 4) return isLocalV4(address);
  if (kind === 6) return isLocalV6(String(address).replace(/^\[|\]$/g, ''));
  return true; // not an address at all: treat as unsafe
}

module.exports = { isLocalAddress };
