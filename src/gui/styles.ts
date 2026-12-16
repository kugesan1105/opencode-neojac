// Scoped by the nj- prefix; colours come from the app's theme so both light and dark follow it.
export const STYLES = `
.nj { height: 100%; overflow: auto; padding: 14px 16px 24px; font-family: var(--v2-font-family-sans, var(--font-family-sans)); font-size: 13px; color: var(--v2-text-text-base); }
.nj-head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.nj-title { font-weight: 600; font-size: 14px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nj-muted { color: var(--v2-text-text-muted); }
.nj-faint { color: var(--v2-text-text-faint); }
.nj-mono { font-family: var(--font-family-mono); font-size: 12px; }
.nj-add { color: var(--v2-state-fg-success); }
.nj-del { color: var(--v2-state-fg-danger); }
.nj-section { margin: 18px 0 8px; font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--v2-text-text-muted); }
.nj-card { border: 1px solid var(--v2-border-border-base); border-radius: 10px; background: var(--v2-background-bg-layer-01); }
.nj-row { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 8px; cursor: pointer; }
.nj-row:hover { background: var(--v2-overlay-simple-overlay-hover); }
.nj-grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nj-pre { margin: 0; padding: 10px 12px; white-space: pre-wrap; word-break: break-word; font-family: var(--font-family-mono); font-size: 12px; line-height: 1.5; max-height: 320px; overflow: auto; }
.nj-empty { padding: 32px 12px; text-align: center; color: var(--v2-text-text-muted); line-height: 1.6; }
.nj-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.nj-chip { padding: 2px 8px; border-radius: 6px; background: var(--v2-background-bg-layer-02); font-family: var(--font-family-mono); font-size: 11px; color: var(--v2-text-text-muted); }
.nj-svg text { font-family: var(--v2-font-family-sans, var(--font-family-sans)); }
.nj-svg .nj-file { cursor: pointer; outline: none; }
.nj-svg .nj-file:hover .nj-file-bg, .nj-svg .nj-file:focus-visible .nj-file-bg { fill: var(--v2-overlay-simple-overlay-hover); }
.nj-app { margin-bottom: 12px; }
.nj-app-head { display: flex; align-items: center; gap: 10px; padding: 10px 12px; }
.nj-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--v2-text-text-faint); flex: none; }
.nj-dot[data-status=running] { background: var(--v2-state-fg-success); }
.nj-dot[data-status=starting] { background: var(--v2-state-fg-warning); }
.nj-call { border-top: 1px solid var(--v2-border-border-muted); padding: 10px 12px; }
.nj-call-head { display: flex; align-items: center; gap: 8px; }
.nj-fields { display: grid; gap: 6px; margin: 8px 0; }
.nj-field { display: grid; grid-template-columns: minmax(80px, 30%) 1fr; gap: 8px; align-items: center; }
.nj-input { width: 100%; box-sizing: border-box; padding: 5px 8px; border-radius: 6px; border: 1px solid var(--v2-border-border-base); background: var(--v2-background-bg-base); color: var(--v2-text-text-base); font-family: var(--font-family-mono); font-size: 12px; outline: none; }
.nj-input:focus { border-color: var(--v2-border-border-focus); }
.nj-result { margin-top: 8px; border-radius: 8px; background: var(--v2-background-bg-layer-02); }
.nj-link { color: var(--v2-text-text-accent); text-decoration: none; cursor: pointer; }
.nj-link:hover { text-decoration: underline; }
.nj-install { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; max-width: 420px; margin: 32px auto; padding: 16px; border-radius: 10px; border: 1px solid var(--v2-border-border-base); background: var(--v2-background-bg-layer-01); }
.nj-install p { margin: 0; }
.nj-small { font-size: 12px; }
.nj-error { color: var(--v2-state-fg-danger); }
.nj-bar { width: 100%; height: 6px; border-radius: 3px; background: var(--v2-background-bg-layer-02); overflow: hidden; }
.nj-bar-fill { height: 100%; background: var(--v2-text-text-accent); transition: width .3s; }
`;
