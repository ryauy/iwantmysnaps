'use client';

import { Square, Play, Check, AlertCircle, Loader2, Sparkles, Cloud, Image as ImageIcon, Film, RotateCcw } from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { useState } from 'react';

interface ProgressDashboardProps {
  progress: {
    processed: number;
    total: number;
    currentFile: string;
    status: string;
    errors: string[];
  };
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
      ? Math.round((progress.processed / progress.total) * 100)
      : 0;
  
  const getStatusIcon = (status: string, fileName: string) => {
      const lowerStatus = status.toLowerCase();
      const lowerFile = fileName.toLowerCase();

      if (lowerStatus.includes('download')) return <Cloud className="w-6 h-6 text-blue-500 animate-bounce" />;
      if (lowerStatus.includes('merge') || lowerStatus.includes('overlay')) return <Sparkles className="w-6 h-6 text-yellow-500 animate-spin" />;
      if (lowerFile.endsWith('.mp4') || lowerFile.endsWith('.mov')) return <Film className="w-6 h-6 text-purple-500" />;
      if (lowerFile.endsWith('.jpg') || lowerFile.endsWith('.png')) return <ImageIcon className="w-6 h-6 text-green-500" />;
      
      return <Loader2 className="w-6 h-6 text-[var(--primary)] animate-spin" />;
  };

  return (
    <div className="flex flex-col gap-6 h-full max-w-2xl mx-auto justify-center">
      
      {/* Main Status Card */}
      <Card className="overflow-hidden border-[var(--border-subtle)] shadow-md">
         {/* Hero Progress Section */}
         <div className="bg-[var(--accent)]/30 p-8 flex flex-col items-center justify-center gap-6 border-b border-[var(--border-subtle)]">
             <div className="relative">
                 {/* Decorative Ring */}
                 <div className="w-48 h-48 rounded-full border-[6px] border-[var(--border-subtle)] flex items-center justify-center bg-[var(--bg-card)]">
                     <div className="flex flex-col items-center">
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
                 <Progress value={percentage} className="h-3" />
                 <div className="flex justify-between text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wide">
                     <span>processed</span>
                     <span>{progress.processed} / {progress.total}</span>
                 </div>
             </div>
         </div>

         {/* Current Activity Section */}
         <div className="p-6 bg-[var(--bg-card)]">
             <div className="flex items-center gap-4">
                 <div className="w-12 h-12 rounded-xl bg-[var(--accent)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)]">
                     {getStatusIcon(progress.status, progress.currentFile)}
                 </div>
                 <div className="min-w-0 flex-1">
                     <h3 className="font-bold text-lg truncate">
                         {isStopped ? "paused" : (progress.status || "ready")}
                     </h3>
                     <p className="text-sm text-[var(--text-secondary)] truncate font-mono">
                         {progress.currentFile || "waiting for task..."}
                     </p>
                 </div>
             </div>
         </div>
      </Card>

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
            <div className="flex gap-4 w-full max-w-sm">
                {onContinue && (
                    <Button onClick={onContinue} size="lg" className="flex-1 font-bold shadow-lg">
                        <Play className="w-5 h-5 mr-2 fill-current" /> resume
                    </Button>
                )}
                {onDownload && (
                    <Button variant="outline" onClick={onDownload} size="lg" className="flex-1 font-bold">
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
                            if (confirm('Are you sure you want to stop and restart? Progress will be lost.')) {
                                onRestart();
                            }
                        }} variant="outline" size="sm" className="w-full hover:bg-destructive/10 hover:text-destructive hover:border-destructive/50">
                            <RotateCcw className="w-4 h-4 mr-2" /> restart from beginning
                        </Button>
                    )}
                </div>
             )
         )}
      </div>
    </div>
  );
}
