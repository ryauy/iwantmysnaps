
type Action = 'chooseFolder' | 'showFolder' | 'saveZip' | 'protect' | 'release';
interface Bridge {
  fileManager?: 'Explorer' | 'Finder';
  postMessage(message: { action: Action; sessionId: string }): Promise<string | null>;
}

export function desktop() {
  if (typeof window === 'undefined') return;
  return (window as Window & {
    webkit?: { messageHandlers?: { iwantmysnaps?: Bridge } };
  }).webkit?.messageHandlers?.iwantmysnaps;
}

export async function native(action: Action, sessionId: string) {
  const handler = desktop();
  if (!handler) throw new Error('Reopen the app to finish this export.');
  return handler.postMessage({ action, sessionId });
}
