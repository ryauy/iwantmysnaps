import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import DownloadCard from './DownloadCard';
import type { ProgressState } from '../hooks/useProcessing';

afterEach(() => vi.unstubAllGlobals());

function render(state: Partial<ProgressState>, saveLocal = true) {
  const progress: ProgressState = {
    processed: 2, total: 2, currentFile: '', status: 'complete',
    errors: [], warnings: [], localFailures: 0, photos: 0, videos: 0, ...state,
  };
  return renderToStaticMarkup(
    <DownloadCard progress={progress} selectedTotal={2} notices={[]} saveLocal={saveLocal}
      onDownload={async () => true} onStartOver={async () => {}} />,
  );
}

it('never offers an empty download or claims a successful local save', () => {
  const html = render({ errors: ['bad.jpg — unreadable', 'bad.mp4 — unreadable'] });
  expect(html).toContain('no files saved');
  expect(html).toContain('2 files skipped');
  expect(html).toContain('start over');
  expect(html).not.toMatch(/all done|download ZIP|memories_output|clean up temp/);
});

it.each(['Finder', 'Explorer'])('keeps the ZIP available without asking %s users to manage temporary files', fileManager => {
  vi.stubGlobal('window', { webkit: { messageHandlers: { iwantmysnaps: { fileManager } } } });
  const saved = render({ photos: 1, videos: 1 });
  expect(saved).toContain('show in ' + fileManager);
  expect(saved).toContain('save ZIP');
  expect(saved).not.toMatch(/clean up temp|before you quit/);
  const unsaved = render({ photos: 1, videos: 1 }, false);
  expect(unsaved).toContain('save the ZIP before you quit or start over');
  expect(unsaved).not.toMatch(/clean up temp|all done/);
  const partial = render({ photos: 1, videos: 1, localFailures: 1 });
  expect(partial).toContain('1 file couldn’t be saved to your folder');
  expect(partial).toContain('save the ZIP');
  expect(partial).not.toMatch(/clean up temp|all done/);
});

it('offers recovered files without hiding partial failures or lost captions', () => {
  const html = render({ videos: 1, errors: ['unreadable photo'], warnings: ['missing caption'] });
  expect(html).toContain('partial export');
  expect(html).toContain('0 photos · 1 video');
  expect(html).toContain('download ZIP');
  expect(html).toContain('unreadable photo');
  expect(html).toContain('missing caption');
  expect(html).not.toContain('all done');
});

it('identifies a ZIP-only recovery if the local copy failed', () => {
  const html = render({ photos: 1, videos: 1, localFailures: 2, warnings: ['copy failed'] });
  expect(html).toContain('download ZIP');
  expect(html).not.toMatch(/all done|memories_output/);
});
