'use client';

import { Sliders, Database, HardDrive, Clock, Film, Image as ImageIcon, Zap, ChevronDown } from 'lucide-react';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState } from 'react';
import type { Config } from '../hooks/useProcessing';
import { cn } from "@/lib/utils";

interface ConfigurationFormProps {
  config: Config;
  setConfig: (config: Config) => void;
  onChangeFiles: () => void;
  destination: string;
  onChooseFolder?: () => Promise<boolean>;
  onStart: () => void;
  analysis: {
    totalMemories: number;
    photos: number;
    videos: number;
    totalSizeEstimate: string;
    parts: number;
    remote: number;
    warnings: string[];
  } | null;
}

export default function ConfigurationForm({
  config,
  setConfig,
  onStart,
  onChangeFiles,
  onChooseFolder,
  destination,
  analysis,
}: ConfigurationFormProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div className={cn("flex flex-col h-full", onChooseFolder ? "gap-4" : "gap-6")}>
      {/* Top Bar: Quick Stats */}
      {analysis && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-3 sm:p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <Database className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">total</span>
                </div>
                <p className="text-xl sm:text-2xl font-bold tracking-tight">{analysis.totalMemories.toLocaleString()}</p>
             </Card>
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-3 sm:p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <ImageIcon className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">photos</span>
                </div>
                <p className="text-xl sm:text-2xl font-bold tracking-tight">{analysis.photos.toLocaleString()}</p>
             </Card>
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-3 sm:p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <Film className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">videos</span>
                </div>
                <p className="text-xl sm:text-2xl font-bold tracking-tight">{analysis.videos.toLocaleString()}</p>
             </Card>
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-3 sm:p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <HardDrive className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">est. size</span>
                </div>
                <p className="text-xl sm:text-2xl font-bold tracking-tight">{analysis.totalSizeEstimate}</p>
             </Card>
        </div>
      )}

      {/* Main Form */}
      <Card className="flex-1 flex flex-col bg-[var(--bg-card)] shadow-none border-[var(--border-subtle)]">
        <CardHeader className="p-4 sm:px-6 flex-none border-b border-[var(--border-subtle)] bg-[var(--accent)]/30">
            <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-2">
                <Sliders className="w-5 h-5" />
                export options
            </CardTitle>
            <div className="flex shrink-0 flex-col items-end text-xs sm:flex-row sm:items-center sm:gap-3 sm:text-sm">
                {!!analysis?.parts && (
                    <span className="text-[var(--text-secondary)]">{analysis.parts} {analysis.parts === 1 ? 'ZIP' : 'ZIPs'}</span>
                )}
                <button type="button" onClick={onChangeFiles} className="whitespace-nowrap py-1 font-medium underline underline-offset-4">
                    change files
                </button>
            </div>
            </div>
        </CardHeader>
        
        <CardContent className={cn("p-4 sm:px-6", !onChooseFolder && "sm:py-6")}>
            {analysis && (analysis.warnings.length > 0 || analysis.remote > 0) && (
                <div role="status" className="mb-5 space-y-2 rounded-lg border border-orange-300 bg-orange-50 p-4 text-sm text-orange-900 dark:border-orange-800/60 dark:bg-orange-950/40 dark:text-orange-300">
                    {analysis.warnings.map((note, i) => <p key={i}>{note}</p>)}
                    {analysis.remote > 0 && (
                        <p>starting will request {analysis.remote.toLocaleString()} {analysis.remote === 1 ? 'file' : 'files'} from the links in your export. an internet connection is required.</p>
                    )}
                </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                {/* Left Column */}
                <div className="space-y-6">
                    <div className="space-y-3">
                        <Label htmlFor="timezone" className="uppercase text-xs font-bold text-[var(--text-secondary)] tracking-widest flex items-center gap-2">
                            <Clock className="w-3 h-3" /> timezone
                        </Label>
                        <Input 
                            id="timezone"
                            value={config.timezone}
                            readOnly
                            className="font-mono bg-[var(--accent)] border-transparent h-10"
                        />
                    </div>

                    <div className="space-y-3">
                        <Label className="block uppercase text-xs font-bold text-[var(--text-secondary)] tracking-widest">organization</Label>
                        <div className="grid gap-3">
                            <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="min-w-0 space-y-0.5">
                                    <span className="text-sm font-bold">group by month</span>
                                    <p className="text-xs text-[var(--text-secondary)]">e.g. 2023-01</p>
                                </div>
                                <Switch
                                    aria-label="group by month"
                                    checked={config.organizeByMonth}
                                    onCheckedChange={(c) => setConfig({ ...config, organizeByMonth: c })}
                                />
                            </div>

                            <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="min-w-0 space-y-0.5">
                                    <span className="text-sm font-bold">group by day</span>
                                    <p className="text-xs text-[var(--text-secondary)]">e.g. 2023-01-01</p>
                                </div>
                                <Switch
                                    aria-label="group by day"
                                    checked={config.organizeByDay}
                                    onCheckedChange={(c) => setConfig({ ...config, organizeByDay: c })}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right Column */}
                <div className="space-y-6">
                     <div className="space-y-3">
                        <Label className="block uppercase text-xs font-bold text-[var(--text-secondary)] tracking-widest">processing</Label>
                        <div className="grid gap-3">
                            <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="min-w-0 space-y-0.5">
                                    <span className="text-sm font-bold">test mode</span>
                                    <p className="text-xs text-[var(--text-secondary)]">process 10 items only</p>
                                </div>
                                <Switch
                                    aria-label="test mode"
                                    checked={config.limit === 10}
                                    onCheckedChange={(c) => setConfig({ ...config, limit: c ? 10 : 0 })}
                                />
                            </div>
                            
                            <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="min-w-0 space-y-0.5">
                                    <span className="text-sm font-bold">{onChooseFolder ? 'save to a folder' : 'save locally'}</span>
                                    {!onChooseFolder ? (
                                        <p className="text-xs text-[var(--text-secondary)]">in <span className="font-mono">memories_output/</span></p>
                                    ) : config.saveLocal ? (
                                        <button type="button" className="block max-w-full truncate text-xs underline underline-offset-2"
                                            title={destination || undefined}
                                            onClick={() => onChooseFolder().catch(() => window.alert('Choose a writable folder and try again.'))}>
                                            {destination ? 'change folder · ' + destination : 'choose folder'}
                                        </button>
                                    ) : <p className="text-xs text-[var(--text-secondary)]">save a ZIP at the end</p>}
                                </div>
                                <Switch
                                    aria-label="save locally"
                                    checked={config.saveLocal}
                                    onCheckedChange={(c) => setConfig({ ...config, saveLocal: c })}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Advanced Settings */}
            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                <button 
                    onClick={() => setShowAdvanced(!showAdvanced)}
                    aria-expanded={showAdvanced}
                    className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors w-full py-1"
                >
                    <ChevronDown className={cn("w-4 h-4 transition-transform", showAdvanced && "rotate-180")} />
                    advanced settings
                </button>
                
                {showAdvanced && (
                    <div className="mt-4 grid gap-3 animate-in slide-in-from-top-2 fade-in duration-200">
                        <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                            <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                    <Zap className="w-4 h-4 text-yellow-500 fill-current" />
                                    <span className="text-sm font-bold">high speed processing</span>
                                </div>
                                <p className="text-xs text-[var(--text-secondary)]">
                                    process multiple files at once. <span className="text-red-700 dark:text-red-300 font-bold">disables pausing</span>
                                </p>
                            </div>
                            <Switch
                                aria-label="high speed processing"
                                checked={config.concurrency > 1}
                                onCheckedChange={(c) => setConfig({ ...config, concurrency: c ? 5 : 1 })}
                            />
                        </div>
                    </div>
                )}
            </div>
        </CardContent>
        
        <CardFooter className={cn(
            "mt-auto border-t border-[var(--border-subtle)] p-4 sm:px-6",
            onChooseFolder ? "sticky bottom-0 z-10 rounded-b-3xl bg-[var(--bg-card)]" : "bg-[var(--accent)]/30 sm:py-6",
        )}>
            <Button onClick={onStart} className="w-full h-12 text-lg font-bold shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] transition-all border border-black">
                {onChooseFolder && config.saveLocal && !destination ? 'choose folder & restore' : 'start processing'}
            </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
