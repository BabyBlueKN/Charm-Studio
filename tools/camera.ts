/**
 * The camera picture of a Bambu Lab A1 or P1 in the home network (W-85, docs/design/PRINTER_LINK.md): the printer sends one JPEG after another
 * over TLS. Only listened to: after signing in nothing more is sent. The others (X2D among them) send video, which this does not read.
 */
import { connect } from 'node:tls';
import { nameOn } from './mqttListen';

export const CAMERA = { port: 6000, /** Bytes of one picture. */ picture: 4 * 2 ** 20, /** Until the next picture (ms). */ answer: 15_000 };
/** Whether this can show its picture, by the name of the model. */
export const hasPictures = (model: string): boolean => /^(bambu lab )?(a1( mini)?|p1[ps])$/i.test(model.trim());

/** The first message: 16 bytes that say what follows, then the user and the access code, each filled up to 32 bytes. */
export function signIn(code: string): Buffer {
  const b = Buffer.alloc(80);
  b.writeUInt32LE(0x40, 0);
  b.writeUInt32LE(0x3000, 4);
  b.write('bblp', 16, 32, 'latin1');
  b.write(code, 48, 32, 'latin1');
  return b;
}
/** The newest whole picture in what has come, and what is left of the next. Each has 16 bytes before it, with its length first. Throws when it is no picture or longer than allowed. */
export function newest(from: Buffer, most = CAMERA.picture): { picture: Buffer | null; rest: Buffer } {
  let at = 0, picture: Buffer | null = null;
  while (at + 16 <= from.length) {
    const size = from.readUInt32LE(at), start = at + 16, end = start + size;
    if (size < 4 || size > most) throw new Error('not a picture');
    if (end > from.length) break;
    if (from.readUInt16BE(start) !== 0xffd8 || from.readUInt16BE(end - 2) !== 0xffd9) throw new Error('not a picture');
    picture = from.subarray(start, end);
    at = end;
  }
  return { picture: picture && Buffer.from(picture), rest: from.subarray(at) };
}

export interface WatchTo {
  address: string; port: number; serial: string;
  code: string;
  /** SHA-256 of the certificate that the printer has shown before (mqttListen.ts). The code goes to this one only. */
  known: string;
  onPicture: (jpeg: Buffer) => void;
  /** Once, when it ends by itself. */
  onLost: () => void;
}
/** Returns what ends it. */
export function watchCamera(to: WatchTo): () => void {
  let ended = false, parts: Buffer[] = [], size = 0, slow: NodeJS.Timeout | undefined;
  // Looked at below, as in mqttListen.ts.
  const socket = connect({ host: to.address, port: to.port, rejectUnauthorized: false, servername: to.serial });
  const end = (lost: boolean): void => {
    if (ended) return;
    ended = true;
    clearTimeout(slow);
    socket.destroy();
    if (lost) to.onLost();
  };
  const wait = (): void => { clearTimeout(slow); slow = setTimeout(() => end(true), CAMERA.answer); slow.unref(); };
  wait();
  socket.once('secureConnect', () => {
    const raw = socket.getPeerX509Certificate();
    if (!raw || nameOn(raw) !== to.serial || raw.fingerprint256 !== to.known) return end(true);
    socket.write(signIn(to.code));
  });
  socket.on('data', (d: Buffer) => {
    if (ended) return;
    parts.push(d);
    size += d.length;
    // A picture comes in many pieces: they are put together only when it is whole.
    const head = parts[0]!.length >= 4 ? parts[0]! : Buffer.concat(parts);
    if (head.length >= 4 && size < 16 + Math.min(head.readUInt32LE(0), CAMERA.picture)) return;
    try {
      const { picture, rest } = newest(Buffer.concat(parts));
      parts = rest.length ? [Buffer.from(rest)] : [];
      size = rest.length;
      if (picture) { wait(); to.onPicture(picture); }
    } catch { end(true); }
  });
  socket.on('error', () => end(true)).on('close', () => end(true));
  return () => end(false);
}
