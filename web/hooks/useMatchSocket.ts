'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { WS_BASE } from '@/lib/api';
import type { BallEvent, ChatItem, InningsSummary } from '@/lib/types';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'error';

interface UseMatchSocketOptions {
  matchId: string;
  initialSince?: number;
  onBall: (ball: BallEvent) => void;
  onCommentaryUpdate: (seq: number, commentary: string) => void;
  onChatMessage: (message: ChatItem) => void;
  onPredictionScored: () => void;
  onInningsSummary?: (summary: InningsSummary) => void;
}

export function useMatchSocket({
  matchId,
  initialSince = 0,
  onBall,
  onCommentaryUpdate,
  onChatMessage,
  onPredictionScored,
  onInningsSummary,
}: UseMatchSocketOptions) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const lastSeqRef = useRef<number>(initialSince);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef<number>(0);
  const unmountedRef = useRef<boolean>(false);

  const callbacksRef = useRef({
    onBall,
    onCommentaryUpdate,
    onChatMessage,
    onPredictionScored,
    onInningsSummary,
  });
  const connectRef = useRef<() => void>(() => {});

  useEffect(() => {
    callbacksRef.current = {
      onBall,
      onCommentaryUpdate,
      onChatMessage,
      onPredictionScored,
      onInningsSummary,
    };
  }, [onBall, onCommentaryUpdate, onChatMessage, onPredictionScored, onInningsSummary]);

  const setLastSeq = useCallback((seq: number) => {
    if (seq > lastSeqRef.current) {
      lastSeqRef.current = seq;
    }
  }, []);

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatus('error');
      return;
    }

    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
    }

    setStatus(attemptRef.current === 0 ? 'connecting' : 'reconnecting');

    const url = `${WS_BASE}?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      attemptRef.current = 0;
      setStatus('live');
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data?.type === 'ball' && typeof data.seq === 'number') {
          if (data.seq > lastSeqRef.current) {
            lastSeqRef.current = data.seq;
          }
          callbacksRef.current.onBall(data as BallEvent);
        } else if (data?.type === 'commentary_update' && typeof data.seq === 'number') {
          callbacksRef.current.onCommentaryUpdate(data.seq, String(data.commentary ?? ''));
        } else if (data?.type === 'chat' && data.message) {
          callbacksRef.current.onChatMessage(data.message as ChatItem);
        } else if (data?.type === 'prediction_scored') {
          callbacksRef.current.onPredictionScored();
        } else if (data?.type === 'innings_summary' && data.summary) {
          callbacksRef.current.onInningsSummary?.(data.summary as InningsSummary);
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onerror = () => {
      setStatus('error');
    };

    ws.onclose = () => {
      if (unmountedRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatus('error');
        return;
      }
      attemptRef.current += 1;
      const delay = Math.min(10000, 1000 * 2 ** Math.min(attemptRef.current - 1, 3));
      setStatus('reconnecting');
      reconnectTimerRef.current = setTimeout(() => {
        connectRef.current();
      }, delay);
    };
  }, [matchId]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  useEffect(() => {
    unmountedRef.current = false;
    const initTimer = setTimeout(() => {
      connect();
    }, 0);

    const handleOffline = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      setStatus('error');
    };

    const handleOnline = () => {
      attemptRef.current = 0;
      connect();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      unmountedRef.current = true;
      clearTimeout(initTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [connect]);

  return { status, reconnect: connect, setLastSeq };
}
