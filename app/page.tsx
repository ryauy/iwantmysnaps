'use client';

import { useState, useEffect } from 'react';
import Dropzone from './components/Dropzone';
import ConfigurationForm from './components/ConfigurationForm';
import ProgressDashboard from './components/ProgressDashboard';
import DownloadCard from './components/DownloadCard';
import { Loader2, ChevronDown, ExternalLink, Ghost } from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Step = 'upload' | 'config' | 'processing' | 'download';

interface AnalysisResult {
  totalMemories: number;
  photos: number;
  videos: number;
  totalSizeEstimate: string;
  sessionId: string;
}

export default function Home() {
  const [step, setStep] = useState<Step>('upload');
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [config, setConfig] = useState({
    timezone: 'UTC',
    limit: 0,
    saveLocal: true,
    organizeByMonth: false,
    organizeByDay: false,
  });
  const [isStopped, setIsStopped] = useState(false);

  useEffect(() => {
    try {
      const detectedZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setConfig(prev => ({ ...prev, timezone: detectedZone }));
    } catch (e) {
      console.warn('Could not detect timezone', e);
    }
  }, []);

  const [progress, setProgress] = useState({
    processed: 0,
    total: 0,
    currentFile: '',
    status: 'idle',
    errors: [] as string[],
    photos: 0,
    videos: 0,
  });
  const [sessionId, setSessionId] = useState<string>('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);

  const handleFileSelect = async (selectedFile: File) => {
    setIsUploading(true);
    
    try {
        const res = await fetch('/api/upload', {
             method: 'POST',
             body: selectedFile,
             headers: {
                 'Content-Type': selectedFile.type || 'application/octet-stream',
                 'X-File-Name': selectedFile.name
             }
         });
         
         if (!res.ok) {
             const err = await res.json();
             throw new Error(err.error || 'Upload failed');
         }
         
         const { sessionId: uploadedSessionId } = await res.json();
         const analysisBody = { sessionId: uploadedSessionId };

        const analyzeRes = await fetch('/api/analyze', {
          method: 'POST',
          body: JSON.stringify(analysisBody),
          headers: { 'Content-Type': 'application/json' },
        });
        
        const data = await analyzeRes.json();
        
        if (data.error) {
            throw new Error(data.error);
        }

        setAnalysis(data);
        setSessionId(data.sessionId); 
        setStep('config');
        
    } catch (e: unknown) {
        console.error("Upload/Analyze error:", e);
        const message = e instanceof Error ? e.message : 'An error occurred';
        alert(message);
    } finally {
        setIsUploading(false);
    }
  };

  const [eventSource, setEventSource] = useState<EventSource | null>(null);

  // cleanup EventSource on unmount or when step changes away from processing
  useEffect(() => {
    return () => {
      if (eventSource) {
        eventSource.close();
        setEventSource(null);
      }
    };
  }, [eventSource]);

  // load errors from disk on mount if sessionId exists
  useEffect(() => {
    const loadErrors = async () => {
      if (!sessionId || step !== 'download') return;
      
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
  }, [sessionId, step]);

  const startProcessing = (offset: number = 0) => {
    // close existing EventSource if any
    if (eventSource) {
      eventSource.close();
      setEventSource(null);
    }
    
    setStep('processing');
    setIsStopped(false);
    
    const safeOffset = typeof offset === 'number' ? offset : 0;
    
    const es = new EventSource(
      `/api/process?sessionId=${sessionId}&timezone=${config.timezone}&limit=${config.limit}&saveLocal=${config.saveLocal}&organizeByMonth=${config.organizeByMonth}&organizeByDay=${config.organizeByDay}&offset=${safeOffset}`
    );
    setEventSource(es);

    es.onmessage = (event) => {
      const data = JSON.parse(event.data);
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
        es.close();
        setEventSource(null);
        setStep('download');
      } else if (data.type === 'error') {
        setProgress((prev) => ({
          ...prev,
          errors: [...prev.errors, data.message],
        }));
      }
    };

    es.onerror = () => {
      es.close();
      setEventSource(null);
    };
  };

  const stopProcessing = () => {
      if (eventSource) {
          eventSource.close();
          setEventSource(null);
          setIsStopped(true);
          setProgress(prev => ({ ...prev, status: 'stopped' }));
      }
  };

  const handleDownload = async () => {
    setIsDownloading(true);
    window.location.href = `/api/download?sessionId=${sessionId}`;
    setTimeout(() => setIsDownloading(false), 3000);
  };

  const steps = ['upload', 'config', 'processing', 'download'];
  const currentStepIndex = steps.indexOf(step);

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] font-sans selection:bg-[var(--primary)] selection:text-black">
      <main className="container mx-auto max-w-4xl min-h-screen flex flex-col p-6 lg:p-12 gap-6">
        
        {/* Header */}
        <header className="flex items-center justify-between py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[var(--primary)] rounded-lg flex items-center justify-center shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-none border border-black hover:rotate-3 transition-transform">
              <Ghost className="w-6 h-6 text-black fill-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">iwantmysnaps</h1>
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                recover your memories locally
              </p>
            </div>
          </div>
          
          <div className="hidden md:flex items-center gap-2">
             <span className="text-xs font-medium text-[var(--text-secondary)] bg-[var(--accent)] px-2 py-1 rounded-full">v0.1.0</span>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="w-full h-1 bg-[var(--border-subtle)] rounded-full overflow-hidden">
             <div 
                className="h-full bg-[var(--primary)] transition-all duration-500 ease-out"
                style={{ width: `${((currentStepIndex + 1) / steps.length) * 100}%` }}
             />
        </div>

        {/* Status Bar */}
        <div className="flex justify-between items-end">
            <div>
                <span className="text-xs font-bold text-[var(--text-secondary)] mb-1 block uppercase tracking-wide">current step</span>
                <h2 className="text-4xl font-bold tracking-tight capitalize">
                    {step === 'processing' ? 'processing...' : step}
                </h2>
            </div>
            <div className="hidden sm:flex items-center gap-1 font-mono text-[10px] md:text-xs uppercase tracking-wider bg-[var(--bg-card)] px-4 py-2 rounded-full border border-[var(--border-subtle)] shadow-sm">
                 {steps.map((s, i) => (
                    <div key={s} className="flex items-center">
                        <span
                            className={cn(
                                "px-2 py-1 rounded transition-all duration-300",
                                i === currentStepIndex 
                                    ? "bg-[var(--primary)] text-black font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] translate-y-[-1px]" 
                                    : i < currentStepIndex 
                                        ? "text-[var(--text-primary)] hover:text-[var(--primary)] cursor-default" 
                                        : "text-[var(--text-secondary)]/50"
                            )}
                        >
                            {s}
                        </span>
                        {i < steps.length - 1 && (
                            <span className="text-[var(--border-subtle)] mx-1">/</span>
                        )}
                    </div>
                 ))}
            </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 min-h-[400px] relative flex flex-col gap-4">
            {step === 'upload' && (
                isUploading ? (
                    <Card className="h-full flex flex-col items-center justify-center border-dashed border-2 bg-[var(--bg-page)] animate-in fade-in zoom-in-95 duration-300">
                        <CardContent className="flex flex-col items-center gap-6 p-12 text-center">
                            <Loader2 className="w-12 h-12 text-[var(--primary)] animate-spin" />
                            <div className="space-y-2">
                                <h3 className="text-2xl font-bold">analyzing your file...</h3>
                                <p className="text-[var(--text-secondary)]">just a moment while we check the structure.</p>
                            </div>
                        </CardContent>
                    </Card>
                ) : (
                    <>
                        <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] overflow-hidden">
                            <button
                                onClick={() => setShowInstructions(!showInstructions)}
                                className={cn(
                                    "w-full p-4 flex items-center justify-between hover:bg-[var(--accent)] transition-colors",
                                    showInstructions ? "rounded-t-3xl" : "rounded-3xl"
                                )}
                            >
                                <span className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                                    how to get these files
                                </span>
                                <ChevronDown 
                                    className={cn(
                                        "w-4 h-4 text-[var(--text-secondary)] transition-transform duration-200",
                                        showInstructions && "rotate-180"
                                    )}
                                />
                            </button>
                            {showInstructions && (
                                <div className="border-t border-[var(--border-subtle)]">
                                    <CardContent className="pt-4 pb-6 space-y-4">
                                        <ol className="space-y-3 text-sm text-[var(--text-secondary)]">
                                        <li className="flex gap-3">
                                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[var(--primary)] text-black font-bold flex items-center justify-center text-xs">1</span>
                                            <div>
                                                <p>go to <a href="https://accounts.snapchat.com" target="_blank" rel="noopener noreferrer" className="text-[var(--primary)] hover:underline inline-flex items-center gap-1">accounts.snapchat.com <ExternalLink className="w-3 h-3" /></a></p>
                                            </div>
                                        </li>
                                        <li className="flex gap-3">
                                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[var(--primary)] text-black font-bold flex items-center justify-center text-xs">2</span>
                                            <div>
                                                <p>click <strong className="text-[var(--text-primary)]">"My Data"</strong></p>
                                            </div>
                                        </li>
                                        <li className="flex gap-3">
                                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[var(--primary)] text-black font-bold flex items-center justify-center text-xs">3</span>
                                            <div>
                                                <p>select <strong className="text-[var(--text-primary)]">"Export your Memories"</strong> and <strong className="text-[var(--text-primary)]">"Export JSON Files"</strong></p>
                                            </div>
                                        </li>
                                        <li className="flex gap-3">
                                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[var(--primary)] text-black font-bold flex items-center justify-center text-xs">4</span>
                                            <div>
                                                <p>download the <code className="text-[var(--text-primary)] font-mono text-xs bg-[var(--border-subtle)] px-1.5 py-0.5 rounded">mydata_....zip</code> file when ready (probably takes a few hours)</p>
                                            </div>
                                        </li>
                                    </ol>
                                    </CardContent>
                                </div>
                            )}
                        </Card>
                        <div className="flex-1">
                            <Dropzone onFileSelect={handleFileSelect} />
                        </div>
                    </>
                )
            )}

            {step === 'config' && (
                <ConfigurationForm
                    config={config}
                    setConfig={setConfig}
                    onStart={() => startProcessing(0)}
                    analysis={analysis}
                />
            )}

            {step === 'processing' && (
                <ProgressDashboard 
                    progress={progress} 
                    onStop={stopProcessing}
                    isStopped={isStopped}
                    onContinue={() => startProcessing(progress.processed)}
                    onDownload={() => setStep('download')}
                />
            )}

            {step === 'download' && (
                <div className="h-full">
                    <DownloadCard 
                        onDownload={config.saveLocal ? undefined : handleDownload}
                        isPreparing={isDownloading}
                        errors={progress.errors}
                        saveLocal={config.saveLocal}
                        onStartOver={() => window.location.reload()}
                        summary={analysis ? {
                            total: analysis.totalMemories,
                            photos: progress.photos,
                            videos: progress.videos,
                            processed: progress.processed,
                            errors: progress.errors.length,
                            originalPhotos: analysis.photos,
                            originalVideos: analysis.videos
                        } : undefined}
                    />
                </div>
            )}
        </div>
      </main>
    </div>
  );
}
