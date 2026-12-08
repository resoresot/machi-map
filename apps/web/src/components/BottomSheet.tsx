import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IClose } from './icons';

export type SheetState = 'peek' | 'half' | 'full';
const RATIO: Record<SheetState, number> = { peek: 0.34, half: 0.62, full: 0.92 };
const SHEET_STATES = ['peek', 'half', 'full'] as const;
type Gesture = {
  pointerId: number;
  y: number;
  h: number;
  lastY: number;
  fromHandle: boolean;
  mode: 'pending' | 'sheet' | 'scroll';
};

/** Bottom sheet on phones (peek/half/full), side panel on wide screens. */
export function BottomSheet({ open, wide, onClose, onHeight, children, label, resetKey, style, state: controlledState, onStateChange }: {
  open: boolean; wide: boolean; onClose: () => void; onHeight: (px: number) => void;
  children: ReactNode; label: string; resetKey: string; style?: React.CSSProperties; minPeekHeight?: number;
  state?: SheetState; onStateChange?: (s: SheetState) => void;
}) {
  const [innerState, setInnerState] = useState<SheetState>('peek');
  const state = controlledState ?? innerState;
  const setState = (next: SheetState | ((prev: SheetState) => SheetState)) => {
    const val = typeof next === 'function' ? next(state) : next;
    setInnerState(val);
    onStateChange?.(val);
  };
  const [drag, setDrag] = useState<number | null>(null);
  const [measuredPeek, setMeasuredPeek] = useState(0);
  const start = useRef<Gesture | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => { const f = () => setVh(window.innerHeight); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useEffect(() => { setState('peek'); bodyRef.current?.scrollTo({ top: 0 }); }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { start.current = null; setDrag(null); }, [open, wide, resetKey]);
  const avail = vh - 64; // above bottom nav
  const maxPeek = Math.round(avail * 0.46);
  const isAutoPeek = !wide && state === 'peek' && drag == null;
  const fixedH = drag ?? Math.round(avail * RATIO[state]);
  useLayoutEffect(() => {
    if (!open || wide) { onHeight(0); return; }
    if (!isAutoPeek) { onHeight(Math.min(fixedH, Math.round(avail * RATIO.half))); return; }
    const el = ref.current;
    if (!el) return;
    const report = () => {
      const mh = Math.min(Math.round(el.getBoundingClientRect().height), maxPeek);
      if (mh > 0) { setMeasuredPeek(mh); onHeight(mh); }
    };
    report();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(report) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [open, wide, isAutoPeek, fixedH, avail, maxPeek, onHeight, resetKey]);
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [open, onClose]);
  useEffect(() => { if (open) ref.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }); }, [open, resetKey]);

  if (!open) return null;
  const currentH = isAutoPeek ? (measuredPeek || Math.round(ref.current?.getBoundingClientRect().height ?? 210)) : fixedH;
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wide || start.current || !e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) return;
    if (e.target.closest('a, input, textarea, select, .sheet-close, .fav-btn, button:not(.sheet-handle)')) return;
    start.current = {
      pointerId: e.pointerId, y: e.clientY, h: currentH, lastY: e.clientY,
      fromHandle: !!e.target.closest('.sheet-handle'), mode: 'pending',
    };
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const gesture = start.current;
    const body = bodyRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId || !body) return;
    const dy = e.clientY - gesture.y;
    if (gesture.mode === 'pending') {
      if (Math.abs(dy) < 8) return;
      const scroll = state !== 'peek' && (body.scrollTop > 0 || (dy < 0 && body.scrollHeight > body.clientHeight));
      gesture.mode = scroll ? 'scroll' : 'sheet';
      if (!scroll) e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (gesture.mode === 'scroll') {
      body.scrollTop += gesture.lastY - e.clientY;
      gesture.lastY = e.clientY;
    } else {
      setDrag(Math.max(80, Math.min(avail * 0.96, gesture.h - dy)));
    }
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const gesture = start.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    start.current = null;
    setDrag(null);
    if (gesture.mode === 'scroll') return;
    const dy = e.clientY - gesture.y;
    const moved = Math.abs(dy);
    if (moved < 10) {
      if (gesture.fromHandle) setState((s) => s === 'half' ? 'full' : 'half');
      return;
    }
    if (gesture.mode !== 'sheet') return;
    if (state === 'peek' && dy > 70) { onClose(); return; }
    if (moved < 28) return;
    const steps = moved >= 120 ? 2 : 1;
    const next = SHEET_STATES.indexOf(state) + (dy < 0 ? steps : -steps);
    setState(SHEET_STATES[Math.max(0, Math.min(SHEET_STATES.length - 1, next))]);
  };
  const onCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (start.current?.pointerId !== e.pointerId) return;
    start.current = null;
    setDrag(null);
  };
  const sheetStyle: React.CSSProperties | undefined = wide
    ? style
    : isAutoPeek
      ? { ...style, height: 'auto', maxHeight: maxPeek }
      : { ...style, height: fixedH };
  return (
    <div ref={ref} className={`sheet${wide ? ' is-wide' : ''}${drag != null ? ' is-dragging' : ''} st-${state}`} style={sheetStyle} role="dialog" aria-modal="false" aria-label={label}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse' && start.current?.mode !== 'sheet') onCancel(e); }}>
      <div className="sheet-awning" aria-hidden="true" />
      {!wide && (
        <button type="button" className="sheet-handle"
          aria-label={state === 'full' ? 'パネルを半分に戻す' : 'パネルを広げる'} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setState((s) => (s === 'full' ? 'half' : 'full')); } }}>
          <span />
        </button>
      )}
      <button type="button" className="sheet-close" onClick={onClose} aria-label="閉じる"><IClose size={20} /></button>
      <div className="sheet-body" ref={bodyRef}>{children}</div>
    </div>
  );
}
