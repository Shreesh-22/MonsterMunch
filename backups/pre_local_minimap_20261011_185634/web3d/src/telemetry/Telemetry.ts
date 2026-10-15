/**
 * Research telemetry interface. Anonymous only: no names, emails, or device fingerprints.
 * The default sink is an in-memory mock; a Supabase sink can implement TelemetrySink later
 * (see documentation/SUPABASE_SCHEMA.md). No network calls are made by this file.
 */
import type { Label } from '../ml/types';

export type TelemetryEvent =
  | { type: 'session_start'; appVersion: string; quality: string }
  | { type: 'training_example'; itemId: string; label: Label; features: string[] }
  | { type: 'prediction'; round: number; itemId: string; predicted: Label; confidence: number; correct: boolean }
  | { type: 'retrain'; round: number; exampleCount: number; features: string[] }
  | { type: 'accuracy'; round: number; total: number; correct: number; accuracy: number }
  | { type: 'survey_response'; survey: 'pre' | 'post'; questionId: string; answer: string | number }
  | { type: 'session_end'; durationSec: number };

export interface TelemetryRecord { sessionId: string; at: string; event: TelemetryEvent }

export interface TelemetrySink { write(records: TelemetryRecord[]): Promise<void> }

export class MemorySink implements TelemetrySink {
  readonly records: TelemetryRecord[] = [];
  async write(records: TelemetryRecord[]): Promise<void> { this.records.push(...records); }
}

export class Telemetry {
  private sessionId = '';
  private started = 0;
  private queue: TelemetryRecord[] = [];
  constructor(private sink: TelemetrySink = new MemorySink()) {}

  startSession(meta: { appVersion: string; quality: string }): string {
    this.sessionId = crypto.randomUUID(); // random, not derived from the student or device
    this.started = performance.now();
    this.track({ type: 'session_start', ...meta });
    return this.sessionId;
  }

  track(event: TelemetryEvent): void {
    if (!this.sessionId) return;
    this.queue.push({ sessionId: this.sessionId, at: new Date().toISOString(), event });
    if (this.queue.length >= 20) void this.flush();
  }

  async endSession(): Promise<void> {
    this.track({ type: 'session_end', durationSec: Math.round((performance.now() - this.started) / 1000) });
    await this.flush();
  }

  async flush(): Promise<void> {
    const batch = this.queue.splice(0);
    if (batch.length) await this.sink.write(batch);
  }

  setSink(sink: TelemetrySink): void { this.sink = sink; }
}

export const telemetry = new Telemetry();
