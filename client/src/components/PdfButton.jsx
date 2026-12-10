import { useEffect, useRef, useState } from 'react';

// On the iPad home-screen app (standalone, no Safari bar) a PDF opened in the same window leaves no
// way back. There the button opens the iOS share sheet (Print, Save to Files, Teams), or failing that
// an in-app viewer with a Close button. In a normal browser it opens a new tab.
export function isStandalone() {
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone);
}

export default function PdfButton({ url, fileName, className = 'button', children }) {
  const label = typeof children === 'string' ? children : fileName;
  const standalone = isStandalone();
  const [file, setFile] = useState(null);
  const [failed, setFailed] = useState(false);
  const [viewerUrl, setViewerUrl] = useState(null);
  const loading = useRef(null);

  function load() {
    loading.current ??= fetch(url, { credentials: 'same-origin' })
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.blob(); })
      .then((blob) => { const f = new File([blob], fileName, { type: 'application/pdf' }); setFile(f); setFailed(false); return f; })
      .catch((err) => { loading.current = null; setFailed(true); throw err; });
    return loading.current;
  }

  // The share sheet must open straight from the tap, so the file is fetched ahead of time.
  useEffect(() => { if (standalone) load().catch(() => {}); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (viewerUrl) URL.revokeObjectURL(viewerUrl); }, [viewerUrl]);

  async function onClick() {
    if (!standalone) { window.open(url, '_blank', 'noopener'); return; }
    let f = file;
    if (!f) { try { f = await load(); } catch { return; } }
    if (navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f], title: label }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    setViewerUrl(URL.createObjectURL(f));
  }

  return (
    <>
      <button type="button" className={className} onClick={onClick} disabled={standalone && !file && !failed}>{children}</button>
      {failed && <span className="notice error" role="alert">Could not load the PDF. Tap the button to try again.</span>}
      {viewerUrl && (
        <div className="pdf-viewer" role="dialog" aria-modal="true" aria-label={label}>
          <div className="pdf-viewer-bar">
            <button type="button" className="button primary" onClick={() => setViewerUrl(null)}>Close</button>
            <strong>{label}</strong>
            <a className="button" href={viewerUrl} download={fileName}>Download</a>
          </div>
          <iframe title={label} src={viewerUrl} />
        </div>
      )}
    </>
  );
}
