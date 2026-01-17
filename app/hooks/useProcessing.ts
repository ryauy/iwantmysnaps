'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

interface ProgressState {
  processed: number;
  total: number;
  currentFile: string;
  status: string;
  errors: string[];
  photos: number;
  videos: number;
}

interface Config {
  timezone: string;
  limit: number;
  saveLocal: boolean;
  organizeByMonth: boolean;
  organizeByDay: boolean;
  concurrency: number;
}

interface UseProcessingProps {
  sessionId: string;
  config: Config;
  onComplete?: () => void;
}

export function useProcessing({ sessionId, config, onComplete }: UseProcessingProps) {
  const [progress, setProgress] = useState<ProgressState>({
    processed: 0,
    total: 0,
    currentFile: '',
    status: 'idle',
    errors: [],
    photos: 0,
    videos: 0,
  });
  
  const [isStopped, setIsStopped] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // load errors from disk on mount/when sessionId changes
  useEffect(() => {
    const loadErrors = async () => {
      if (!sessionId) return;
      
      try {
        const res = await fetch(`/api/errors?sessionId=${sessionId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.errors && Array.isArray(data.errors)) {
            setProgress(prev => ({ ...prev, errors: data.errors }));
          }
        }
      } catch (e) {
        console.warn('Failed to load errors:', e);
      }
    };
    
    loadErrors();
  }, [sessionId]);

  const stopProcessing = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStopped(true);
    setProgress(prev => ({ ...prev, status: 'stopped' }));
  }, []);

  const startProcessing = useCallback(async (offset: number = 0) => {
    // abort existing request if any
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    
    setIsStopped(false);
    
    const controller = new AbortController();
    abortControllerRef.current = controller;
    
    const safeOffset = typeof offset === 'number' ? offset : 0;
    const url = `/api/process?sessionId=${sessionId}&timezone=${config.timezone}&limit=${config.limit}&saveLocal=${config.saveLocal}&organizeByMonth=${config.organizeByMonth}&organizeByDay=${config.organizeByDay}&concurrency=${config.concurrency}&offset=${safeOffset}&photosOffset=${progress.photos}&videosOffset=${progress.videos}`;

    try {
      const response = await fetch(url, {
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Processing failed: ${response.statusText}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        buffer += chunk;
        
        const lines = buffer.split('\n');
        // keep the last part as it might be incomplete, unless the chunk ended with a newline
        buffer = lines.pop() || ''; 

        for (const line of lines) {
            if (line.trim() === '') continue;
            if (line.startsWith('data: ')) {
                try {
                    const data = JSON.parse(line.slice(6));
                    
                    if (data.type === 'progress') {
                        setProgress((prev) => ({
                            ...prev,
                            processed: data.processed,
                            total: data.total,
                            currentFile: data.currentFile,
                            status: data.status,
                            photos: data.photos !== undefined ? data.photos : prev.photos,
                            videos: data.videos !== undefined ? data.videos : prev.videos,
                        }));
                    } else if (data.type === 'complete') {
                        if (abortControllerRef.current === controller) {
                            abortControllerRef.current = null;
                        }
                        onComplete?.();
                        return; // exit loop
                    } else if (data.type === 'error') {
                        setProgress((prev) => ({
                            ...prev,
                            errors: [...prev.errors, data.message],
                        }));
                    }
                } catch (e) {
                    console.warn('Failed to parse SSE data:', line);
                }
            }
        }
      }
    } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
            console.log('Processing aborted');
        } else {
            console.error('Processing error:', err);
        }
    } finally {
        if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
        }
    }
  }, [sessionId, config, progress.photos, progress.videos, onComplete]);

  return {
    progress,
    isStopped,
    startProcessing,
    stopProcessing
  };
}
