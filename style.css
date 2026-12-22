/* SUGBK Tickets — UI v7: Refined Dark Stadium Glass, Ultra Clean & Lightweight */
:root {
  --bg: #05070d;
  --surface: rgba(11, 15, 25, 0.84);
  --surface-solid: rgba(10, 14, 24, 0.92);
  --surface-elevated: rgba(255, 255, 255, 0.045);
  --line: rgba(255, 255, 255, 0.09);
  --line-strong: rgba(255, 255, 255, 0.16);
  --accent: #ff3b52;
  --accent-2: #ff7a59;
  --accent-soft: rgba(255, 59, 82, 0.14);
  --accent-line: rgba(255, 92, 110, 0.45);
  --amber: #ffc857;
  --mint: #4ee3b5;
  --text: #f4f6fb;
  --text-dim: #9aa5bc;
  --text-faint: #67728a;
  --seat-sold: #3a4252;
  --seat-picked: #ffc93c;
  --display: 'Sora', 'Plus Jakarta Sans', system-ui, sans-serif;
  --sans: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --r-lg: 22px;
  --r-md: 14px;
  --pad: 16px;
  --ease: cubic-bezier(0.22, 0.8, 0.24, 1);
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  font-family: var(--sans);
  -webkit-tap-highlight-color: transparent;
}

html, body {
  height: 100%;
  height: 100dvh;
  overflow: hidden;
  overscroll-behavior: none;
}

body {
  background: radial-gradient(ellipse at 50% 0%, #151f35 0%, #090e1a 52%, #05070d 100%);
  color: var(--text);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

button { font: inherit; color: inherit; }
button:focus-visible, input:focus-visible, select:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.hidden { display: none !important; }

#gl {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  z-index: 0;
  touch-action: none;
  outline: none;
  transform: translateZ(0);
}

.vignette {
  position: fixed;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    linear-gradient(180deg, rgba(3, 6, 12, 0.28), transparent 22%, transparent 72%, rgba(2, 4, 9, 0.48)),
    radial-gradient(ellipse at center, transparent 58%, rgba(1, 3, 8, 0.42) 100%);
}
body.day .vignette {
  background:
    linear-gradient(180deg, rgba(10, 20, 40, 0.12), transparent 28%),
    radial-gradient(ellipse at center, transparent 62%, rgba(20, 40, 80, 0.22) 100%);
}

.glass {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
@media (min-width: 961px) and (hover: hover) {
  .glass {
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
}

/* ===== SPLASH ===== */
.splash-screen {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: linear-gradient(180deg, rgba(3, 6, 12, 0.08) 0%, rgba(3, 6, 12, 0.38) 42%, rgba(3, 6, 12, 0.94) 100%);
  transition: opacity 0.7s ease;
  pointer-events: none;
}
.splash-screen.fade-out { opacity: 0; }
.splash-content {
  text-align: center;
  padding: 24px 20px calc(40px + env(safe-area-inset-bottom));
  pointer-events: auto;
  animation: rise 0.9s 0.12s var(--ease) both;
}
@keyframes rise {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: none; }
}
.splash-sub {
  letter-spacing: 4.5px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--accent);
  margin-bottom: 12px;
}
.splash-title {
  font-family: var(--display);
  font-size: clamp(32px, 6.2vw, 62px);
  font-weight: 800;
  letter-spacing: -1.2px;
  line-height: 1.05;
  margin-bottom: 10px;
  background: linear-gradient(180deg, #fff 30%, #c4cde0 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.splash-desc {
  color: var(--text-dim);
  margin-bottom: 22px;
  font-size: 11.5px;
  letter-spacing: 2.2px;
  text-transform: uppercase;
  font-weight: 600;
}
.splash-credit {
  margin: -8px 0 22px;
  font-size: 12px;
  letter-spacing: 1.8px;
  color: var(--text-dim);
}
.splash-credit b { color: var(--accent); font-weight: 700; }
.splash-loader {
  width: 132px;
  height: 3px;
  background: rgba(255, 255, 255, 0.12);
  margin: 22px auto 0;
  overflow: hidden;
  border-radius: 3px;
}
.splash-loader i {
  display: block;
  height: 100%;
  width: 100%;
  background: linear-gradient(90deg, var(--accent), var(--accent-2));
  transform-origin: left;
  animation: load 1.6s ease forwards;
}
@keyframes load {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

/* ===== TOMBOL ===== */
.btn-primary, .btn-gold {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: #fff;
  border: 0;
  padding: 13px 28px;
  border-radius: 999px;
  font-family: var(--display);
  font-weight: 700;
  font-size: 12.5px;
  letter-spacing: 0.5px;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(255, 59, 82, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.25);
  transition: transform 0.2s var(--ease), filter 0.2s, opacity 0.25s;
}
.btn-gold {
  background: linear-gradient(135deg, #ffd978, var(--amber));
  color: #2a1d00;
  box-shadow: 0 8px 22px rgba(255, 200, 87, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.45);
}
.btn-primary:hover:not(:disabled) { transform: translateY(-1px); filter: brightness(1.06); }
.btn-primary:active:not(:disabled) { transform: scale(0.97); }
.btn-primary:disabled { opacity: 0.55; cursor: wait; box-shadow: none; }

.btn-secondary {
  background: rgba(255, 255, 255, 0.06);
  color: var(--text);
  border: 1px solid var(--line-strong);
  padding: 12px 20px;
  border-radius: 999px;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s, transform 0.2s var(--ease);
}
.btn-secondary:hover { background: rgba(255, 255, 255, 0.12); border-color: rgba(255, 255, 255, 0.28); }
.btn-secondary:active { transform: scale(0.97); }
.full-width { width: 100%; margin-top: 10px; }

.icon-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  background: var(--surface-solid);
  color: #fff;
  font-size: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s, border-color 0.2s;
}
.icon-btn:hover { background: rgba(255, 255, 255, 0.14); border-color: var(--accent-line); }

.chip-btn {
  background: var(--surface-solid);
  color: var(--text);
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  padding: 7px 14px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.2s, color 0.2s;
}
.chip-btn:hover { border-color: var(--accent-line); color: var(--accent); }

/* ===== DASHBOARD ===== */
.dashboard {
  position: fixed;
  inset: 0;
  z-index: 10;
  padding: var(--pad);
  padding-bottom: calc(var(--pad) + env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  gap: 14px;
  pointer-events: none;
  animation: fadeIn 0.6s ease both;
}
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.dashboard > * {
  pointer-events: auto;
  transition: transform 0.5s var(--ease), opacity 0.35s ease;
}

.topbar {
  grid-column: 1 / -1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 9px 14px 9px 16px;
  border-radius: 999px;
}
.brand-mark { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.brand-dot {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  position: relative;
  box-shadow: 0 4px 14px rgba(255, 59, 82, 0.38);
  flex-shrink: 0;
}
.brand-dot::after {
  content: '';
  position: absolute;
  inset: 7px;
  border: 2px solid rgba(255, 255, 255, 0.92);
  border-radius: 50%;
}
.brand-mark span { display: flex; flex-direction: column; line-height: 1; }
.brand-mark b { font-family: var(--display); font-size: 14.5px; font-weight: 800; letter-spacing: 1.4px; }
.brand-mark small { font-size: 8.5px; letter-spacing: 3px; color: var(--text-faint); margin-top: 3px; font-weight: 700; }

.match-info { text-align: center; min-width: 0; }
.badge-live {
  display: inline-block;
  font-size: 8.5px;
  font-weight: 800;
  letter-spacing: 1.8px;
  color: #fff;
  background: var(--accent);
  padding: 2px 8px;
  border-radius: 999px;
  margin-bottom: 3px;
}
.match-info h2 {
  font-family: var(--display);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 1px;
  white-space: nowrap;
}
.match-info h2 em { font-style: normal; color: var(--text-faint); font-weight: 600; margin: 0 5px; font-size: 11px; }
.match-info p { font-size: 11px; color: var(--text-dim); margin-top: 2px; font-weight: 500; }

.top-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.user-badge {
  border: 1px solid var(--line);
  background: var(--surface-elevated);
  padding: 7px 13px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-dim);
  white-space: nowrap;
}
.pulse-dot { position: relative; width: 7px; height: 7px; border-radius: 50%; background: var(--mint); }
.pulse-dot::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: rgba(78, 227, 181, 0.55); animation: pulse 2s infinite; will-change: transform, opacity; }
@keyframes pulse {
  0% { transform: scale(1); opacity: 1; }
  70% { transform: scale(3); opacity: 0; }
  100% { transform: scale(3); opacity: 0; }
}

.side-panel {
  grid-column: 1;
  grid-row: 2;
  padding: 18px 16px 16px;
  display: flex;
  flex-direction: column;
  min-height: 0;
  contain: layout style;
}
.stage { grid-column: 2; grid-row: 2; position: relative; pointer-events: none !important; min-height: 0; }
.stage > * { pointer-events: auto; }

.dashboard.pov-mode .topbar { transform: translateY(-130%); opacity: 0; pointer-events: none; }
.dashboard.pov-mode .side-panel { transform: translateX(-120%); opacity: 0; pointer-events: none; }
.dashboard.pov-mode .stage > * { opacity: 0; pointer-events: none; }

/* ===== PANEL ===== */
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 12px;
  flex-shrink: 0;
  padding: 0 2px;
}
.section-head h3 { font-family: var(--display); font-size: 19px; font-weight: 700; letter-spacing: -0.3px; }
.step-pill {
  font-size: 10px;
  color: var(--accent);
  background: var(--accent-soft);
  border: 1px solid rgba(255, 59, 82, 0.2);
  padding: 4px 10px;
  border-radius: 999px;
  white-space: nowrap;
  letter-spacing: 0.4px;
  font-weight: 700;
  flex-shrink: 0;
}
.muted { font-size: 12px; color: var(--text-dim); margin-top: 4px; line-height: 1.5; }
.panel-body {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
  padding: 0 2px 4px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.16) transparent;
}
.panel-body::-webkit-scrollbar { width: 4px; }
.panel-body::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.16); border-radius: 4px; }

.zone-list { display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
.zone-card {
  --c: var(--accent);
  display: grid;
  grid-template-columns: 4px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  text-align: left;
  width: 100%;
  background: var(--surface-elevated);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  padding: 12px 13px;
  color: inherit;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s, transform 0.2s var(--ease);
}
.zone-card:hover {
  background: rgba(255, 255, 255, 0.085);
  border-color: color-mix(in srgb, var(--c) 55%, transparent);
  transform: translateX(3px);
}
.zone-card:active { transform: scale(0.985); }
.zone-bar { width: 4px; height: 34px; border-radius: 4px; background: var(--c); box-shadow: 0 0 12px color-mix(in srgb, var(--c) 50%, transparent); }
.zone-card b { display: block; font-size: 13.5px; font-weight: 700; line-height: 1.25; }
.zone-card small { display: block; font-size: 11px; color: var(--text-dim); font-weight: 500; margin-top: 2px; }
.zone-card .zp { text-align: right; font-family: var(--display); font-weight: 700; font-size: 13px; color: var(--amber); white-space: nowrap; }
.zone-card .zp small { font-family: var(--sans); font-weight: 500; color: var(--text-faint); font-size: 10.5px; margin-top: 2px; }

.venue-info {
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: rgba(255, 255, 255, 0.03);
  font-size: 11.5px;
  color: var(--text-dim);
  line-height: 1.55;
  flex-shrink: 0;
}
.venue-info b { color: var(--text); }
.cat-legend { display: flex; flex-wrap: wrap; gap: 6px 12px; margin-bottom: 8px; }
.cat-legend span { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: var(--text); }
.cat-legend i { width: 9px; height: 9px; border-radius: 3px; display: inline-block; }

.link-back { background: none; border: none; color: var(--accent); font-size: 12.5px; font-weight: 700; cursor: pointer; text-align: left; padding: 2px 0; flex-shrink: 0; }
.link-back:hover { text-decoration: underline; text-underline-offset: 3px; }
.zone-hero {
  padding: 15px;
  border-radius: var(--r-md);
  background: linear-gradient(135deg, var(--accent-soft), rgba(255, 255, 255, 0.03));
  border: 1px solid var(--accent-line);
  flex-shrink: 0;
}
.zone-hero small { color: var(--text-dim); font-size: 10px; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 700; }
.zone-hero h4 { font-family: var(--display); font-size: 20px; font-weight: 700; margin: 4px 0 3px; letter-spacing: -0.3px; }
.zone-hero .price { font-family: var(--display); font-size: 16px; font-weight: 700; color: var(--amber); }
.avail { font-size: 12px; color: var(--text-dim); margin-top: 4px; }
.avail b { color: #fff; font-weight: 700; }

.block-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.block-chip {
  background: var(--surface-elevated);
  border: 1px solid var(--line);
  color: inherit;
  border-radius: 12px;
  padding: 10px 6px;
  cursor: pointer;
  text-align: center;
  transition: background 0.2s, border-color 0.2s, transform 0.2s var(--ease);
}
.block-chip:hover { background: var(--accent-soft); border-color: var(--accent-line); transform: translateY(-1px); }
.block-chip:active { transform: scale(0.96); }
.block-chip b { display: block; font-family: var(--display); font-size: 15px; font-weight: 700; }
.block-chip small { font-size: 10px; color: var(--text-dim); font-weight: 500; }

.panel-h4 { font-size: 10px; letter-spacing: 1.8px; text-transform: uppercase; color: var(--text-faint); font-weight: 700; }
.legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 11.5px; color: var(--text-dim); font-weight: 500; }
.dot { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
.dot.sold { background: var(--seat-sold); }
.dot.picked { background: var(--seat-picked); }
.seat-summary {
  padding: 14px;
  border-radius: var(--r-md);
  background: linear-gradient(135deg, rgba(255, 200, 87, 0.14), rgba(255, 200, 87, 0.04));
  border: 1px solid rgba(255, 200, 87, 0.35);
}
.seat-summary small { color: var(--text-dim); font-size: 10px; letter-spacing: 0.8px; text-transform: uppercase; font-weight: 700; }
.seat-summary h5 { font-family: var(--display); font-size: 15px; font-weight: 700; margin: 4px 0 12px; }
.seat-summary .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.seat-summary .btn-secondary, .seat-summary .btn-primary { padding: 10px 8px; font-size: 11.5px; }

/* ===== HUD STAGE ===== */
.stage-hud { position: absolute; z-index: 5; top: 0; left: 0; right: 0; display: flex; justify-content: space-between; align-items: center; gap: 8px; pointer-events: none !important; }
.stage-hud > * { pointer-events: auto; }
.crumbs { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.crumbs button { background: var(--surface-solid); border: 1px solid var(--line-strong); color: var(--text); padding: 6px 13px; border-radius: 999px; font-size: 11.5px; font-weight: 600; cursor: pointer; transition: border-color 0.2s; }
.crumbs button:hover { border-color: var(--accent-line); }
.crumbs button.current { border-color: var(--accent-line); color: var(--accent); cursor: default; }
.crumbs i { color: var(--text-faint); font-style: normal; font-size: 11px; }

.sec-badge { position: absolute; z-index: 5; left: 4px; bottom: 72px; display: flex; align-items: center; gap: 12px; pointer-events: none; }
.sec-badge b {
  font-family: var(--display);
  font-size: 48px;
  line-height: 1;
  font-weight: 800;
  letter-spacing: -2px;
  background: linear-gradient(180deg, #fff 35%, #ffb3bb 130%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.5));
}
.sec-badge span { display: flex; flex-direction: column; gap: 2px; }
.sec-badge i { font-style: normal; font-size: 10.5px; font-weight: 800; letter-spacing: 1.8px; text-transform: uppercase; color: var(--accent); }
.sec-badge small { font-size: 11.5px; color: #dbe1ee; font-weight: 500; }

.stage-hint { position: absolute; z-index: 5; right: 4px; bottom: 72px; background: rgba(8, 11, 19, 0.72); border: 1px solid var(--line); padding: 6px 13px; border-radius: 999px; font-size: 11px; color: var(--text-dim); pointer-events: none !important; font-weight: 500; }
.bottom-step-bar { position: absolute; z-index: 5; left: 0; right: 0; bottom: 0; padding: 11px 16px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.progress-steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; font-size: 10px; letter-spacing: 1.1px; text-transform: uppercase; text-align: center; color: var(--text-faint); font-weight: 700; counter-reset: stp; }
.progress-steps span { counter-increment: stp; display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 2px 0; transition: color 0.25s; }
.progress-steps span::before { content: counter(stp); width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; border: 1px solid var(--line-strong); transition: all 0.25s; letter-spacing: 0; }
.progress-steps span.active { color: var(--text-dim); }
.progress-steps span.active::before { background: var(--accent-soft); border-color: var(--accent-line); color: var(--accent); }
.progress-steps span.current { color: #fff; }
.progress-steps span.current::before { background: linear-gradient(135deg, var(--accent), var(--accent-2)); border-color: transparent; color: #fff; box-shadow: 0 3px 12px rgba(255, 59, 82, 0.45); }

.tooltip { position: fixed; z-index: 30; pointer-events: none; background: var(--surface-solid); border: 1px solid var(--accent-line); padding: 9px 12px; border-radius: 12px; font-size: 12px; line-height: 1.45; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.5); max-width: 230px; }
.tooltip b { font-size: 12.5px; display: block; font-weight: 700; }
.tooltip .tp { color: var(--amber); font-weight: 700; }
.tooltip small { color: var(--text-dim); }

/* ===== POV ===== */
.pov-ui { position: fixed; inset: 0; z-index: 20; pointer-events: none; animation: fadeIn 0.45s ease both; }
.pov-ui > * { pointer-events: auto; }
.view-header { position: absolute; top: calc(14px + env(safe-area-inset-top)); left: 14px; display: flex; align-items: center; gap: 8px; }
.seat-pill { background: var(--surface-solid); border: 1px solid var(--line-strong); padding: 9px 16px; border-radius: 999px; font-family: var(--display); font-size: 12px; font-weight: 700; }
.pov-chips { position: absolute; top: calc(14px + env(safe-area-inset-top)); right: 14px; display: flex; flex-direction: column; gap: 6px; align-items: flex-end; pointer-events: none !important; }
.pov-chips span { background: var(--surface-solid); border: 1px solid var(--line); padding: 6px 12px; border-radius: 999px; font-size: 11px; color: var(--text-dim); font-weight: 500; }
.pov-chips b { color: var(--amber); font-weight: 700; }
.pov-hint { position: absolute; left: 50%; bottom: 120px; transform: translateX(-50%); background: var(--surface-solid); border: 1px solid var(--line); padding: 7px 14px; border-radius: 999px; font-size: 11px; color: var(--text-dim); pointer-events: none !important; white-space: nowrap; animation: hintFade 6s ease forwards; }
@keyframes hintFade { 0%, 70% { opacity: 1; } 100% { opacity: 0; visibility: hidden; } }
.pov-bottom { position: absolute; left: 0; right: 0; bottom: 0; padding: 0 14px calc(14px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none !important; }
.pov-bottom > * { pointer-events: auto; }
.pov-caption { background: var(--surface-solid); border: 1px solid var(--line); padding: 6px 14px; border-radius: 999px; font-size: 11.5px; color: var(--text-dim); }
.view-actions { display: grid; grid-template-columns: 1fr 1.25fr; gap: 10px; width: min(500px, 100%); }

/* ===== MODAL ORDER ===== */
.modal { position: fixed; inset: 0; z-index: 1000; padding: 16px; background: rgba(2, 4, 9, 0.82); display: flex; align-items: center; justify-content: center; animation: fadeIn 0.22s ease; }
.modal-card { width: 100%; max-width: 440px; border-radius: 24px; background: linear-gradient(160deg, rgba(19, 25, 39, 0.98), rgba(8, 11, 19, 0.98)); }
.order-card { padding: 22px; max-height: 92dvh; overflow-y: auto; }
.order-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
.order-head h3 { font-family: var(--display); font-size: 20px; font-weight: 700; letter-spacing: -0.3px; }
.order-summary { border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); padding: 2px 14px; border-radius: var(--r-md); margin-bottom: 16px; }
.order-summary p { display: flex; justify-content: space-between; gap: 14px; padding: 11px 0; font-size: 13px; border-bottom: 1px solid var(--line); }
.order-summary p:last-child { border: none; }
.order-summary span { color: var(--text-dim); }
.order-summary .total strong { color: var(--amber); font-family: var(--display); font-size: 16px; }
.pay-note { margin: 4px 0 14px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 12px; background: rgba(255, 255, 255, 0.035); font-size: 12px; line-height: 1.55; color: var(--text-dim); }
.pay-note b { color: var(--accent); }
.order-success { text-align: center; padding: 4px 0; }
.order-success h4 { font-family: var(--display); font-size: 21px; margin-bottom: 6px; }
.check-icon { width: 54px; height: 54px; margin: 0 auto 12px; border-radius: 50%; color: #04170f; display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 800; background: var(--mint); box-shadow: 0 8px 24px rgba(78, 227, 181, 0.36); }
.ticket { display: grid; grid-template-columns: 1fr auto; text-align: left; margin: 0 auto 12px; background: linear-gradient(135deg, #1a2338, #0b111d); border: 1px solid var(--accent-line); border-radius: var(--r-md); overflow: hidden; }
.ticket .tl { padding: 14px; }
.ticket .tl small { color: var(--accent); font-size: 10px; letter-spacing: 2px; text-transform: uppercase; font-weight: 800; }
.ticket .tl h5 { font-family: var(--display); font-size: 16px; font-weight: 700; margin: 4px 0 10px; }
.ticket .tl dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 12px; }
.ticket .tl dt { color: var(--text-dim); }
.ticket .tl dd { font-weight: 600; word-break: break-word; }
.ticket .tr { padding: 12px; border-left: 1px dashed rgba(255, 255, 255, 0.2); display: flex; align-items: center; background: rgba(255, 255, 255, 0.03); }
.ticket .tr svg { width: 80px; height: 80px; border-radius: 8px; background: #fff; padding: 4px; }
.ticket-code { font-family: var(--display); font-weight: 700; letter-spacing: 2px; color: var(--amber); font-size: 14px; margin-bottom: 8px; }

/* ===== TOGGLE ===== */
.theme-toggle, .quality-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.06);
  color: var(--text);
  border: 1px solid var(--line-strong);
  padding: 7px 12px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  transition: border-color 0.2s, background 0.2s;
}
.theme-toggle:hover, .quality-toggle:hover { border-color: var(--accent-line); background: rgba(255, 255, 255, 0.11); }
.splash-content .theme-toggle { margin-bottom: 16px; }
.splash-content .quality-toggle { margin: 0 6px 16px 0; }

/* ===== RESPONSIF MOBILE ===== */
@media (max-width: 960px) {
  :root { --pad: 10px; }
  .dashboard { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: 8px; }
  .topbar, .side-panel, .stage { min-width: 0; }
  .topbar { padding: 8px 10px; border-radius: 16px; gap: 8px; }
  .brand-mark small, .match-info p, .badge-live, .user-badge { display: none; }
  .brand-dot { width: 24px; height: 24px; border-radius: 7px; }
  .brand-dot::after { inset: 6px; }
  .brand-mark b { font-size: 13px; letter-spacing: 1px; }
  .match-info h2 { font-size: 11.5px; letter-spacing: 0.4px; }
  .match-info h2 em { margin: 0 3px; font-size: 10px; }
  .top-actions { gap: 5px; }
  .theme-toggle, .quality-toggle { padding: 6px 9px; font-size: 10.5px; gap: 4px; }
  .theme-toggle svg { width: 13px; height: 13px; }
  .stage { grid-column: 1; grid-row: 2; }
  .side-panel { grid-column: 1; grid-row: 3; max-height: 36vh; padding: 13px 12px 12px; border-radius: 20px; }
  .section-head { margin-bottom: 10px; }
  .section-head h3 { font-size: 16.5px; }
  .section-head .muted, .stage-hint, .sec-badge small, .pov-caption { display: none; }
  .panel-body { gap: 10px; }
  .zone-list { flex-direction: row; overflow-x: auto; gap: 8px; padding-bottom: 2px; scroll-snap-type: x proximity; scrollbar-width: none; flex-shrink: 0; }
  .zone-list::-webkit-scrollbar { display: none; }
  .zone-card { width: 224px; flex-shrink: 0; scroll-snap-align: start; padding: 11px 12px; min-height: 60px; }
  .zone-bar { height: 30px; }
  .venue-info { padding: 10px 12px; font-size: 11px; }
  .cat-legend { gap: 5px 10px; margin-bottom: 6px; }
  .crumbs { flex-wrap: nowrap; overflow-x: auto; max-width: calc(100% - 110px); scrollbar-width: none; }
  .crumbs::-webkit-scrollbar { display: none; }
  .crumbs button { white-space: nowrap; flex-shrink: 0; padding: 6px 12px; font-size: 11px; }
  .stage-hud .chip-btn { flex-shrink: 0; }
  .sec-badge { left: 2px; bottom: 54px; gap: 8px; }
  .sec-badge b { font-size: 32px; letter-spacing: -1.2px; }
  .sec-badge i { font-size: 9.5px; letter-spacing: 1.4px; }
  .bottom-step-bar { padding: 9px 10px; border-radius: 14px; }
  .progress-steps { font-size: 9.5px; letter-spacing: 0.8px; }
  .progress-steps span::before { display: none; }
  .dashboard.pov-mode .side-panel { transform: translateY(130%); }
  .pov-hint { bottom: 92px; }
  .view-actions { width: 100%; }
}

@media (max-width: 960px) and (max-height: 520px) and (orientation: landscape) {
  .dashboard { grid-template-columns: 270px minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .topbar { padding: 6px 12px; border-radius: 14px; }
  .side-panel { grid-column: 1; grid-row: 2; max-height: none; border-radius: var(--r-lg); }
  .stage { grid-column: 2; grid-row: 2; }
  .zone-list { flex-direction: column; overflow: visible; }
  .zone-card { width: 100%; }
  .sec-badge { bottom: 48px; }
  .sec-badge b { font-size: 28px; }
  .dashboard.pov-mode .side-panel { transform: translateX(-120%); }
  .pov-bottom { padding-bottom: calc(10px + env(safe-area-inset-bottom)); }
  .pov-hint { bottom: 70px; }
}

@media (max-width: 560px) {
  .ticket { grid-template-columns: 1fr; }
  .ticket .tr { border-left: none; border-top: 1px dashed rgba(255, 255, 255, 0.2); justify-content: center; }
  .pov-chips { top: calc(62px + env(safe-area-inset-top)); }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
}
/* ===== UI v20: panel melayang, transparan, bisa disembunyikan; stadion tidak tertutup ===== */
.head-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.panel-hide { width: 28px; height: 28px; border-radius: 50%; border: 1px solid var(--line-strong); background: rgba(255, 255, 255, 0.06); color: var(--text); font-size: 14px; line-height: 1; cursor: pointer; display: grid; place-items: center; transition: background 0.2s, border-color 0.2s; }
.panel-hide:hover { background: var(--accent-soft); border-color: var(--accent-line); }
.panel-open { position: fixed; z-index: 11; left: var(--pad); top: 84px; display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 999px; cursor: pointer; border: 1px solid var(--accent-line); background: linear-gradient(135deg, rgba(255, 59, 82, 0.9), rgba(255, 122, 89, 0.9)); color: #fff; font-weight: 800; font-size: 12.5px; letter-spacing: 0.3px; box-shadow: 0 10px 28px rgba(255, 59, 82, 0.35); animation: fadeIn 0.3s ease both; }
.panel-open i { width: 8px; height: 8px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.25); }
.dashboard.pov-mode .panel-open { display: none !important; }
.side-panel { transition: transform 0.5s var(--ease), opacity 0.35s ease; }
.dashboard.panel-collapsed .side-panel { transform: translateX(-115%); opacity: 0; pointer-events: none; }
.zone-card { position: relative; overflow: hidden; }
.zone-card::before { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, color-mix(in srgb, var(--c) 16%, transparent), transparent 55%); opacity: 0.7; pointer-events: none; }
.zone-card:hover { transform: translateX(3px); }
@media (min-width: 961px) {
  .dashboard { grid-template-columns: 316px minmax(0, 1fr); }
  .topbar { background: linear-gradient(180deg, rgba(10, 14, 24, 0.6), rgba(10, 14, 24, 0.38)); }
  .side-panel { background: linear-gradient(165deg, rgba(14, 20, 34, 0.66), rgba(8, 11, 19, 0.46)); border-color: rgba(255, 255, 255, 0.1); border-radius: 26px; padding: 18px 14px 14px; box-shadow: 0 18px 50px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.08); }
  .side-panel::before { content: ''; position: absolute; left: 22px; right: 22px; top: 0; height: 2px; background: linear-gradient(90deg, transparent, var(--accent), transparent); opacity: 0.8; border-radius: 2px; }
  .side-panel { position: relative; }
  .zone-card { padding: 9px 12px; }
  .stage-hint { display: none; }
}
@media (max-width: 960px) {
  .panel-open { left: 50%; top: auto; bottom: calc(var(--pad) + 62px + env(safe-area-inset-bottom)); transform: translateX(-50%); }
  .dashboard.panel-collapsed .side-panel { display: none; }
  .side-panel { background: linear-gradient(180deg, rgba(14, 20, 34, 0.7), rgba(8, 11, 19, 0.6)); }
}
@media (max-width: 960px) { .panel-open { left: auto; right: 12px; transform: none; bottom: calc(var(--pad) + 60px + env(safe-area-inset-bottom)); } }
/* ===== UI v21: topbar mobile rapi, tidak saling menabrak ===== */
.match-info { flex: 1 1 auto; min-width: 0; }
.match-info h2 { overflow: hidden; text-overflow: ellipsis; }
.brand-mark, .top-actions { flex: 0 0 auto; }
@media (max-width: 960px) {
  .topbar { gap: 6px; }
  .quality-toggle { padding: 6px 8px; font-size: 10px; }
}
@media (max-width: 560px) {
  .brand-mark span { display: none; }
  .theme-toggle span { display: none; }
  .theme-toggle { padding: 6px 8px; }
  .match-info h2 { font-size: 10.5px; letter-spacing: 0.2px; }
  .match-info h2 em { margin: 0 2px; }
}
@media (max-width: 380px) {
  .quality-toggle { display: none; }
}

/* ===== UI v22: grading sinematik (kurangi kesan kartun) ===== */
/* grading dipindah ke shader (script.js) */
@media (hover: hover) and (pointer: fine) {
  .vignette::after {
    content: ''; position: absolute; inset: 0; opacity: 0.05; pointer-events: none;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  }
}
/* ===== Cinematic Batman ===== */
.hud-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.cine-btn { border-color: var(--amber); color: var(--amber); }
.cine-btn:hover { border-color: var(--amber); background: rgba(255, 200, 87, 0.12); color: var(--amber); }
.dashboard { transition: opacity 0.5s ease; }
body.cine-on .dashboard, body.cine-on .tooltip { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity 0.5s ease, visibility 0s 0.5s; }
.cine-ui { position: fixed; inset: 0; z-index: 40; pointer-events: none; }
.cine-bar { position: absolute; left: 0; right: 0; height: 11vh; min-height: 44px; background: #000; transition: transform 0.8s var(--ease); display: flex; align-items: center; }
.cine-bar.top { top: 0; transform: translateY(-101%); justify-content: flex-end; padding: env(safe-area-inset-top) 16px 0; }
.cine-bar.bottom { bottom: 0; transform: translateY(101%); justify-content: center; padding-bottom: env(safe-area-inset-bottom); }
body.cine-on .cine-bar { transform: none; }
.cine-stop { pointer-events: none; background: transparent; color: var(--text); border: 1px solid var(--line-strong); border-radius: 999px; padding: 6px 14px; font: 600 11.5px var(--sans); cursor: pointer; }
body.cine-on .cine-stop { pointer-events: auto; }
.cine-stop:hover { border-color: var(--amber); color: var(--amber); }
.cine-cap { margin: 0; font: 600 clamp(13px, 2.2vw, 18px) var(--display); letter-spacing: 0.04em; color: #eef1f8; opacity: 0; }
.cine-cap.show { animation: cineCap 0.9s var(--ease) both; }
@keyframes cineCap { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (max-width: 960px) {
  .hud-actions .chip-btn { padding: 6px 10px; font-size: 11px; }
  .stage-hud .crumbs { max-width: calc(100% - 210px); }
}
/* ===== Mode UI ringan otomatis (aktif hanya jika FPS tetap rendah di resolusi minimum) ===== */
body.lite-ui .glass { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: var(--surface-solid) !important; }
body.lite-ui .side-panel, body.lite-ui .topbar { background: var(--surface-solid) !important; }
