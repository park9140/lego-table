import type { LegoTableConfig } from './params';
import type { PartId } from './parts';
import type { SerializedPartMesh, WorkerRequest, WorkerResponse } from './cadWorker';

export type { SerializedPartMesh };

interface PendingRequest<T> {
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
  onProgress?: (completed: number, total: number, currentPart: PartId) => void;
}

class CadWorkerClient {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private pending = new Map<number, PendingRequest<unknown>>();
  private readyResolve: (() => void) | null = null;
  private readyPromise: Promise<void> | null = null;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    this.readyPromise = new Promise<void>((res) => {
      this.readyResolve = res;
    });

    this.worker = new Worker(new URL('./cadWorker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'ready') {
        this.readyResolve?.();
        return;
      }
      if (msg.type === 'progress') {
        const entry = this.pending.get(msg.requestId);
        entry?.onProgress?.(msg.completed, msg.total, msg.currentPart);
        return;
      }
      if (msg.type === 'error') {
        if (msg.requestId !== undefined) {
          const entry = this.pending.get(msg.requestId);
          if (entry) {
            this.pending.delete(msg.requestId);
            entry.reject(new Error(msg.message));
          }
        } else {
          console.error('CAD worker init error:', msg.message);
        }
        return;
      }
      if (msg.type === 'buildAllResult' || msg.type === 'exportResult') {
        const entry = this.pending.get(msg.requestId);
        if (entry) {
          this.pending.delete(msg.requestId);
          entry.resolve(msg);
        }
      }
    };

    this.worker.onerror = (err) => {
      console.error('CAD worker fatal error:', err);
    };

    return this.worker;
  }

  async waitReady(): Promise<void> {
    this.ensureWorker();
    await this.readyPromise;
  }

  async buildAll(
    config: LegoTableConfig,
    onProgress?: (completed: number, total: number, currentPart: PartId) => void
  ): Promise<{ parts: Partial<Record<PartId, SerializedPartMesh>>; elapsedMs: number }> {
    const worker = this.ensureWorker();
    const requestId = this.nextRequestId++;
    const res = await new Promise<Extract<WorkerResponse, { type: 'buildAllResult' }>>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (v: unknown) => void,
        reject,
        onProgress,
      });
      worker.postMessage({ type: 'buildAll', requestId, config } satisfies WorkerRequest);
    });
    return { parts: res.parts, elapsedMs: res.elapsedMs };
  }

  async exportPart(
    config: LegoTableConfig,
    partId: PartId,
    format: 'stl' | 'step' | '3mf'
  ): Promise<{ filename: string; blob: Blob }> {
    const worker = this.ensureWorker();
    const requestId = this.nextRequestId++;
    const res = await new Promise<Extract<WorkerResponse, { type: 'exportResult' }>>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      worker.postMessage({ type: 'exportPart', requestId, config, partId, format } satisfies WorkerRequest);
    });
    return { filename: res.filename, blob: res.blob };
  }

  async exportAllZip(
    config: LegoTableConfig,
    onProgress?: (completed: number, total: number, currentPart: PartId) => void
  ): Promise<{ filename: string; blob: Blob }> {
    const worker = this.ensureWorker();
    const requestId = this.nextRequestId++;
    const res = await new Promise<Extract<WorkerResponse, { type: 'exportResult' }>>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (v: unknown) => void,
        reject,
        onProgress,
      });
      worker.postMessage({ type: 'exportAllZip', requestId, config } satisfies WorkerRequest);
    });
    return { filename: res.filename, blob: res.blob };
  }
}

export const cadClient = new CadWorkerClient();
