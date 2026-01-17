'use client';

import { Sliders, Database, HardDrive, Clock, Film, Image as ImageIcon, Zap, ChevronDown } from 'lucide-react';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState } from 'react';
import { cn } from "@/lib/utils";

interface ConfigurationFormProps {
  config: {
    timezone: string;
    limit: number;
    saveLocal: boolean;
    organizeByMonth: boolean;
    organizeByDay: boolean;
    concurrency: number;
  };
  setConfig: (config: { timezone: string; limit: number; saveLocal: boolean; organizeByMonth: boolean; organizeByDay: boolean; concurrency: number }) => void;
  onStart: () => void;
  analysis: {
    totalMemories: number;
    photos: number;
    videos: number;
    totalSizeEstimate: string;
    sessionId: string;
  } | null;
}

export default function ConfigurationForm({
  config,
  setConfig,
  onStart,
  analysis,
}: ConfigurationFormProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div className="flex flex-col gap-6 h-full">
      {/* Top Bar: Quick Stats */}
      {analysis && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <Database className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">total</span>
                </div>
                <p className="text-2xl font-bold tracking-tight">{analysis.totalMemories.toLocaleString()}</p>
             </Card>
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <ImageIcon className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">photos</span>
                </div>
                <p className="text-2xl font-bold tracking-tight">{analysis.photos.toLocaleString()}</p>
             </Card>
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <Film className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">videos</span>
                </div>
                <p className="text-2xl font-bold tracking-tight">{analysis.videos.toLocaleString()}</p>
             </Card>
             <Card className="bg-[var(--bg-card)] border-[var(--border-subtle)] p-4 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[var(--text-secondary)] mb-1">
                    <HardDrive className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">est. size</span>
                </div>
                <p className="text-2xl font-bold tracking-tight">{analysis.totalSizeEstimate}</p>
             </Card>
        </div>
      )}

      {/* Main Form */}
      <Card className="flex-1 flex flex-col bg-[var(--bg-card)] shadow-none border-[var(--border-subtle)]">
        <CardHeader className="pb-4 flex-none border-b border-[var(--border-subtle)] bg-[var(--accent)]/30">
            <CardTitle className="text-lg font-bold tracking-tight flex items-center gap-2">
                <Sliders className="w-5 h-5" />
                configuration
            </CardTitle>
        </CardHeader>
        
        <CardContent className="p-6 overflow-y-auto">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                {/* Left Column */}
                <div className="space-y-6">
                    <div className="space-y-3">
                        <Label className="uppercase text-xs font-bold text-[var(--text-secondary)] tracking-widest flex items-center gap-2">
                            <Clock className="w-3 h-3" /> timezone
                        </Label>
                        <Input 
                            value={config.timezone} 
                            disabled 
                            className="font-mono bg-[var(--accent)] border-transparent h-10"
                        />
                    </div>

                    <div className="space-y-3">
                        <Label className="uppercase text-xs font-bold text-[var(--text-secondary)] tracking-widest">organization</Label>
                        <div className="grid gap-3">
                            <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="space-y-0.5">
                                    <span className="text-sm font-bold">group by month</span>
                                    <p className="text-xs text-[var(--text-secondary)]">e.g. 2023-01</p>
                                </div>
                                <Switch
                                    checked={config.organizeByMonth}
                                    onCheckedChange={(c) => setConfig({ ...config, organizeByMonth: c })}
                                />
                            </div>

                            <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="space-y-0.5">
                                    <span className="text-sm font-bold">group by day</span>
                                    <p className="text-xs text-[var(--text-secondary)]">e.g. 2023-01-01</p>
                                </div>
                                <Switch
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
                        <Label className="uppercase text-xs font-bold text-[var(--text-secondary)] tracking-widest">settings</Label>
                        <div className="grid gap-3">
                            <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="space-y-0.5">
                                    <span className="text-sm font-bold">test mode</span>
                                    <p className="text-xs text-[var(--text-secondary)]">process 10 items only</p>
                                </div>
                                <Switch
                                    checked={config.limit === 10}
                                    onCheckedChange={(c) => setConfig({ ...config, limit: c ? 10 : 0 })}
                                />
                            </div>
                            
                            <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                                <div className="space-y-0.5">
                                    <span className="text-sm font-bold">save locally</span>
                                    <p className="text-xs text-[var(--text-secondary)]">to <span className="font-mono">memories_output</span> in the project directory</p>
                                </div>
                                <Switch
                                    checked={config.saveLocal}
                                    onCheckedChange={(c) => setConfig({ ...config, saveLocal: c })}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Advanced Settings */}
            <div className="mt-8 border-t border-[var(--border-subtle)] pt-4">
                <button 
                    onClick={() => setShowAdvanced(!showAdvanced)}
                    className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)] hover:text-[var(--primary)] transition-colors w-full"
                >
                    <ChevronDown className={cn("w-4 h-4 transition-transform", showAdvanced && "rotate-180")} />
                    advanced settings
                </button>
                
                {showAdvanced && (
                    <div className="mt-4 grid gap-3 animate-in slide-in-from-top-2 fade-in duration-200">
                        <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--accent)]/50 border border-transparent">
                            <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                    <Zap className="w-4 h-4 text-yellow-500 fill-current" />
                                    <span className="text-sm font-bold">high speed processing</span>
                                </div>
                                <p className="text-xs text-[var(--text-secondary)]">
                                    process multiple files at once. <span className="text-red-500 font-bold">disables pausing.</span>
                                </p>
                            </div>
                            <Switch
                                checked={config.concurrency > 1}
                                onCheckedChange={(c) => setConfig({ ...config, concurrency: c ? 5 : 1 })}
                            />
                        </div>
                    </div>
                )}
            </div>
        </CardContent>
        
        <CardFooter className="bg-[var(--accent)]/30 border-t border-[var(--border-subtle)] p-6 mt-auto">
            <Button onClick={onStart} className="w-full h-12 text-lg font-bold shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] transition-all border border-black">
                start processing
            </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
