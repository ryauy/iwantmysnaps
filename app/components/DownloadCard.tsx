'use client';

import { FolderOpen, Download, Package, AlertCircle, Trash2, Check } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { desktop, native } from '../desktop';
import type { ProgressState } from '../hooks/useProcessing';

interface DownloadCardProps {
  onDownload: () => Promise<boolean | void>;
  sessionId?: string;
  destination?: string;
  progress: ProgressState;
  notices: string[];
  selectedTotal: number;
  saveLocal: boolean;
  onStartOver: () => void;
  onCleanup: () => Promise<boolean>;
}

function Issues({ title, items }: { title: string; items: string[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return null;
  return (
    <Card className="border-orange-200 bg-orange-50 dark:border-orange-800/60 dark:bg-orange-950/40">
      <CardContent className="flex items-start gap-3 p-4 text-orange-800 dark:text-orange-300">
        <AlertCircle className="mt-0.5 size-5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="font-bold">{title}</h3>
          <ul className="max-h-64 space-y-3 overflow-auto text-sm leading-relaxed [overflow-wrap:anywhere]">
            {(expanded ? items : items.slice(0, 2)).map((message, i) => {
              const divider = message.indexOf(' — ');
              return (
                <li key={i}>
                  {divider > 0 && <span className="block font-mono text-xs font-semibold">{message.slice(0, divider)}</span>}
                  {divider > 0 ? message.slice(divider + 3) : message}
                </li>
              );
            })}
          </ul>
          {items.length > 2 && (
            <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="text-xs font-bold uppercase tracking-wider underline">
              {expanded ? 'show less' : 'show all ' + items.length}
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function DownloadCard({
  onDownload, sessionId = '', destination, progress, notices, selectedTotal, saveLocal, onStartOver, onCleanup,
}: DownloadCardProps) {
  const [cleaning, setCleaning] = useState(false);
  const [cleaned, setCleaned] = useState(false);
  const [requested, setRequested] = useState(false);
  const [isPreparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState('');
  const { photos, videos, total, processed, errors, warnings } = progress;
  const saved = photos + videos;
  const trial = total < selectedTotal;
  const local = saveLocal && progress.localFailures < saved;
  const bridge = desktop();
  const isDesktop = !!bridge;
  const fileManager = bridge?.fileManager || 'Finder';
  const needsZip = !!saved && (!saveLocal || progress.localFailures > 0) && !requested;
  const partial = processed < total || errors.length > 0;
  const details = warnings.length + errors.length + notices.length;
  const review = partial || details > 0;
  const title = !saved ? 'no files saved' : partial ? 'partial export'
    : review ? 'check your export' : trial ? 'test export ready' : local ? 'all done!' : 'ready for download';

  useEffect(() => {
    if (isDesktop && !needsZip) void native('release', sessionId).catch(() => {});
  }, [isDesktop, needsZip, sessionId]);

  function restart() {
    if (isDesktop && needsZip && !confirm('Some files are only in the temporary ZIP. Start over without saving them?')) return;
    onStartOver();
  }

  async function download() {
    setPreparing(true);
    setProblem('');
    try {
      if (await onDownload() !== false) setRequested(true);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not start the download. Please try again.');
    } finally {
      setPreparing(false);
    }
  }

  async function clearSession() {
    if (!confirm(isDesktop ? 'Remove the temporary copies? Files you saved will stay in place.' : 'Wait until the download finishes and check your files. This will remove the temporary files for this export and disable the ZIP download.')) return;
    setCleaning(true);
    if (await onCleanup()) {
      setCleaned(true);
      setProblem('');
    } else setProblem('Could not remove the temporary files. Please try again.');
    setCleaning(false);
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col gap-4">
      <Card>
        <CardContent className="mx-auto flex w-full max-w-md flex-col items-center gap-5 p-5 text-center sm:gap-6 sm:p-10">
          <div className="relative">
            <div className="absolute inset-0 rounded-full bg-[var(--primary)] opacity-20 blur-2xl" />
            <div className="relative flex size-20 items-center sm:size-24 justify-center rounded-full border-4 border-[var(--bg-card)] bg-[var(--primary)] shadow-xl">
              {review || !saved ? <AlertCircle className="size-10 text-black sm:size-12" /> : <Package className="size-10 text-black sm:size-12" />}
            </div>
          </div>

          <div className="w-full min-w-0 space-y-2 text-balance" role="status">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {cleaned && !local ? 'temporary files removed' : title}
            </h2>
            {saved > 0 ? (
              <>
                <p className="font-medium tabular-nums">
                  {photos} {photos === 1 ? 'photo' : 'photos'} · {videos} {videos === 1 ? 'video' : 'videos'}
                </p>
                {trial && <p className="text-sm">test mode included {total} of {selectedTotal.toLocaleString()} memories</p>}
                {progress.localFailures > 0 && (
                  <p className="text-sm font-medium text-orange-800 dark:text-orange-300">
                    {progress.localFailures} {progress.localFailures === 1 ? 'file needs' : 'files need'} the ZIP download because the local copy failed.
                  </p>
                )}
                {local && (
                  <p className="text-sm text-[var(--text-secondary)] [overflow-wrap:anywhere]">saved in {isDesktop ? destination : <code>memories_output/</code>}</p>
                )}
                {processed < total && <p className="text-sm text-[var(--text-secondary)]">{total - processed} left to process</p>}
                {details > 0 && (
                  <p className="text-sm text-[var(--text-secondary)]">keep your original ZIPs until you’ve reviewed the details below</p>
                )}
              </>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                {processed < total && !errors.length ? 'processing stopped before the first file finished'
                  : 'check the skipped files below, then try again with a fresh export'}
              </p>
            )}
          </div>

          <div className="grid w-full min-w-0 gap-3">
            {isDesktop && local && (
              <Button onClick={() => native('showFolder', sessionId).catch(() => setProblem('Could not open this folder in ' + fileManager + '.'))}
                variant={needsZip ? 'outline' : 'default'} size="lg" className="h-14 w-full text-lg font-bold">
                <FolderOpen className="mr-2 size-5" />
                show in {fileManager}
              </Button>
            )}
            {saved > 0 && !cleaned && (
              <Button
                onClick={download}
                variant={isDesktop && local && !needsZip ? 'outline' : 'default'}
                disabled={isPreparing || cleaning}
                size="lg"
                className="h-14 w-full text-lg font-bold shadow-lg hover:shadow-xl"
              >
                <Download className="mr-2 size-5" />
                {isDesktop ? isPreparing ? 'saving ZIP…' : requested ? 'save another ZIP' : 'save ZIP'
                  : isPreparing ? 'checking files…' : 'download ZIP'}
              </Button>
            )}
            {problem && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{problem}</p>}
            <Button onClick={restart} disabled={cleaning || isPreparing} size="lg" variant={saved && (!cleaned || (local && isDesktop)) ? 'outline' : 'default'} className="h-12 w-full text-lg font-bold">
              start over
            </Button>
            <Button
              onClick={clearSession} disabled={cleaning || cleaned || isPreparing || needsZip}
              variant="ghost" size="sm" className="h-10 w-full text-sm font-medium text-[var(--text-secondary)]"
            >
              {cleaned ? <Check className="mr-2 size-4" /> : <Trash2 className="mr-2 size-4" />}
              {cleaning ? 'cleaning up…' : cleaned ? 'cleaned up' : 'clean up temp files'}
            </Button>
          </div>
        </CardContent>
      </Card>
      <Issues title={errors.length + (errors.length === 1 ? ' file skipped' : ' files skipped')} items={errors} />
      <Issues title="saved with issues" items={warnings} />
      <Issues title="export details" items={notices} />
    </div>
  );
}
