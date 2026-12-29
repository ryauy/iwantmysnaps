import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import DownloadCard from './DownloadCard';
import type { ProgressState } from '../hooks/useProcessing';

function render(state: Partial<ProgressState>) {
  const progress: ProgressState = {
    processed: 2, total: 2, currentFile: '', status: 'complete',
    errors: [], warnings: [], localFailures: 0, photos: 0, videos: 0, ...state,
  };
  return renderToStaticMarkup(
    <DownloadCard progress={progress} selectedTotal={2} notices={[]} saveLocal
      onDownload={async () => {}} onStartOver={() => {}} onCleanup={async () => true} />,
  );
}

it('never offers an empty download or claims a successful local save', () => {
  const html = render({ errors: ['bad.jpg — unreadable', 'bad.mp4 — unreadable'] });
  expect(html).toContain('no files saved');
  expect(html).toContain('2 files skipped');
  expect(html).toContain('start over');
  expect(html).not.toMatch(/all done|download ZIP|memories_output/);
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
