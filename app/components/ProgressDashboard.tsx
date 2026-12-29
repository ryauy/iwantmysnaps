'use client';

import { Square, Play, Check, AlertCircle, Loader2, Sparkles, Cloud, Image as ImageIcon, Film, RotateCcw } from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { useState } from 'react';
import type { ProgressState } from '../hooks/useProcessing';

interface ProgressDashboardProps {
  progress: ProgressState;
  onStop: () => void;
  isStopped?: boolean;
  onContinue?: () => void;
  onDownload?: () => void;
  canPause?: boolean;
  onRestart?: () => void;
}

export default function ProgressDashboard({ progress, onStop, isStopped, onContinue, onDownload, canPause = true, onRestart }: ProgressDashboardProps) {
  const [showAllErrors, setShowAllErrors] = useState(false);
  
  const percentage =
    progress.total > 0
      ? Math.floor((progress.processed / progress.total) * 100)
      : 0;
  
  const getStatusIcon = (status: string, fileName: string) => {
      const lowerStatus = status.toLowerCase();
      const lowerFile = fileName.toLowerCase();

      if (!isStopped && lowerStatus.includes('download')) return <Cloud className="w-6 h-6 text-blue-500 animate-bounce" />;
      if (lowerStatus.includes('merg') || lowerStatus.includes('overlay')) return <Sparkles className="w-6 h-6 text-yellow-500 animate-spin" />;
      if (lowerFile.endsWith('.mp4') || lowerFile.endsWith('.mov')) return <Film className="w-6 h-6 text-purple-500" />;
      if (lowerFile.endsWith('.jpg') || lowerFile.endsWith('.png')) return <ImageIcon className="w-6 h-6 text-green-500" />;
      
      return <Loader2 className="w-6 h-6 text-[var(--primary)] animate-spin" />;
  };

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-2xl flex-col justify-center gap-4 sm:gap-6">
      
      {/* Main Status Card */}
      <Card className="overflow-hidden border-[var(--border-subtle)] shadow-md">
         {/* Hero Progress Section */}
         <div className="bg-[var(--accent)]/30 p-5 sm:p-8 flex flex-col items-center justify-center gap-6 border-b border-[var(--border-subtle)]">
             <div className="relative">
                 <div className="size-40 rounded-full p-[6px] sm:size-48"
                     style={{ background: `conic-gradient(var(--primary) ${percentage}%, var(--border-subtle) 0)` }}>
                     <div className="flex size-full flex-col items-center justify-center rounded-full bg-[var(--bg-card)]">
                         <span className="text-5xl font-black tracking-tighter tabular-nums">
                            {percentage}%
                         </span>
                         <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mt-1">complete</span>
                     </div>
                 </div>
                 {/* Active Pulse Indicator */}
                 {!isStopped && (
                    <div className="absolute top-0 right-0">
                        <span className="relative flex h-4 w-4">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-4 w-4 bg-[var(--success)]"></span>
                        </span>
                    </div>
                 )}
             </div>

             <div className="w-full max-w-md space-y-2">
                 <Progress value={percentage} className="h-3" aria-label="memories processed" />
                 <div className="flex justify-between text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wide">
                     <span>processed</span>
                     <span>{progress.processed} / {progress.total}</span>
                 </div>
             </div>
         </div>

         {/* Current Activity Section */}
         <div className="bg-[var(--bg-card)] p-4 sm:p-6">
             <div className="mx-auto flex w-full max-w-md items-center gap-3 sm:gap-4">
                 <div className="w-12 h-12 rounded-xl bg-[var(--accent)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)]">
                     {isStopped && !progress.currentFile ? <Square className="size-5" /> : getStatusIcon(progress.status, progress.currentFile)}
                 </div>
                 <div className="min-w-0 flex-1">
                     <h3 className="font-bold text-lg truncate">
                         {isStopped && progress.currentFile ? "current file" : (progress.status || "ready")}
                     </h3>
                     <p className="break-all font-mono text-xs text-[var(--text-secondary)] sm:text-sm">
                         {progress.currentFile || "waiting for task..."}
                     </p>
                 </div>
             </div>
         </div>
      </Card>

      {progress.warnings.length > 0 && (
          <p className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900 [overflow-wrap:anywhere] dark:border-orange-800/60 dark:bg-orange-950/40 dark:text-orange-300">
              {progress.warnings.at(-1)}
          </p>
      )}

      {/* Errors / Issues */}
      {progress.errors.length > 0 && (
          <Card className="border-red-200 bg-red-50 dark:bg-red-900/20">
              <CardContent className="p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
                  <div className="flex-1 space-y-1 min-w-0">
                      <p className="font-bold text-red-700 dark:text-red-300 text-sm">
                          {progress.errors.length} issue{progress.errors.length !== 1 ? 's' : ''} encountered
                      </p>
                      <div className="mt-2 space-y-1 max-h-32 overflow-y-auto pr-2">
                        {showAllErrors ? (
                          progress.errors.map((e, i) => (
                            <p key={i} className="text-xs text-red-600/80 dark:text-red-400/80 border-l-2 border-red-300 pl-2 break-words break-all">
                              {e}
                            </p>
                          ))
                        ) : (
                          <p className="text-xs text-red-600/80 dark:text-red-400/80 border-l-2 border-red-300 pl-2 break-words break-all">
                            {progress.errors[progress.errors.length - 1]}
                          </p>
                        )}
                      </div>
                      {progress.errors.length > 1 && (
                        <button 
                          onClick={() => setShowAllErrors(!showAllErrors)}
                          className="text-xs font-bold uppercase tracking-wider text-red-700 hover:underline mt-1"
                        >
                          {showAllErrors ? "hide details" : `view all ${progress.errors.length} errors`}
                        </button>
                      )}
                  </div>
              </CardContent>
          </Card>
      )}

      {/* Controls */}
      <div className="flex justify-center">
         {isStopped ? (
            <div className="grid w-full max-w-sm grid-cols-2 gap-3">
                {onContinue && (
                    <Button onClick={onContinue} size="lg" className="min-w-0 px-2 font-bold shadow-sm">
                        <Play className="w-5 h-5 mr-2 fill-current" /> resume
                    </Button>
                )}
                {onDownload && (
                    <Button variant="outline" onClick={onDownload} size="lg" className="min-w-0 px-2 font-bold">
                        <Check className="w-5 h-5 mr-2" /> finish
                    </Button>
                )}
            </div>
         ) : (
             canPause ? (
                <Button onClick={onStop} variant="destructive" size="lg" className="w-full max-w-sm font-bold shadow-lg bg-red-500 hover:bg-red-600 text-white">
                    <Square className="w-5 h-5 mr-2 fill-current" /> stop processing
                </Button>
             ) : (
                <div className="flex flex-col items-center gap-3 w-full max-w-sm">
                    <div className="text-center text-xs text-[var(--text-secondary)] uppercase tracking-widest font-bold">
                        high speed mode enabled • pausing disabled
                    </div>
                    {onDownload && (
                        <Button onClick={() => {
                            onStop();
                            onDownload();
                        }} variant="default" size="lg" className="w-full font-bold shadow-md">
                            <Check className="w-5 h-5 mr-2" /> finish early
                        </Button>
                    )}
                    {onRestart && (
                        <Button onClick={() => {
                            if (confirm('Stop and go back to upload? Unfinished items will be skipped.')) {
                                onRestart();
                            }
                        }} variant="outline" size="sm" className="w-full hover:bg-destructive/10 hover:text-destructive hover:border-destructive/50">
                            <RotateCcw className="w-4 h-4 mr-2" /> go home
                        </Button>
                    )}
                </div>
             )
         )}
      </div>
    </div>
  );
}
