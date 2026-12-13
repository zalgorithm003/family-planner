import type { Config } from './config.js';
import type { Db } from './db/connection.js';
import type { Clock } from './lib/clock.js';

export interface Logger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export type ChangeListener = (event: { revision: number; scope: string }) => void;

export class EventBus {
  private listeners = new Set<ChangeListener>();
  private revision = Date.now();

  get current(): number {
    return this.revision;
  }
  emit(scope: string): void {
    this.revision += 1;
    for (const l of this.listeners) l({ revision: this.revision, scope });
  }
  subscribe(l: ChangeListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

export interface AppContext {
  db: Db;
  clock: Clock;
  config: Config;
  bus: EventBus;
  log: Logger;
}

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };
