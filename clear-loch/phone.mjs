// Control from a phone on the home network. Off until the person turns it on at the computer.
// One short code pairs one device. Each device then holds its own secret, stored here only as a hash.
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { check, uid } from './projects.mjs';

const cookieName = 'loch_device';
const codeMs = 5 * 60000;
const deviceSeconds = 180 * 24 * 3600; // The cookie and the stored device end together.
const maxTries = 5;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function isPrivate(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
}

// The address of the default route comes first. Connecting a UDP socket sends nothing.
export async function homeAddresses(interfaces = os.networkInterfaces()) {
  const all = Object.entries(interfaces).flatMap(([name, rows]) =>
    (rows || [])
      .filter((r) => r.family === 'IPv4' && !r.internal && isPrivate(r.address))
      .map((r) => ({ name, ip: r.address })),
  );
  const route = await new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const finish = (ip) => {
      try {
        socket.close();
      } catch {}
      resolve(ip);
    };
    socket.once('error', () => finish(''));
    socket.connect(53, '192.0.2.1', () => finish(socket.address().address));
  });
  return all.sort((a, b) => (b.ip === route) - (a.ip === route));
}

export class Phone {
  #server = null;
  #code = null;
  #changing = Promise.resolve();
  // open(gate) returns an http.Server whose requests must pass this gate.
  constructor({ home, open, port, addresses = homeAddresses, now = Date.now }) {
    Object.assign(this, { open, port, addresses, now, error: '', ip: '' });
    this.file = path.join(home, 'phone.json');
    this.data = fs.existsSync(this.file)
      ? JSON.parse(fs.readFileSync(this.file, 'utf8'))
      : { enabled: false, address: '', devices: [] };
  }
  save() {
    const tmp = this.file + '.' + uid() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  async view() {
    const live = this.#code && this.#code.until > this.now();
    return {
      enabled: this.data.enabled,
      url: this.#server ? this.url() : '',
      error: this.error,
      address: this.data.address,
      addresses: await this.addresses(),
      code: live ? this.#code.value : '',
      // The code follows #, so it never appears in a request line.
      qr: live && this.#server ? await QRCode.toString(this.url() + '#' + this.#code.value, { type: 'svg', margin: 2 }) : '',
      until: live ? this.#code.until : 0,
      devices: this.data.devices.map(({ id, name, created, seen }) => ({ id, name, created, seen })),
    };
  }
  url() {
    return 'http://' + this.ip + ':' + this.port() + '/';
  }
  // Start, stop or move the listener so that it matches the settings and the current network.
  sync() {
    return (this.#changing = this.#changing.then(() => this.#sync()));
  }
  async #sync() {
    const list = this.data.enabled ? await this.addresses() : [];
    const ip = (list.find((a) => a.ip === this.data.address) || list[0])?.ip || '';
    if (this.#server && this.ip === ip) return;
    await this.#stop();
    this.error = '';
    if (!this.data.enabled) return;
    if (!ip) {
      this.error = 'Komputer nie ma adresu w sieci domowej. Sprawdź Wi-Fi.';
      return;
    }
    const server = this.open(this);
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(this.port(), ip, resolve);
      });
      this.ip = ip;
      this.#server = server;
      server.on('error', () => {});
    } catch {
      this.error = 'Nie udało się otworzyć adresu w sieci domowej.';
    }
  }
  async #stop() {
    const server = this.#server;
    this.#server = null;
    this.ip = '';
    if (!server) return;
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
  async close() {
    this.data = { ...this.data, enabled: false }; // In memory only. The saved choice stays.
    await this.sync();
  }
  async act({ op, id, address }) {
    if (op === 'on' || op === 'off') {
      this.data.enabled = op === 'on';
      this.#code = null;
      this.save();
      await this.sync();
    } else if (op === 'address') {
      check((await this.addresses()).some((a) => a.ip === address), 'Tego adresu już nie ma. Odśwież widok.');
      this.data.address = address;
      this.save();
      await this.sync();
    } else if (op === 'code') {
      check(this.#server, 'Najpierw włącz dostęp z telefonu.');
      check(this.data.devices.length < 10, 'Usuń nieużywane urządzenie. Limit to 10.');
      this.#code = { value: String(randomInt(1e8)).padStart(8, '0'), until: this.now() + codeMs, tries: 0 };
    } else if (op === 'remove') {
      this.data.devices = this.data.devices.filter((d) => d.id !== id);
      this.save();
    } else check(op === undefined, 'Nieznana operacja.');
    return this.view();
  }
  // A wrong guess counts for everybody, so the code cannot be tried from several addresses.
  pair({ code, name }) {
    const current = this.#code;
    check(current && current.until > this.now(), 'Kod wygasł. Pokaż nowy na komputerze.');
    if (++current.tries >= maxTries) this.#code = null;
    check(typeof code === 'string' && same(code, current.value), 'Zły kod.');
    this.#code = null;
    const secret = randomBytes(32).toString('hex');
    name = typeof name === 'string' ? name.replace(/[^\p{L}\p{N} ._()-]/gu, '').trim().slice(0, 40) : '';
    this.data.devices.push({
      id: uid(),
      name: name || 'Telefon',
      hash: hash(secret),
      created: this.now(),
      seen: this.now(),
    });
    this.save();
    return `${cookieName}=${secret}; Path=/; Max-Age=${deviceSeconds}; HttpOnly; SameSite=Strict`;
  }
  device(req) {
    const secret = new RegExp('(?:^|;\\s*)' + cookieName + '=([a-f0-9]{64})(?:;|$)').exec(req.headers.cookie || '')?.[1];
    if (!secret || !this.data.enabled) return;
    const mark = hash(secret);
    const oldest = this.now() - deviceSeconds * 1000;
    const device = this.data.devices.find((d) => same(d.hash, mark) && d.created > oldest);
    if (device && this.now() - device.seen > 60000) {
      device.seen = this.now();
      this.save();
    }
    return device;
  }
}
