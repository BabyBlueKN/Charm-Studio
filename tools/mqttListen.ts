/**
 * Listens to a Bambu Lab printer in the home network (W-85, docs/design/PRINTER_LINK.md): the small part of MQTT 3.1.1 that this takes, over
 * TLS. It can subscribe to the printer's reports and ask once for all of them. IT HAS NO WAY TO SEND ANYTHING ELSE: `ASK` is the only
 * message there is, and it is not exported. So nothing that uses this file can start, stop or change a print.
 */
import { X509Certificate } from 'node:crypto';
import { connect, type TLSSocket } from 'node:tls';

/** Asks for the full state. Not a control command: Bambu leaves status messages free (wiki, "Third-party Integration"). */
const ASK = JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall', version: 1, push_target: 1 } });
/** Bytes of one message, seconds between two signs of life, and how long the printer may take to answer (ms). */
export const LISTEN = { message: 512 * 1024, alive: 30, answer: 10_000 };

/** `other`: the certificate names another printer. `changed`: it is not the one from the first time. `code`: the access code is wrong. `unsaved`: its certificate could not be kept. */
export type LostWhy = 'off' | 'code' | 'other' | 'changed' | 'unsaved';
export interface ListenTo {
  address: string;
  port: number;
  serial: string;
  /** The access code of the printer. It is sent to the printer only after its certificate was looked at. */
  code: string;
  /** SHA-256 of the certificate of the first time; null: this is the first time. */
  known: string | null;
  /** The first time only: the certificate is saved, as the only one from now on. Null: it is. The access code waits for that; else it is not sent, and this is why. */
  onCertificate: (print: string) => Promise<'changed' | 'unsaved' | null>;
  /** What came under the printer's own name for its reports, after it had said yes to the question for them. */
  onReport: (message: unknown) => void;
  /** Once, at the end. */
  onLost: (why: LostWhy) => void;
}

const field = (s: string | Buffer): Buffer => { const b = Buffer.from(s as string), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
export function packet(head: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts), size: number[] = [];
  let n = body.length;
  do { size.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n);
  return Buffer.concat([Buffer.from([head, ...size]), body]);
}
/** Takes whole packets off what has come. Throws when one is longer than allowed. */
export function packets(from: Buffer, most: number): { found: { head: number; body: Buffer }[]; rest: Buffer } {
  const found: { head: number; body: Buffer }[] = [];
  let at = 0;
  while (at + 2 <= from.length) {
    let size = 0, k = 1, b: number;
    do {
      if (at + k >= from.length) return { found, rest: from.subarray(at) };
      b = from[at + k]!;
      size += (b & 127) * 128 ** (k - 1);
      k++;
      if (k > 5) throw new Error('not MQTT');
    } while (b & 128);
    if (size > most) throw new Error('too long');
    if (at + k + size > from.length) break;
    found.push({ head: from[at]!, body: from.subarray(at + k, at + k + size) });
    at += k + size;
  }
  return { found, rest: from.subarray(at) };
}

/** Returns what ends it. */
export function listen(to: ListenTo): () => void {
  const reports = `device/${to.serial}/report`;
  /** How far it is: nothing sent yet, signed in, asked for the reports, hears them. Each answer counts once and in its place only. */
  let step: 'before' | 'signed' | 'asked' | 'hears' = 'before';
  let ended = false, rest: Buffer = Buffer.alloc(0), beat: NodeJS.Timeout | undefined, heard = Date.now();
  const socket: TLSSocket = connect({
    host: to.address, port: to.port,
    // The printer's certificate is signed by Bambu Lab, not by an authority that this computer knows, and is made out to the serial number.
    // It is looked at below, before anything secret is sent: right name, and the same one as the first time.
    rejectUnauthorized: false, servername: to.serial,
  });
  const end = (why: LostWhy | null): void => {
    if (ended) return;
    ended = true;
    clearInterval(beat);
    clearTimeout(slow);
    socket.destroy();
    if (why) to.onLost(why);
  };
  const slow = setTimeout(() => end('off'), LISTEN.answer);
  socket.once('secureConnect', () => void (async () => {
    const raw = socket.getPeerX509Certificate();
    if (!raw || nameOn(raw) !== to.serial) return end('other');
    const print = raw.fingerprint256;
    if (to.known !== null && to.known !== print) return end('changed');
    const not = to.known === null ? await to.onCertificate(print).catch(() => 'unsaved' as const) : null;
    if (not) return end(not);
    if (ended) return;
    // User, password and a clean session.
    step = 'signed';
    socket.write(packet(0x10, field('MQTT'), Buffer.from([4, 0xc2, 0, LISTEN.alive * 2]), field(`charm-${process.pid}-${Date.now().toString(36)}`), field('bblp'), field(to.code)));
  })());
  socket.on('data', (d: Buffer) => {
    if (ended) return;
    heard = Date.now();
    try {
      const { found, rest: more } = packets(rest.length ? Buffer.concat([rest, d]) : d, LISTEN.message);
      rest = Buffer.from(more);
      for (const { head, body } of found) {
        if (ended) return;
        const kind = head >> 4;
        if (kind === 2) {
          if (step !== 'signed' || body.length !== 2) return end('off');
          if (body[1] !== 0) return end(body[1] === 4 || body[1] === 5 ? 'code' : 'off');
          step = 'asked';
          socket.write(packet(0x82, Buffer.from([0, 1]), field(reports), Buffer.from([0])));
        } else if (kind === 9) {
          // Only the yes to this one question, once: another would ask for everything again.
          if (step !== 'asked' || body.length !== 3 || body.readUInt16BE(0) !== 1) continue;
          if (body[2]! > 2) return end('off');
          step = 'hears';
          clearTimeout(slow);
          socket.write(packet(0x30, field(`device/${to.serial}/request`), Buffer.from(ASK)));
          beat = setInterval(() => { if (Date.now() - heard > LISTEN.alive * 2500) end('off'); else socket.write(Buffer.from([0xc0, 0])); }, LISTEN.alive * 1000);
          beat.unref();
        } else if (kind === 3) {
          const name = 2 + body.readUInt16BE(0), start = name + ((head >> 1) & 3 ? 2 : 0);
          if (step !== 'hears' || body.toString('utf8', 2, name) !== reports) continue;
          let said: unknown;
          try { said = JSON.parse(body.toString('utf8', start)); } catch { continue; }
          to.onReport(said);
        }
      }
    } catch { end('off'); }
  });
  socket.on('error', () => end('off'));
  socket.on('close', () => end('off'));
  return () => end(null);
}
/** The name a certificate is made out to. */
export const nameOn = (c: X509Certificate): string | undefined => /^CN=(.+)$/m.exec(c.subject)?.[1];
