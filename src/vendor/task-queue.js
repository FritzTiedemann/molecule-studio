(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  class Queue {
    constructor(
      execute,
      {
        matches = () => true,
        maxPending = 6,
        maxResults = 8,
        maxBytes = 96 * 1024 * 1024,
        maxConcurrent = 1,
        lane = () => '',
      } = {},
    ) {
      this.execute = execute;
      this.matches = matches;
      this.maxPending = maxPending;
      this.maxResults = maxResults;
      this.maxBytes = maxBytes;
      this.rows = [];
      this.listeners = new Set();
      this.version = 0;
      this.running = new Set();
      this.maxConcurrent = maxConcurrent;
      this.lane = lane;
      this.serial = 0;
    }
    subscribe = fn => {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    };
    snapshot = () => this.version;
    emit() {
      this.version++;
      for (const f of this.listeners) f();
    }
    submit(action, payload, source, label) {
      if (this.rows.filter(r => ['queued', 'running'].includes(r.status)).length >= this.maxPending)
        throw Error('Die Warteschlange ist voll. Einen Auftrag abwarten oder abbrechen.');
      let resolve, reject;
      const promise = new Promise((a, b) => {
          resolve = a;
          reject = b;
        }),
        row = {
          id: payload.requestId || 'task-' + ++this.serial,
          action,
          payload,
          source,
          label,
          status: 'queued',
          created: Date.now(),
          resolve,
          reject,
        };
      this.rows.push(row);
      this.emit();
      this.pump();
      return { id: row.id, promise };
    }
    pump() {
      while (this.running.size < this.maxConcurrent) {
        const lanes = new Set([...this.running].map(r => this.lane(r))),
          row = this.rows.find(r => r.status === 'queued' && !lanes.has(this.lane(r)));
        if (!row) return;
        this.running.add(row);
        row.status = 'running';
        row.started = Date.now();
        this.emit();
        this.executeRow(row);
      }
    }
    async executeRow(row) {
      try {
        const result = await this.execute(row);
        if (row.status === 'cancelled') return;
        if (!this.matches(row.source)) {
          row.status = 'stale';
          row.message = tr(
            'Die Zeichnung wurde verändert. Ergebnis gehört zum vorherigen Stand.',
            'The drawing has changed. The result belongs to the previous version.',
          );
          row.reject(Error(row.message));
        } else {
          row.status = 'done';
          row.result = result;
          row.bytes = JSON.stringify(result).length * 2;
          row.resolve(result);
        }
      } catch (e) {
        if (row.status !== 'cancelled') {
          row.status = 'error';
          row.message = e?.message || String(e);
          row.reject(e);
        }
      } finally {
        delete row.payload;
        delete row.resolve;
        delete row.reject;
        row.finished = Date.now();
        this.running.delete(row);
        this.trim();
        this.emit();
        this.pump();
      }
    }

    cancel(id, cancelRun = () => {}) {
      const row = this.rows.find(r => r.id === id);
      if (!row || !['queued', 'running'].includes(row.status)) return false;
      const running = row.status === 'running';
      row.status = 'cancelled';
      row.finished = Date.now();
      row.reject(Error(tr('Berechnung abgebrochen.', 'Calculation cancelled.')));
      if (running) cancelRun(id);
      else {
        delete row.payload;
        delete row.resolve;
        delete row.reject;
      }
      this.trim();
      this.emit();
      return true;
    }
    trim() {
      const finished = this.rows
        .filter(r => !['queued', 'running'].includes(r.status))
        .sort((a, b) => (b.finished || 0) - (a.finished || 0));
      let bytes = 0;
      for (let i = 0; i < finished.length; i++) {
        const row = finished[i];
        bytes += row.bytes || 0;
        if (i >= this.maxResults || bytes > this.maxBytes) {
          this.rows = this.rows.filter(r => r !== row);
        }
      }
    }
    clear() {
      this.rows = this.rows.filter(r => ['queued', 'running'].includes(r.status));
      this.emit();
    }
  }
  root.StudioTaskQueue = { Queue };
  if (typeof module !== 'undefined') module.exports = { Queue };
})(typeof window !== 'undefined' ? window : globalThis);
