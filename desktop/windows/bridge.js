(() => {
  if (window !== top || location.origin !== 'APP_ORIGIN') return;
  const replies = new Map();
  let sequence = 0;
  chrome.webview.addEventListener('message', ({ data }) => {
    const pending = replies.get(data.id);
    if (!pending) return;
    replies.delete(data.id);
    if (data.error) pending.reject(new Error(data.error));
    else pending.resolve(data.value);
  });
  window.webkit = { messageHandlers: { iwantmysnaps: {
    fileManager: 'Explorer',
    postMessage({ action, sessionId }) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        replies.set(id, { resolve, reject });
        chrome.webview.postMessage({ id, action, sessionId });
      });
    }
  } } };
})();
