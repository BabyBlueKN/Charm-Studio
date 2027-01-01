import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Connect } from 'vite';
import { assistDefaults } from '@charm-studio/defaults';
import { chatCommand, runChat, signedIn, type Agent } from './chatServer.ts';
import { codexCommand } from './codexCommand.ts';
import { askCodex, clearLeft, dropFolder, usedBy, workFolder, type Used } from './pictureHelper.ts';
import { ASSIST_LIMITS, assistPrompt, assistSchema, parseAssist, type AssistReply } from './src/ai/assistContract.ts';

/**
 * AI assist on a planned split (docs/design/AI_ASSIST.md): one question with pictures to the signed-in Claude or Codex, one answer with steps
 * of a fixed list. Neither gets a tool, a file, the web or a setting of the user (`chatCommand`). The page carries the steps out. One question
 * at a time, paired, from this computer only. Nothing is kept.
 */
interface Job { id: string; child: ChildProcess | null; stopped: boolean; finished: number; done?: AssistReply & { used: Used | null }; error?: string }
/** Words for the person. Any other trouble may name a folder of this computer and is not passed on. */
class Say extends Error {}
const KEEP_MS = 10 * 60_000;
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const trouble = (err: string): string => (/usage limit|rate limit|quota/i.test(err) ? 'Its usage limit is reached. Try again later.' : 'It gave no answer that can be used.');

export function assistBridge(pairing: string, local: (req: IncomingMessage) => boolean, run = runChat): Connect.NextHandleFunction {
  const jobs = new Map<string, Job>(), timeoutMs = assistDefaults.roundMinutes * 60_000;
  let active: Job | null = null;
  void clearLeft();

  /** Claude takes the pictures with the question, so that it needs no tool to read a file. */
  const askClaude = (job: Job, dir: string, pictures: readonly Buffer[], prompt: string): Promise<{ said: string; used: Used | null }> => new Promise((done, fail) => {
    const { command, args, env } = chatCommand('Claude');
    const child = spawn(command, [...args, '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'], { cwd: dir, env, windowsHide: true, timeout: timeoutMs, stdio: ['pipe', 'pipe', 'ignore'] });
    let text = '';
    job.child = child;
    child.stdout.setEncoding('utf8').on('data', (d: string) => { text += d; if (text.length > 20 * ASSIST_LIMITS.reply) child.kill(); });
    child.once('error', () => fail(new Say(trouble(''))));
    child.once('close', (code) => {
      job.child = null;
      try {
        const r = JSON.parse(text.trim().split('\n').at(-1)!) as { type?: unknown; is_error?: unknown; result?: unknown; usage?: unknown };
        if (code !== 0 || r.type !== 'result' || r.is_error || typeof r.result !== 'string') throw new Say(trouble(typeof r.result === 'string' ? r.result : ''));
        done({ said: r.result, used: usedBy(r.usage) });
      } catch (e) { fail(e instanceof Say ? e : new Say(trouble(''))); }
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(`${JSON.stringify({ type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [
      ...pictures.flatMap((p, i) => [{ type: 'text', text: `Picture ${i + 1}:` }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.toString('base64') } }]), { type: 'text', text: prompt }] } })}\n`);
  });

  async function work(job: Job, agent: Agent, pictures: readonly Buffer[], prompt: string): Promise<void> {
    let dir = '';
    try {
      if (!await signedIn(agent, run)) throw new Say(`${agent} is not signed in on this computer.`);
      dir = await workFolder('assist');
      if (job.stopped) return;
      let got: { said: string; used: Used | null };
      if (agent === 'Claude') got = await askClaude(job, dir, pictures, prompt);
      else {
        const codex = codexCommand(), images = pictures.map((_, i) => `picture-${i + 1}.jpg`);
        if (!codex) throw new Say('Codex is not installed on this computer.');
        await Promise.all([writeFile(join(dir, 'schema.json'), JSON.stringify(assistSchema)), ...images.map((name, i) => writeFile(join(dir, name), pictures[i]!))]);
        if (job.stopped) return;
        const r = await askCodex(codex, { dir, images, schema: 'schema.json', prompt, timeoutMs, running: (child) => { job.child = child; if (job.stopped) child?.kill(); } });
        if (r.code !== 0) throw new Say(trouble(r.err));
        got = r;
      }
      const reply = parseAssist(got.said, assistDefaults.lineMm);
      if (!reply) throw new Say(trouble(''));
      job.done = { ...reply, used: got.used };
    } catch (e) {
      job.error = e instanceof Say ? e.message : trouble('');
    } finally {
      if (job.stopped) { job.error = 'Stopped.'; delete job.done; }
      job.child = null;
      // The answer is told once the folder is gone and the next question can be taken.
      if (dir) await dropFolder(dir);
      job.finished = Date.now();
      if (active === job) active = null;
    }
  }

  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const end = (code: number, value: object = {}): void => { if (!res.writableEnded) { res.statusCode = code; res.end(JSON.stringify(value)); } };
    if (req.method !== 'POST' || !local(req) || req.headers.authorization !== `Bearer ${pairing}` || req.headers['content-type'] !== 'application/json') return end(403);
    for (const [id, j] of jobs) if (j.finished && Date.now() - j.finished > KEEP_MS) jobs.delete(id);
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > ASSIST_LIMITS.body) return end(413, { reason: 'The pictures are too large.' });
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
      if (data['action'] === 'status' || data['action'] === 'cancel') {
        const job = typeof data['job'] === 'string' ? jobs.get(data['job']) : undefined;
        if (!job) return end(404, { reason: 'This question is not known any more.' });
        if (data['action'] === 'cancel' && !job.finished) { job.stopped = true; job.child?.kill(); }
        return end(200, !job.finished ? { state: 'running' } : job.error ? { state: 'error', reason: job.error } : job.done ? { state: 'done', ...job.done } : { state: 'running' });
      }
      const { agent, facts, pictures } = data, after = data['after'] === true;
      if (data['action'] !== 'start' || (agent !== 'Claude' && agent !== 'Codex') || typeof facts !== 'string' || !facts || facts.length > ASSIST_LIMITS.facts || !Array.isArray(pictures) || !pictures.length || pictures.length > ASSIST_LIMITS.pictures
        || !pictures.every((p): p is string => typeof p === 'string' && p.length <= ASSIST_LIMITS.pictureChars)) return end(400, { reason: 'The question is not complete.' });
      const images = pictures.map((p) => Buffer.from(p, 'base64'));
      if (!images.every((b) => b.subarray(0, JPEG.length).equals(JPEG))) return end(400, { reason: 'The pictures could not be read.' });
      if (active) return end(409, { reason: 'It is still busy with another question.' });
      const job: Job = { id: randomUUID(), child: null, stopped: false, finished: 0 };
      active = job;
      jobs.set(job.id, job);
      void work(job, agent, images, assistPrompt(facts, { ...assistDefaults, after }));
      end(200, { job: job.id });
    } catch { end(400, { reason: 'The question could not be read.' }); }
  };
}
