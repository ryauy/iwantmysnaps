'use client';

import { Download, Package, AlertCircle, Trash2, Check } from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useState } from 'react';

interface DownloadCardProps {
  onDownload?: () => void;
  isPreparing: boolean;
  errors?: string[];
  saveLocal?: boolean;
  onStartOver?: () => void;
  summary?: {
    total: number;
    photos: number;
    videos: number;
    processed: number;
    errors?: number;
    originalPhotos?: number;
    originalVideos?: number;
  };
}

export default function DownloadCard({ onDownload, isPreparing, errors = [], saveLocal = false, onStartOver, summary }: DownloadCardProps) {
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [isCleanedUp, setIsCleanedUp] = useState(false);
  const [hasDownloaded, setHasDownloaded] = useState(false);
  const hasErrors = errors.length > 0;

  const handleDownload = () => {
    if (isCleanedUp) return;
    setHasDownloaded(true);
    onDownload?.();
  };

  const handleCleanup = async () => {
    if (!confirm('If you already have your downloaded files, you can safely remove the temporary files made during processing to free up disk space. Continue?')) {
      return;
    }

    setIsCleaning(true);
    try {
      const res = await fetch('/api/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cleanupAll: true }),
      });
      
      const data = await res.json();
      if (data.success) {
        setIsCleanedUp(true);
        alert(`Cleaned up ${data.deleted} session${data.deleted !== 1 ? 's' : ''}`);
      } else {
        alert('Cleanup failed: ' + (data.message || 'Unknown error'));
      }
    } catch (error) {
      alert('Cleanup failed: ' + (error instanceof Error ? error.message : 'Unknown error'));
    } finally {
      setIsCleaning(false);
    }
  };

  return (
    <div className="w-full h-full flex flex-col gap-6 max-w-2xl mx-auto">
      <Card className="flex flex-col justify-center items-center bg-[var(--bg-card)] border-[var(--border-subtle)]">
        <CardContent className="flex flex-col items-center justify-center p-12 text-center space-y-8 max-w-md">
          
          <div className="relative">
              <div className="absolute inset-0 bg-[var(--primary)] blur-2xl opacity-20 rounded-full" />
              <div className="relative w-32 h-32 bg-[var(--primary)] rounded-full flex items-center justify-center border-4 border-[var(--bg-card)] shadow-xl">
                   <Package className="w-16 h-16 text-black" />
              </div>
          </div>
          
          <div className="space-y-4">
              <h2 className="text-3xl font-bold tracking-tight">
                  {saveLocal ? 'all done!' : 'ready for download'}
              </h2>
              <p className="text-[var(--text-secondary)]">
                  {saveLocal ? (
                      <>
                          your memories have been saved in your project directory to:
                          <code className="block bg-[var(--bg-card)] px-4 py-3 rounded-lg font-mono text-sm border border-[var(--border-subtle)] mt-2">
                              memories_output/
                          </code>
                      </>
                  ) : (
                    hasErrors ? (
                      <>
                        your memories have been successfully processed, except for <span className="font-medium">{errors.length} item{errors.length !== 1 ? 's' : ''}</span> that had issues
                      </>
                    ) : (
                      <>
                        your memories have been successfully processed!
                      </>
                    )
                  )}
              </p>
              
              {summary && (
                  <div className="pt-2 text-sm text-[var(--text-secondary)] text-center">
                      {hasErrors && summary.originalPhotos !== undefined && summary.originalVideos !== undefined ? (
                          <p>
                              you gave me{' '}
                              {summary.originalPhotos > 0 && summary.originalVideos > 0 ? (
                                  <>
                                      <span className="font-medium">{summary.originalPhotos.toLocaleString()} photo{summary.originalPhotos !== 1 ? 's' : ''}</span>
                                      {' and '}
                                      <span className="font-medium">{summary.originalVideos.toLocaleString()} video{summary.originalVideos !== 1 ? 's' : ''}</span>
                                  </>
                              ) : summary.originalPhotos > 0 ? (
                                  <span className="font-medium">{summary.originalPhotos.toLocaleString()} photo{summary.originalPhotos !== 1 ? 's' : ''}</span>
                              ) : summary.originalVideos > 0 ? (
                                  <span className="font-medium">{summary.originalVideos.toLocaleString()} video{summary.originalVideos !== 1 ? 's' : ''}</span>
                              ) : null}
                              {'. '} <br />
                              this zip file contains{' '}
                              {summary.photos > 0 && summary.videos > 0 ? (
                                  <>
                                      <span className="font-medium">{summary.photos.toLocaleString()} photo{summary.photos !== 1 ? 's' : ''}</span>
                                      {' and '}
                                      <span className="font-medium">{summary.videos.toLocaleString()} video{summary.videos !== 1 ? 's' : ''}</span>
                                  </>
                              ) : summary.photos > 0 ? (
                                  <span className="font-medium">{summary.photos.toLocaleString()} photo{summary.photos !== 1 ? 's' : ''}</span>
                              ) : summary.videos > 0 ? (
                                  <span className="font-medium">{summary.videos.toLocaleString()} video{summary.videos !== 1 ? 's' : ''}</span>
                              ) : (
                                  'no media'
                              )}
                          </p>
                      ) : (
                          <p>
                              this zip file contains{' '}
                              {summary.photos > 0 && summary.videos > 0 ? (
                                  <>
                                      <span className="font-medium">{summary.photos.toLocaleString()} photo{summary.photos !== 1 ? 's' : ''}</span>
                                      {' and '}
                                      <span className="font-medium">{summary.videos.toLocaleString()} video{summary.videos !== 1 ? 's' : ''}</span>
                              </>
                          ) : summary.photos > 0 ? (
                              <span className="font-medium">{summary.photos.toLocaleString()} photo{summary.photos !== 1 ? 's' : ''}</span>
                          ) : summary.videos > 0 ? (
                              <span className="font-medium">{summary.videos.toLocaleString()} video{summary.videos !== 1 ? 's' : ''}</span>
                          ) : (
                              'no media'
                          )}
                      </p>
                      )}
                  </div>
              )}
          </div>

          {saveLocal ? (
              <div className="grid gap-3 w-full">
                  <Button
                      onClick={handleDownload}
                      disabled={isPreparing || isCleanedUp}
                      size="lg"
                      className="w-full h-16 text-lg font-bold shadow-lg hover:shadow-xl transition-all"
                  >
                      {isPreparing ? (
                      <>creating zip...</>
                      ) : isCleanedUp ? (
                      <>
                          <Trash2 className="w-5 h-5 mr-3" />
                          files cleaned up
                      </>
                      ) : (
                      <>
                          <Download className="w-5 h-5 mr-3" />
                          download zip (if you want)
                      </>
                      )}
                  </Button>
                  <Button
                      onClick={onStartOver}
                      size="lg"
                      variant="outline"
                      className="w-full h-12 text-lg font-bold"
                  >
                      start over
                  </Button>
                  <Button
                      onClick={handleCleanup}
                      disabled={isCleaning || isPreparing || isCleanedUp}
                      variant="outline"
                      size="sm"
                      className="w-full text-sm"
                  >
                      {isCleaning ? (
                      <>cleaning up...</>
                      ) : isCleanedUp ? (
                      <>
                          <Check className="w-4 h-4 mr-2" />
                          cleaned up
                      </>
                      ) : (
                      <>
                          <Trash2 className="w-4 h-4 mr-2" />
                          clean up temp files
                      </>
                      )}
                  </Button>
              </div>
          ) : (
              <>
                  <Button
                      onClick={handleDownload}
                      disabled={isPreparing || isCleanedUp}
                      size="lg"
                      className="w-full h-16 text-lg font-bold shadow-lg hover:shadow-xl transition-all"
                  >
                      {isPreparing ? (
                      <>creating zip...</>
                      ) : isCleanedUp ? (
                      <>
                          <Trash2 className="w-5 h-5 mr-3" />
                          files cleaned up
                      </>
                      ) : (
                      <>
                          <Download className="w-5 h-5 mr-3" />
                          download zip
                      </>
                      )}
                  </Button>

                  <Button
                      onClick={handleCleanup}
                      disabled={isCleaning || isPreparing || !hasDownloaded || isCleanedUp}
                      variant="outline"
                      size="sm"
                      className="w-full text-sm"
                      title={!hasDownloaded ? 'Download your files first' : undefined}
                  >
                      {isCleaning ? (
                      <>cleaning up...</>
                      ) : isCleanedUp ? (
                      <>
                          <Check className="w-4 h-4 mr-2" />
                          cleaned up
                      </>
                      ) : (
                      <>
                          <Trash2 className="w-4 h-4 mr-2" />
                          clean up temp files (safe after download)
                      </>
                      )}
                  </Button>
              </>
          )}
        </CardContent>
      </Card>

      {/* Errors Section */}
      {hasErrors && (
        <Card className="border-orange-200 bg-orange-50 dark:bg-orange-900/20">
          <CardContent className="p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 text-orange-600 dark:text-orange-400 mt-0.5 shrink-0" />
              <div className="flex-1 space-y-3 min-w-0">
                <div>
                  <p className="font-bold text-orange-700 dark:text-orange-300 text-base">
                    {errors.length} media item{errors.length !== 1 ? 's' : ''} failed to process
                  </p>
                  <p className="text-sm text-orange-600/80 dark:text-orange-400/80 mt-1">
                    these items were skipped and won't be included in your download
                  </p>
                </div>
                
                <div className="mt-2 space-y-2 max-h-64 overflow-y-auto pr-2">
                  {showAllErrors ? (
                    errors.map((e, i) => (
                      <div key={i} className="text-xs text-orange-600/80 dark:text-orange-400/80 border-l-2 border-orange-300 dark:border-orange-700 pl-3 py-1 font-mono bg-orange-100 dark:bg-orange-900/40 rounded break-words break-all">
                        {e}
                      </div>
                    ))
                  ) : (
                    <div className="text-xs text-orange-600/80 dark:text-orange-400/80 border-l-2 border-orange-300 dark:border-orange-700 pl-3 py-1 font-mono bg-orange-100 dark:bg-orange-900/40 rounded break-words break-all">
                      {errors[errors.length - 1]}
                    </div>
                  )}
                </div>
                
                {errors.length > 1 && (
                  <button 
                    onClick={() => setShowAllErrors(!showAllErrors)}
                    className="text-xs font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300 hover:underline"
                  >
                    {showAllErrors ? "hide details" : `view all ${errors.length} errors`}
                  </button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
