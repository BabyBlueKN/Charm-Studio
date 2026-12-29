/** A pretended printer for the tests: it answers on this computer as a Bambu Lab printer does, and writes down all that it is told. Its certificate is made anew each time. */
import { generateKeyPairSync, sign } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createServer, type TLSSocket } from 'node:tls';
import { packet, packets } from './mqttListen';

const der = (tag: number, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts), n = body.length;
  return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), body]);
};
/** Self-signed, made out to one name. */
export function pretendCertificate(name: string): { key: string; cert: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const ecdsaSha256 = der(0x30, der(6, Buffer.from('2a8648ce3d040302', 'hex'))), who = der(0x30, der(0x31, der(0x30, der(6, Buffer.from('550403', 'hex')), der(0x0c, Buffer.from(name)))));
  const inner = der(0x30, der(2, Buffer.from([1])), ecdsaSha256, who, der(0x30, der(0x17, Buffer.from('250101000000Z')), der(0x17, Buffer.from('490101000000Z'))), who, publicKey.export({ type: 'spki', format: 'der' }));
  const cert = der(0x30, inner, ecdsaSha256, der(3, Buffer.from([0]), sign('sha256', inner, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----\n` };
}

export interface Pretended {
  port: number;
  /** Everything that was published to it. */
  told: { topic: string; message: string }[];
  /** The access codes it was given. */
  codes: string[];
  joined: () => number;
  report: (print: object) => void;
  /** What it shows, for its camera. */
  certificate: { key: string; cert: string };
  /** Any message to any topic, and any bytes at all: as something that is no printer could. */
  publish: (topic: string, message: object) => void;
  raw: (bytes: Buffer) => void;
  close: () => Promise<void>;
}
export async function pretendPrinter({ serial, code, first, named = serial, port = 0, joins = true }: { serial: string; code: string; /** What it says when it is asked for everything. Null: nothing. */ first: object | null; /** The name on its certificate. */ named?: string; port?: number; /** Whether it says yes when somebody wants its reports. */ joins?: boolean }): Promise<Pretended> {
  const certificate = pretendCertificate(named), told: Pretended['told'] = [], codes: string[] = [], on = new Set<TLSSocket>();
  const topicOf = (t: string): Buffer => { const b = Buffer.from(t), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
  const say = (s: TLSSocket, print: object): void => void s.write(packet(0x30, topicOf(`device/${serial}/report`), Buffer.from(JSON.stringify({ print }))));
  const server = createServer(certificate, (s) => {
    let rest: Buffer = Buffer.alloc(0);
    on.add(s);
    s.on('close', () => on.delete(s)).on('error', () => undefined).on('data', (d: Buffer) => {
      const got = packets(Buffer.concat([rest, d]), 1e6);
      rest = Buffer.from(got.rest);
      for (const { head, body } of got.found) {
        const kind = head >> 4;
        if (kind === 1) {
          const texts: string[] = [];
          for (let at = 10; at < body.length;) { const n = body.readUInt16BE(at); texts.push(body.toString('utf8', at + 2, at + 2 + n)); at += 2 + n; }
          codes.push(texts[2]!);
          s.write(Buffer.from([0x20, 2, 0, texts[1] === 'bblp' && texts[2] === code ? 0 : 5]));
        } else if (kind === 8) { if (joins) s.write(Buffer.from([0x90, 3, body[0]!, body[1]!, 0])); }
        else if (kind === 12) s.write(Buffer.from([0xd0, 0]));
        else if (kind === 3) {
          const n = body.readUInt16BE(0), message = body.toString('utf8', 2 + n);
          told.push({ topic: body.toString('utf8', 2, 2 + n), message });
          if (first && message.includes('pushall')) say(s, first);
        }
      }
    });
  });
  server.on('tlsClientError', () => undefined);
  await new Promise<void>((done) => { server.listen(port, '127.0.0.1', done); });
  return {
    certificate, port: (server.address() as AddressInfo).port, told, codes, joined: () => on.size, report: (print) => { for (const s of on) say(s, print); },
    publish: (topic, message) => { for (const s of on) s.write(packet(0x30, topicOf(topic), Buffer.from(JSON.stringify(message)))); }, raw: (bytes) => { for (const s of on) s.write(bytes); },
    close: () => new Promise((done) => { for (const s of on) s.destroy(); server.close(() => done()); }),
  };
}

export interface PretendedCamera { port: number; /** All that it was sent, by each that came. */ got: Buffer[]; joined: () => number; show: (jpeg: Buffer) => void; close: () => Promise<void> }
/** Its camera. A picture goes out in pieces, as over a real network. */
export async function pretendCamera(certificate: Pretended['certificate'], code: string): Promise<PretendedCamera> {
  const got: Buffer[] = [], on = new Set<TLSSocket>();
  let last: Buffer | null = null;
  const send = (s: TLSSocket, jpeg: Buffer): void => {
    const head = Buffer.alloc(16);
    head.writeUInt32LE(jpeg.length, 0);
    const all = Buffer.concat([head, jpeg]);
    for (const [a, b] of [[0, 3], [3, 40], [40, all.length]] as const) if (a < all.length) s.write(all.subarray(a, b));
  };
  const server = createServer(certificate, (s) => {
    const k = got.push(Buffer.alloc(0)) - 1;
    let in_ = false;
    s.on('close', () => on.delete(s)).on('error', () => undefined).on('data', (d: Buffer) => {
      got[k] = Buffer.concat([got[k]!, d]);
      if (in_ || got[k].length < 80) return;
      if (got[k].toString('latin1', 48, 80).replace(/\0+$/, '') !== code) return void s.destroy();
      in_ = true;
      on.add(s);
      if (last) send(s, last);
    });
  });
  server.on('tlsClientError', () => undefined);
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  return { port: (server.address() as AddressInfo).port, got, joined: () => on.size, show: (jpeg) => { last = jpeg; for (const s of on) send(s, jpeg); }, close: () => new Promise((done) => { for (const s of on) s.destroy(); server.close(() => done()); }) };
}
