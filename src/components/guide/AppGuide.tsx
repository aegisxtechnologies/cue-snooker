'use client';

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { GuideStep } from '@/core/web-guide';

interface Box { top: number; left: number; width: number; height: number }
const PAD = 6;
// The ring is drawn 2px outside the box; the box is kept this far inside the screen edge or the ring gets cut off.
const RING = 2;
const sameBox = (a: Box | null, b: Box | null) => a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

/** Where the highlighted thing is on screen right now. Null when it is missing or off screen, so the card just sits in the middle. */
function boxOf(selector?: string): Box | null {
  if (!selector) return null;
  let rect: DOMRect | undefined;
  try {
    // The sidebar and the bottom bar both link to every page, and only one of them is on screen: take the one that is.
    for (const element of Array.from(document.querySelectorAll(selector))) {
      const candidate = element.getBoundingClientRect();
      if (candidate.width && candidate.height) { rect = candidate; break; }
    }
  } catch { return null; }
  if (!rect || rect.bottom <= 0 || rect.top >= window.innerHeight) return null;
  const top = Math.max(Math.round(rect.top - PAD), RING), left = Math.max(Math.round(rect.left - PAD), RING);
  const bottom = Math.min(Math.round(rect.bottom + PAD), window.innerHeight - RING), right = Math.min(Math.round(rect.right + PAD), window.innerWidth - RING);
  return { top, left, width: right - left, height: bottom - top };
}

/**
 * The first-time tour: one highlighted thing and one short card at a time.
 * It only points and explains, so nobody has to start a game to get through it.
 * Every way out calls onClose, and the caller records that it was closed for good.
 */
export default function AppGuide({ steps, onClose }: { steps: readonly GuideStep[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const step = steps[index];
  const target = step?.target;

  // Follow the highlighted thing while the page settles, scrolls or resizes (the board can still be drawing when the tour opens).
  useEffect(() => {
    let live = true;
    const measure = () => { const found = boxOf(target); if (live) setBox(before => sameBox(before, found) ? before : found); };
    measure();
    const timer = window.setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener('resize', measure); };
  }, [target]);

  useEffect(() => { nextButton.current?.focus({ preventScroll: true }); }, [index]);

  if (!step) return null;
  const last = index === steps.length - 1;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const buttons = Array.from(card.current?.querySelectorAll('button') ?? []);
    const first = buttons[0], final = buttons[buttons.length - 1];
    if (!first || !final) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); final.focus(); }
    else if (!event.shiftKey && document.activeElement === final) { event.preventDefault(); first.focus(); }
  };

  // Card goes below a highlight in the top half of the screen and above one in the bottom half.
  const height = window.innerHeight;
  const place: CSSProperties | undefined = !box ? undefined
    : box.top + box.height / 2 < height / 2 ? { top: Math.min(box.top + box.height + 14, height - 220) } : { bottom: height - box.top + 14 };

  return (
    <div className="ag-root" role="presentation" onClick={onClose} onKeyDown={onKeyDown}>
      {box ? <div className="ag-hole" aria-hidden style={{ top: box.top, left: box.left, width: box.width, height: box.height }} /> : <div className="ag-dim" aria-hidden />}
      <div ref={card} className={'ag-card' + (box ? '' : ' mid')} style={place} role="dialog" aria-modal="true" aria-labelledby="ag-title" onClick={event => event.stopPropagation()}>
        <button className="ag-x" aria-label="Close the guide" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <div className="ag-count">Step {index + 1} of {steps.length}</div>
        <h2 id="ag-title" className="ag-title">{step.title}</h2>
        <p className="ag-body">{step.body}</p>
        <div className="ag-foot">
          <div className="ag-dots" aria-hidden>{steps.map((item, at) => <i key={item.id} className={at === index ? 'on' : undefined} />)}</div>
          <div className="ag-actions">
            {!last && <button className="ag-skip" onClick={onClose}>Skip</button>}
            <button ref={nextButton} className="ag-next" onClick={() => last ? onClose() : setIndex(index + 1)}>{last ? 'Done' : 'Next'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
