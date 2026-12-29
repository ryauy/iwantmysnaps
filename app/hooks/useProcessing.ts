'use client';

import { useState, useEffect, useRef } from 'react';

export interface Config {
  timezone: string;
  limit: number;
  saveLocal: boolean;
  organizeByMonth: boolean;
  organizeByDay: boolean;
  concurrency: number;
}

export interface ProgressState {
  processed: number;
  total: number;
  currentFile: string;
  status: string;
  errors: string[];
  warnings: string[];
  localFailures: number;
  photos: number;
  videos: number;
}

interface UseProcessingProps {
  sessionId: string;
  config: Config;
  onComplete: () => void;
}

const initial: ProgressState = {
  processed: 0, total: 0, currentFile: '', status: 'idle',
  errors: [], warnings: [], localFailures: 0, photos: 0, videos: 0,
};

export function useProcessing({ sessionId, config, onComplete }: UseProcessingProps) {
  const [progress, setProgress] = useState(initial);
  const [isStopped, setIsStopped] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function stopProcessing() {
    active.current?.abort();
    active.current = null;
    setIsStopped(true);
    setProgress(prev => ({ ...prev, status: 'stopped' }));
  }

  async function startProcessing(offset = 0, summaryOnly = false) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setIsStopped(false);
    if (!offset && !summaryOnly) setProgress(initial);

    const params = new URLSearchParams({ sessionId, offset: String(offset) });
    if (summaryOnly) params.set('summary', 'true');
    for (const [key, value] of Object.entries(config)) params.set(key, String(value));
    try {
      const response = await fetch('/api/process?' + params, { signal: controller.signal });
      if (!response.ok || !response.body) throw new Error((await response.text()).slice(0, 240) || 'Processing failed.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      while (active.current === controller) {
        const { value, done } = await reader.read();
        if (active.current !== controller) return;
        if (done) throw new Error('The connection closed before the export finished.');
        pending += value;
        const lines = pending.split('\n');
        pending = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === 'fatal') throw new Error(event.message);
          if (event.type === 'error' || event.type === 'warning') {
            const key = event.type === 'error' ? 'errors' : 'warnings';
            setProgress(prev => ({ ...prev, [key]: [...prev[key], event.message] }));
          } else if (event.type === 'progress') {
            setProgress(prev => ({ ...prev, ...event }));
          } else if (event.type === 'complete') {
            // The final counts include any file saved during an interruption.
            setProgress(prev => ({ ...prev, ...event }));
            onComplete();
            return;
          }
        }
      }
    } catch (error) {
      if (active.current !== controller || controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : 'Processing was interrupted.';
      setProgress(prev => ({ ...prev, status: 'interrupted', errors: [...prev.errors, message] }));
      setIsStopped(true);
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  return { progress, isStopped, startProcessing, stopProcessing };
}
