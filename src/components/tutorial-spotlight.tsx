"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { GuideStep } from "@/lib/combat-guide";

type Box = { x: number; y: number; width: number; height: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, Math.max(min, max)));

/** SVG cut-outs actually reveal the relevant controls. The scrim never catches
 * clicks: guidance is optional, and real target/command controls stay usable.
 * All geometry is in the scaled game's local coordinates, not browser pixels. */
export function TutorialSpotlight({ root, step, onHide, onAcknowledge }: { root: RefObject<HTMLElement | null>; step: GuideStep; onHide: () => void; onAcknowledge: () => void }) {
  const maskId = `field-mask-${useId().replace(/:/g, "")}`;
  const textId = `field-note-${useId().replace(/:/g, "")}`;
  const card = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<{ width: number; height: number; holes: Box[]; left: number; top: number } | null>(null);
  const selectors = step.selectors.join(",");
  useLayoutEffect(() => {
    const host = root.current;
    if (!host) return;
    let frame = 0;
    const measure = () => {
      const bounds = host.getBoundingClientRect(), width = host.clientWidth, height = host.clientHeight;
      if (!bounds.width || !bounds.height || !width || !height) return;
      const scaleX = bounds.width / width, scaleY = bounds.height / height;
      const holes: Box[] = [];
      const targetTops: number[] = [];
      host.querySelectorAll<HTMLElement>(selectors).forEach(el => {
        let rect: { left: number; top: number; width: number; height: number } = el.getBoundingClientRect();
        if (el.matches(".enemy-unit")) {
          targetTops.push((rect.top - bounds.top) / scaleY - 6);
          // Enemy buttons include tall empty letterboxes and overflowing vitals.
          // Focus the visible model + its label, not a bright rectangle of floor.
          const art = el.querySelector(".sprite-art"), footing = el.querySelector<HTMLElement>(".sprite-footing");
          const label = el.querySelector(".combat-unit-label")?.getBoundingClientRect();
          if (art && footing && footing.offsetHeight) {
            const media = art.getBoundingClientRect(), scale = media.height / footing.offsetHeight;
            const centerY = parseFloat(footing.style.getPropertyValue("--body-center-y"));
            const feet = parseFloat(footing.style.getPropertyValue("--feet-offset")) || 0;
            if (Number.isFinite(centerY)) {
              const bottom = media.bottom - feet * scale;
              const top = Math.min(media.top + centerY * scale - (bottom - media.top - centerY * scale), label?.top ?? bottom);
              const left = Math.min(media.left, label?.left ?? media.left);
              const right = Math.max(media.right, label?.right ?? media.right);
              rect = { left, top, width: right - left, height: Math.max(bottom, label?.bottom ?? bottom) - top };
            }
          }
        }
        if (!rect.width || !rect.height || getComputedStyle(el).visibility === "hidden") return;
        const x = clamp((rect.left - bounds.left) / scaleX - 6, 2, width - 2);
        const y = clamp((rect.top - bounds.top) / scaleY - 6, 2, height - 2);
        holes.push({ x, y, width: Math.max(0, Math.min(rect.width / scaleX + 12, width - x - 2)), height: Math.max(0, Math.min(rect.height / scaleY + 12, height - y - 2)) });
      });
      const cardWidth = Math.min(350, width - 24);
      const cardHeight = Math.min(card.current?.offsetHeight || 175, height - 24);
      const minX = holes.length ? Math.min(...holes.map(b => b.x)) : width / 2, maxX = holes.length ? Math.max(...holes.map(b => b.x + b.width)) : width / 2;
      const minY = holes.length ? Math.min(...holes.map(b => b.y), ...targetTops) : height;
      const maxY = holes.length ? Math.max(...holes.map(b => b.y + b.height)) : height;
      let left = clamp((minX + maxX - cardWidth) / 2, 12, width - cardWidth - 12);
      let top = minY - cardHeight - 14;
      if (top < 12) {
        if (maxY + cardHeight + 14 <= height - 12) top = maxY + 14;
        else if (maxX + cardWidth + 14 <= width - 12) { left = maxX + 14; top = (minY + maxY - cardHeight) / 2; }
        else if (minX - cardWidth - 14 >= 12) { left = minX - cardWidth - 14; top = (minY + maxY - cardHeight) / 2; }
        else top = 12;
      }
      const next = { width, height, holes: holes.map(box => Object.fromEntries(Object.entries(box).map(([k,v]) => [k, Math.round(v)])) as Box), left: Math.round(left), top: Math.round(clamp(top, 12, height - cardHeight - 12)) };
      setLayout(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(host);
    if (card.current) observer.observe(card.current);
    host.querySelectorAll(selectors).forEach(el => observer.observe(el));
    const mutations = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element && record.target.closest(".tutorial-spotlight")))) schedule();
    });
    mutations.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); mutations.disconnect(); window.removeEventListener("resize", schedule); window.removeEventListener("scroll", schedule, true); };
  }, [root, selectors, step.id]);

  useEffect(() => {
    const elements = root.current?.querySelectorAll(selectors);
    const previous = new Map<Element, string | null>();
    elements?.forEach(el => { previous.set(el, el.getAttribute("aria-describedby")); el.setAttribute("aria-describedby", `${el.getAttribute("aria-describedby") ?? ""} ${textId}`.trim()); });
    return () => previous.forEach((value, el) => { if (value === null) el.removeAttribute("aria-describedby"); else el.setAttribute("aria-describedby", value); });
  }, [root, selectors, textId]);

  return <div className="tutorial-spotlight" data-guide-step={step.id}>
    {layout && <svg className="tutorial-scrim" width="100%" height="100%" viewBox={`0 0 ${layout.width} ${layout.height}`} preserveAspectRatio="none" aria-hidden="true">
      <defs><mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={layout.width} height={layout.height}><rect width="100%" height="100%" fill="white"/>{layout.holes.map((box, i) => <rect key={i} {...box} rx="8" fill="black"/>)}</mask></defs>
      <rect width="100%" height="100%" fill="#030b18" fillOpacity=".76" mask={`url(#${maskId})`}/>
      {layout.holes.map((box, i) => <rect className="tutorial-focus-outline" data-focus-hole key={i} {...box} rx="8" fill="none"/>) }
    </svg>}
    <aside ref={card} className="tutorial-field-note" aria-label="Ninette’s field guidance" aria-live="polite" style={{ width: layout ? Math.min(350, layout.width - 24) : undefined, left: layout?.left ?? 12, top: layout?.top ?? 12, visibility: layout ? "visible" : "hidden" }}>
      <small>NINETTE <span>·</span> COUNCIL COMMS</small>
      <strong>{step.title}</strong><p id={textId}>{step.text}</p>
      <nav>{step.acknowledge && <button onClick={onAcknowledge}>I’ve got it</button>}<button onClick={onHide}>Hide guidance</button></nav>
    </aside>
  </div>;
}
