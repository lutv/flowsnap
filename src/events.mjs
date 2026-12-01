export class EventBus {
  constructor({ heartbeatMs = 15000, maxHistory = 50 } = {}) {
    this.heartbeatMs = heartbeatMs;
    this.maxHistory = maxHistory;
    this.subscribers = new Set();
    this.activeSockets = new Set();
    this.history = [];
    this.seq = 0;
  }

  get subscriberCount() {
    return this.subscribers.size;
  }

  subscribe(listener) {
    this.subscribers.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this.subscribers.delete(listener);
    };
  }

  emit(type, payload = {}) {
    this.seq += 1;
    const event = {
      id: String(this.seq),
      type,
      timestamp: new Date().toISOString(),
      payload
    };

    this.history.push(event);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }

    for (const listener of [...this.subscribers]) {
      try {
        listener(event);
      } catch {}
    }

    return event;
  }

  formatSseEvent(event) {
    return `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  }

  attachSseResponse(req, res, initialSnapshot = null) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });

    const writeChunk = (chunk) => {
      if (res.writableEnded || res.destroyed) return;
      try {
        res.write(chunk);
      } catch {
        cleanup();
      }
    };

    const unsubscribe = this.subscribe((event) => {
      writeChunk(this.formatSseEvent(event));
    });

    const heartbeatTimer = setInterval(() => {
      writeChunk(': ping\n\n');
    }, this.heartbeatMs);
    if (typeof heartbeatTimer.unref === 'function') {
      heartbeatTimer.unref();
    }

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearInterval(heartbeatTimer);
      unsubscribe();
      this.activeSockets.delete(cleanup);
      if (!res.writableEnded && !res.destroyed) {
        try {
          res.end();
        } catch {}
      }
    };

    this.activeSockets.add(cleanup);
    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);

    const connectedEvent = {
      id: String(this.seq),
      type: 'connected',
      timestamp: new Date().toISOString(),
      payload: initialSnapshot || {}
    };
    writeChunk(this.formatSseEvent(connectedEvent));

    return cleanup;
  }

  closeAll() {
    for (const cleanup of [...this.activeSockets]) {
      cleanup();
    }
    this.subscribers.clear();
  }
}
