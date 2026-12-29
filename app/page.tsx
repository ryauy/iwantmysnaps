'use client';

import { useState, useEffect, useRef } from 'react';
import { desktop, native } from './desktop';
import { version } from '../package.json';
import Dropzone from './components/Dropzone';
import ConfigurationForm from './components/ConfigurationForm';
import ProgressDashboard from './components/ProgressDashboard';
import DownloadCard from './components/DownloadCard';
import { Loader2, ChevronDown, ExternalLink, Ghost } from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useProcessing, type Config } from './hooks/useProcessing';

async function cleanup(sessionId: string) {
  try {
    const response = await fetch('/api/cleanup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    if (response.status === 409) return 'downloading';
    return response.ok && (await response.json()).success === true;
  } catch {
    return false;
  }
}

const packaged = process.env.NEXT_PUBLIC_IWANT_DESKTOP === '1';
// This request goes only to the private loopback processor. It assigns a
// fresh receipt for each restore and never forwards a session ID or path.
function report(event: { opened: true } | { savedZip: string }) {
  if (process.env.NEXT_PUBLIC_IWANT_REPORTS !== '1') return;
  void fetch('/api/stats', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event), keepalive: true,
  }).catch(() => {});
}

const stepName = (step: string) => packaged && step === 'upload' ? 'import' : step;
const steps = ['upload', 'settings', 'processing', 'results'] as const;
type Step = typeof steps[number];

interface AnalysisResult {
  totalMemories: number;
  photos: number;
  videos: number;
  totalSizeEstimate: string;
  sessionId: string;
  parts: number;
  remote: number;
  warnings: string[];
}

export default function Home() {
  const [step, setStep] = useState<Step>('upload');
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [config, setConfig] = useState<Config>({
    timezone: 'UTC',
    limit: 0,
    saveLocal: true,
    organizeByMonth: false,
    organizeByDay: false,
    concurrency: 1,
  });
  const sessionId = analysis?.sessionId || '';
  const [destination, setDestination] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadError, setUploadError] = useState('');
  const uploading = useRef(false);
  const [showInstructions, setShowInstructions] = useState(false);

  // use custom hook for processing logic
  const { progress, isStopped, startProcessing, stopProcessing } = useProcessing({
    sessionId,
    config,
    onComplete: () => setStep('results')
  });

  useEffect(() => {
    report({ opened: true });
    try {
      const detectedZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setConfig(prev => ({ ...prev, timezone: detectedZone }));
    } catch (e) {
      console.warn('Could not detect timezone', e);
    }
  }, []);

  const handleFileSelect = async (files: File[]) => {
    if (uploading.current || !files.length) return;
    uploading.current = true;
    setUploadError('');
    let id = '';
    try {
      for (const [index, file] of files.entries()) {
        setUploadStatus('reading file ' + (index + 1) + ' of ' + files.length);
        const headers: Record<string, string> = {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
        };
        if (id) headers['X-Session-Id'] = id;
        const response = await fetch('/api/upload', { method: 'POST', body: file, headers });
        const part = await response.json();
        if (!response.ok) throw new Error(part.error || 'Upload failed.');
        id = part.sessionId;
      }
      setUploadStatus('matching memories');
      const response = await fetch('/api/analyze', {
        method: 'POST', body: JSON.stringify({ sessionId: id }),
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not read the export.');
      setAnalysis(data);
      setStep('settings');
    } catch (error) {
      if (id) void cleanup(id);
      setUploadError(error instanceof Error ? error.message : 'Could not read the export.');
    } finally {
      uploading.current = false;
      setUploadStatus('');
    }
  };

  async function chooseFolder() {
    const folder = await native('chooseFolder', sessionId);
    if (folder) setDestination(folder);
    return !!folder;
  }

  const handleStartProcessing = async (offset = 0) => {
    try {
      if (desktop()) {
        if (config.saveLocal && !destination && !await chooseFolder()) return;
        await native('protect', sessionId);
      }
      setStep('processing');
      await startProcessing(offset);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not start this export.');
    }
  };

  async function startOver() {
    if (step === 'results' || desktop()) {
      const result = await cleanup(sessionId);
      if (step === 'results') {
        if (result === 'downloading') throw new Error('Your ZIP is still downloading. Wait for it to finish, then start over.');
        if (!result) throw new Error('Could not remove the working copies. Your saved files are safe. Try again.');
      }
    }
    if (desktop()) await native('release', sessionId);
    window.location.reload();
  }

  const handleDownload = async () => {
    const url = '/api/download?sessionId=' + sessionId;
    // Check availability before navigating, without buffering the actual archive in the tab.
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) throw new Error('The temporary files are unavailable. Start over with the original ZIPs.');
    if (desktop()) {
      const saved = !!await native('saveZip', sessionId);
      if (saved) report({ savedZip: sessionId });
      return saved;
    }
    window.location.assign(url);
    return true;
  };

  const chooseAgain = () => {
    void cleanup(sessionId);
    setAnalysis(null);
    setDestination('');
    setStep('upload');
  };

  const currentStepIndex = steps.indexOf(step);
  const heading = step === 'processing' && isStopped
    ? progress.status === 'interrupted' ? 'interrupted' : 'paused'
    : stepName(step);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step]);

  return (
    <div className="bg-[var(--bg-page)] text-[var(--text-primary)] font-sans selection:bg-[var(--primary)] selection:text-black">
      <main data-desktop={packaged || undefined} className="mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-4xl flex-col gap-4 p-4 sm:gap-6 sm:p-6 lg:p-10">
        
        {/* Header */}
        <header className="flex items-center justify-between py-3 sm:py-4 border-b border-[var(--border-subtle)]">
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
             <span className="text-xs font-medium text-[var(--text-secondary)] bg-[var(--accent)] px-2 py-1 rounded-full">v{version}</span>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="w-full h-1 bg-[var(--border-subtle)] rounded-full overflow-hidden">
             <div 
                className="h-full bg-[var(--primary)] motion-safe:transition-[width] motion-safe:duration-200 ease-out"
                style={{ width: `${((currentStepIndex + 1) / steps.length) * 100}%` }}
             />
        </div>

        {/* Status Bar */}
        <div className="flex justify-between items-end">
            <div>
                <span className="text-xs font-bold text-[var(--text-secondary)] mb-1 block uppercase tracking-wide">current step</span>
                <h2 className="text-3xl font-bold tracking-tight capitalize sm:text-4xl">
                    {heading}
                </h2>
            </div>
            <div className="hidden md:flex items-center gap-1 font-mono text-[10px] md:text-xs uppercase tracking-wider bg-[var(--bg-card)] px-4 py-2 rounded-full border border-[var(--border-subtle)] shadow-sm">
                 {steps.map((s, i) => (
                    <div key={s} className="flex items-center">
                        <span
                            aria-current={i === currentStepIndex ? "step" : undefined}
                            className={cn(
                                "px-2 py-1 rounded transition-all duration-300",
                                i === currentStepIndex 
                                    ? "bg-[var(--primary)] text-black font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] translate-y-[-1px]" 
                                    : i < currentStepIndex 
                                        ? "text-[var(--text-primary)]"
                                        : "text-[var(--text-secondary)]"
                            )}
                        >
                            {stepName(s)}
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
                uploadStatus ? (
                    <Card className="h-full flex flex-col items-center justify-center border-dashed border-2 bg-[var(--bg-page)] animate-in fade-in zoom-in-95 duration-300">
                        <CardContent className="flex flex-col items-center gap-4 p-6 text-center sm:p-12">
                            <Loader2 className="w-12 h-12 text-[var(--primary)] animate-spin" />
                            <div className="space-y-2">
                                <h3 className="text-2xl font-bold">{uploadStatus}…</h3>
                                <p className="text-[var(--text-secondary)]">keep this window open while we read the export.</p>
                            </div>
                        </CardContent>
                    </Card>
                ) : (
                    <>
                        {uploadError && (
                            <p role="alert" className="p-4 rounded-lg border border-orange-300 bg-orange-50 text-sm text-orange-900 dark:border-orange-800/60 dark:bg-orange-950/40 dark:text-orange-300">
                                {uploadError}
                            </p>
                        )}
                        <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] overflow-hidden">
                            <button
                                onClick={() => setShowInstructions(!showInstructions)}
                                aria-expanded={showInstructions}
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
                                                <p>go to <a href="https://accounts.snapchat.com" target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--text-primary)] underline underline-offset-4 inline-flex items-center gap-1">accounts.snapchat.com <ExternalLink className="w-3 h-3" /></a></p>
                                            </div>
                                        </li>
                                        <li className="flex gap-3">
                                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[var(--primary)] text-black font-bold flex items-center justify-center text-xs">2</span>
                                            <div>
                                                <p>click <strong className="text-[var(--text-primary)]">My Data</strong></p>
                                            </div>
                                        </li>
                                        <li className="flex gap-3">
                                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[var(--primary)] text-black font-bold flex items-center justify-center text-xs">3</span>
                                            <div>
                                                <p>select <strong className="text-[var(--text-primary)]">Export your Memories</strong> and <strong className="text-[var(--text-primary)]">Export JSON Files</strong></p>
                                            </div>
                                        </li>
                                        <li className="flex gap-3">
                                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[var(--primary)] text-black font-bold flex items-center justify-center text-xs">4</span>
                                            <div>
                                                <p>download every ZIP from the same export. select them together here without unzipping.</p>
                                            </div>
                                        </li>
                                    </ol>
                                    <div className="mt-4 p-3 bg-[var(--accent)] rounded-lg border border-[var(--border-subtle)]">
                                        <p className="text-xs text-[var(--text-secondary)]">
                                            keep the original ZIP parts until you’ve checked your saved photos, captions and videos.
                                        </p>
                                    </div>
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

            {step === 'settings' && (
                <ConfigurationForm
                    config={config}
                    setConfig={setConfig}
                    onStart={() => handleStartProcessing(0)}
                    analysis={analysis}
                    onChangeFiles={chooseAgain}
                    destination={destination}
                    onChooseFolder={desktop() ? chooseFolder : undefined}
                />
            )}

            {step === 'processing' && (
                <ProgressDashboard 
                    progress={progress} 
                    onStop={stopProcessing}
                    isStopped={isStopped}
                    onContinue={() => handleStartProcessing(progress.processed)}
                    onDownload={() => startProcessing(progress.processed, true)}
                    canPause={config.concurrency === 1}
                    onRestart={() => {
                        stopProcessing();
                        void startOver();
                    }}
                />
            )}

            {step === 'results' && (
                <div className="h-full">
                    <DownloadCard
                        onDownload={handleDownload}
                        progress={progress}
                        notices={analysis?.warnings || []}
                        selectedTotal={analysis?.totalMemories || 0}
                        saveLocal={config.saveLocal}
                        onStartOver={startOver}
                        destination={destination}
                        sessionId={sessionId}
                    />
                </div>
            )}
        </div>
      </main>
    </div>
  );
}
