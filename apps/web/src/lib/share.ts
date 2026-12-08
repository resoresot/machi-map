export type ShareTarget = { title: string; text: string; path: string };
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';
/** Builds a URL from the supplied public path without adding any device data. */
export function shareUrl(path: string): string { return new URL(path, location.origin).toString(); }
export async function shareLink(t: ShareTarget): Promise<ShareResult> {
  const url = shareUrl(t.path);
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ title: t.title, text: t.text, url }); return 'shared'; }
    catch (e) { if ((e as DOMException)?.name === 'AbortError') return 'cancelled'; }
  }
  try { await navigator.clipboard.writeText(`${t.text}\n${url}`); return 'copied'; }
  catch {
    try {
      const ta = document.createElement('textarea'); ta.value = `${t.text}\n${url}`; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
      return ok ? 'copied' : 'failed';
    } catch { return 'failed'; }
  }
}
