import { useEffect, useRef } from 'react';
import { getApiBase } from '../api/client.js';

export function useEventStream({ enabled = true, onEvent, onStatusChange }) {
  const onEventRef = useRef(onEvent);
  const onStatusRef = useRef(onStatusChange);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    onStatusRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;

    const base = getApiBase();
    const url = `${base}/api/events`;
    let es = null;
    let reconnectTimer = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      es = new EventSource(url);

      const handleType = (eventType) => (msg) => {
        try {
          const parsed = JSON.parse(msg.data);
          onStatusRef.current?.('ONLINE');
          onEventRef.current?.(eventType, parsed.payload, parsed);
        } catch {}
      };

      const eventTypes = [
        'connected',
        'session.state',
        'step.captured',
        'step.updated',
        'steps.reordered',
        'recording.deleted',
        'log.entry'
      ];

      for (const type of eventTypes) {
        es.addEventListener(type, handleType(type));
      }

      es.onerror = () => {
        onStatusRef.current?.('OFFLINE');
        if (es) {
          es.close();
          es = null;
        }
        if (!disposed && !reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 2500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) es.close();
    };
  }, [enabled]);
}
