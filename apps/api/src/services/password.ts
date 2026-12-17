/**
 * Password hashing and checking on a pool of worker threads.
 *
 * bcrypt at cost 12 takes a few hundred milliseconds of CPU per sign-in. Done on the main
 * thread, a 9:30 AM sign-in rush queued every request behind it (p95 of 37 s for 646 people
 * in the Supermology simulation). The pool spreads the work over the machine's cores and
 * keeps the main thread free for everything else. Set PASSWORD_WORKERS=0 to run inline.
 */
import { Worker } from 'worker_threads';
import fs from 'fs';
import os from 'os';
import path from 'path';
import bcrypt from 'bcryptjs';
import { logger } from '../utils/logger';

type Job = { id: number; op: 'hash' | 'compare'; a: string; b: string | number; resolve: (v: any) => void; reject: (e: Error) => void };

const workerFile = path.join(__dirname, 'password-worker.js');
const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const size = process.env.PASSWORD_WORKERS !== undefined
  ? Math.max(0, parseInt(process.env.PASSWORD_WORKERS, 10) || 0)
  : Math.max(1, Math.min(cores, 8));
// Under ts-jest the worker exists only as .ts, so tests run inline.
const usePool = size > 0 && fs.existsSync(workerFile);

let nextId = 1;
const queue: Job[] = [];
const idle: Worker[] = [];
const busy = new Map<Worker, Job>();
let started = false;

function start() {
  if (started) return;
  started = true;
  for (let i = 0; i < size; i++) spawn();
}

function spawn() {
  const w = new Worker(workerFile);
  w.on('message', (msg: { id: number; result?: any; error?: string }) => {
    const job = busy.get(w);
    busy.delete(w);
    if (job) {
      if (msg.error) job.reject(new Error(msg.error));
      else job.resolve(msg.result);
    }
    w.unref();
    idle.push(w);
    pump();
  });
  w.on('error', (err) => {
    logger.error('Password worker failed:', err);
    const job = busy.get(w);
    busy.delete(w);
    const at = idle.indexOf(w);
    if (at >= 0) idle.splice(at, 1);
    if (job) queue.unshift(job); // retry on a fresh worker
    spawn();
    pump();
  });
  // Idle workers must not keep the process alive (a one-off script like
  // create-platform-owner would never exit); busy ones must, or the answer is lost.
  w.unref();
  idle.push(w);
}

function pump() {
  while (idle.length && queue.length) {
    const w = idle.pop()!;
    const job = queue.shift()!;
    busy.set(w, job);
    w.ref();
    w.postMessage({ id: job.id, op: job.op, a: job.a, b: job.b });
  }
}

function run<T>(op: 'hash' | 'compare', a: string, b: string | number): Promise<T> {
  start();
  return new Promise<T>((resolve, reject) => {
    queue.push({ id: nextId++, op, a, b, resolve, reject });
    pump();
  });
}

export function hashPassword(password: string, rounds: number): Promise<string> {
  return usePool ? run<string>('hash', password, rounds) : bcrypt.hash(password, rounds);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return Promise.resolve(false);
  return usePool ? run<boolean>('compare', password, hash) : bcrypt.compare(password, hash);
}
