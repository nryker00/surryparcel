import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Loader2, Maximize2, Mic, MicOff, Minimize2, PenTool, Plus, SlidersHorizontal, Trash2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { activeSketchEnd } from "@/lib/sketch-start";
import { fieldHaptic } from "@/lib/haptics";
import { snapPenOffset } from "@/lib/sketch-snap";
import { parseVoiceCommand } from "@/lib/voice-sketch";

/** Surry County CAMA subarea codes — these 34 are the only allowed values. */
export const SUBAREA_CODES: { code: string; label: string; living: boolean }[] = [
  { code: "APT", label: "Apartment", living: false },
  { code: "FAT", label: "Finished attic", living: false },
  { code: "UAT", label: "Unfinished attic", living: false },
  { code: "BAS", label: "Base area (1st floor)", living: true },
  { code: "SFB", label: "Semi-finished basement", living: false },
  { code: "FBM", label: "Finished basement", living: true },
  { code: "SBM", label: "Story basement", living: true },
  { code: "UBM", label: "Unfinished basement", living: false },
  { code: "CAN", label: "Canopy", living: false },
  { code: "FCP", label: "Finished carport", living: false },
  { code: "UCP", label: "Unfinished carport", living: false },
  { code: "FGR", label: "Finished garage", living: false },
  { code: "UGR", label: "Unfinished garage", living: false },
  { code: "LFT", label: "Loft", living: false },
  { code: "LLF", label: "Lower level finished", living: true },
  { code: "LLU", label: "Lower level unfinished", living: false },
  { code: "NEG", label: "Negative area", living: false },
  { code: "AOF", label: "Area over garage", living: true },
  { code: "GOF", label: "Garage overhead", living: true },
  { code: "FOF", label: "Finished over garage", living: true },
  { code: "PTO", label: "Patio", living: false },
  { code: "FEP", label: "Finished enclosed porch", living: true },
  { code: "UEP", label: "Unfinished enclosed porch", living: false },
  { code: "FOP", label: "Finished open porch", living: false },
  { code: "UOP", label: "Unfinished open porch", living: false },
  { code: "FSP", label: "Finished screened porch", living: false },
  { code: "STP", label: "Stoop", living: false },
  { code: "FST", label: "Finished storage", living: false },
  { code: "UST", label: "Unfinished storage", living: false },
  { code: "SRH", label: "Sun room (heated)", living: true },
  { code: "SRU", label: "Sun room (unheated)", living: false },
  { code: "FUS", label: "Finished upper story", living: true },
  { code: "UUS", label: "Unfinished upper story", living: false },
  { code: "WDD", label: "Wood deck", living: false },
];

type Pt = { x: number; y: number; c?: boolean }; // c = intermediate point on a curve
type Section = { code: string; start: Pt; pts: Pt[]; label?: { dx: number; dy: number } | undefined; manual?: number }; // manual = unsketched sq ft // pts includes start as first point

const area = (pts: Pt[]) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
};
const perim = (pts: Pt[], closed: boolean) => {
  let s = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    s += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return s;
};
const isClosed = (s: Section) => {
  if (s.pts.length < 4) return false;
  const a = s.pts[0]!, b = s.pts[s.pts.length - 1]!;
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
};
const isManual = (s: Section) => s.manual !== undefined;
const centroid = (s: Section) => { const r = ring(s); return { x: r.reduce((t, p) => t + p.x, 0) / r.length + (s.label?.dx ?? 0), y: r.reduce((t, p) => t + p.y, 0) / r.length + (s.label?.dy ?? 0) }; };
const ring = (s: Section) => (isClosed(s) ? s.pts.slice(0, -1) : s.pts);
const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString();
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Points along a circular arc from a to b bulging `sag` ft to the left (negative = right).
 *  Returns intermediate points (flagged c) plus the end point. */
const arcPts = (a: Pt, b: Pt, sag: number): Pt[] => {
  const end = { x: b.x, y: b.y };
  const cx = b.x - a.x, cy = b.y - a.y, c = Math.hypot(cx, cy);
  if (Math.abs(sag) < 0.01 || c < 0.01) return [end];
  const nx = cy / c, ny = -cx / c; // left of travel on screen (y down)
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const r = (c * c / 4 + sag * sag) / (2 * Math.abs(sag));
  const k = sag - Math.sign(sag) * r;
  const ox = mx + nx * k, oy = my + ny * k;
  const px = mx + nx * sag, py = my + ny * sag;
  const ang = (x: number, y: number) => Math.atan2(y - oy, x - ox);
  const a0 = ang(a.x, a.y), TAU = Math.PI * 2;
  const mod = (v: number) => ((v % TAU) + TAU) % TAU;
  const t1 = mod(ang(px, py) - a0), t2 = mod(ang(b.x, b.y) - a0);
  const sweep = t1 < t2 ? t2 : t2 - TAU;
  const N = 16, out: Pt[] = [];
  for (let i = 1; i < N; i++) {
    const t = a0 + (sweep * i) / N;
    out.push({ x: ox + r * Math.cos(t), y: oy + r * Math.sin(t), c: true });
  }
  out.push(end);
  return out;
};

/** Bulge in feet for a chord and a curve angle in degrees (positive = left). */
const sagFt = (chord: number, deg: number) => {
  const a = Math.abs(deg);
  if (a < 0.01 || chord < 0.01 || a >= 180) return 0;
  const r = chord / (2 * Math.sin((a * Math.PI) / 360));
  return Math.sign(deg) * r * (1 - Math.cos((a * Math.PI) / 360));
};

const isLiving = (code: string) => SUBAREA_CODES.find((c) => c.code === code)?.living ?? false;

/** Merge consecutive collinear segments into one run — a straight wall drawn in
 *  several taps (e.g. 1-ft steps) shows a single summed length label. */
const mergedSegs = (pts: Pt[], closed: boolean): { a: Pt; b: Pt; len: number }[] => {
  const n = pts.length;
  if (n < 2) return [];
  const dir = (i: number) => {
    const a = pts[i]!, b = pts[(i + 1) % n]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    return L < 0.001 ? null : { ux: (b.x - a.x) / L, uy: (b.y - a.y) / L };
  };
  // For closed rings, start at a corner so a merged run can't straddle the seam.
  let start = 0;
  if (closed) {
    const d0 = dir(0)!;
    for (let i = 1; i < n; i++) {
      const d = dir(i);
      if (d && d0 && !pts[i]!.c && (Math.abs(d.ux - d0.ux) > 1e-4 || Math.abs(d.uy - d0.uy) > 1e-4)) { start = i; break; }
    }
  }
  const ordered = [...pts.slice(start), ...pts.slice(0, start)];
  const segs: { a: Pt; b: Pt; len: number; ux: number; uy: number; arc?: boolean }[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i]!;
    const b = closed ? ordered[(i + 1) % ordered.length]! : ordered[i + 1];
    if (!b) break;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.001) continue;
    const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    const prev = segs[segs.length - 1]!;
    if (prev && (prev.b.c || a.c)) {
      prev.b = b; prev.len += L; prev.arc = true; prev.ux = ux; prev.uy = uy;
    } else if (prev && !prev.arc && Math.abs(prev.ux - ux) < 1e-4 && Math.abs(prev.uy - uy) < 1e-4) {
      prev.b = b; prev.len += L;
    } else segs.push({ a, b, len: L, ux, uy });
  }
  return segs;
};

async function safeExitFullscreen(el: Element | null) {
  try {
    if (el && document.fullscreenElement === el && typeof document.exitFullscreen === "function") await document.exitFullscreen();
  } catch { /* iOS Safari lacks element fullscreen */ }
}

export function SketchDialog({
  open, onOpenChange, parcelId, onSave,
}: { open: boolean; onOpenChange: (o: boolean) => void; parcelId: string; onSave: (file: File) => Promise<void> }) {
  const [sections, setSections] = useState<Section[]>([{ code: "BAS", start: { x: 0, y: 0 }, pts: [{ x: 0, y: 0 }] }]);
  const [active, setActive] = useState(0);
  const [len, setLen] = useState("");
  const [moveMode, setMoveMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [penMode, setPenMode] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const penDownRef = useRef(false);
  const pointerRef = useRef<number | null>(null);
  const [pend, setPend] = useState<Pt>({ x: 0, y: 0 }); // offset of the line being placed
  const [sagDeg, setSagDeg] = useState(0); // curve angle in degrees
  const [view, setView] = useState<{ zoom: number; x: number; y: number } | null>(null); // preview zoom/pan
  const svgRef = useRef<SVGSVGElement | null>(null);
  const boxRef = useRef({ x: 0, y: 0, w: 1, h: 1 });
  const dragRef = useRef<{ sx: number; sy: number; x: number; y: number; scale: number } | null>(null);
  const panMovedRef = useRef(false);
  const labelDragRef = useRef<{ i: number; sx: number; sy: number; dx: number; dy: number; scale: number } | null>(null);
  const cur = sections[active]!;
  const hasPend = Math.hypot(pend.x, pend.y) > 0.001;
  const lastPt = cur.pts[cur.pts.length - 1]!;
  const pendEnd = { x: lastPt.x + pend.x, y: lastPt.y + pend.y };
  const clearPend = () => { setPend({ x: 0, y: 0 }); setSagDeg(0); };

  const update = (fn: (s: Section) => Section) =>
    setSections((all) => all.map((s, i) => (i === active ? fn(s) : s)));

  const step = (dx: number, dy: number) => {
    const d = parseFloat(len);
    const dist = d && d > 0 ? d : 1;
    update((s) => {
      if (moveMode) {
        if (s.pts.length > 1) return s;
        const p = { x: s.start.x + dx * dist, y: s.start.y + dy * dist };
        return { ...s, start: p, pts: [p] };
      }
      return s;
    });
    if (!moveMode && !isClosed(cur)) setPend((p) => ({ x: p.x + dx * dist, y: p.y + dy * dist }));
    setLen("");
  };
  const bend = (dir: number) => {
    setSagDeg((v) => Math.max(-175, Math.min(175, v + dir * 5)));
  };
  const ok = (offset?: Pt) => {
    const o = offset ?? pend;
    if (Math.hypot(o.x, o.y) <= 0.001 || isClosed(cur)) return;
    const end = { x: lastPt.x + o.x, y: lastPt.y + o.y };
    const hitsCorner = sections.some((s) => !isManual(s) && s.pts.some((p) => Math.hypot(p.x - end.x, p.y - end.y) < 0.01));
    if (hitsCorner) fieldHaptic("snap");
    update((s) => {
      if (isClosed(s)) return s;
      const last = s.pts[s.pts.length - 1]!;
      return { ...s, pts: [...s.pts, ...arcPts(last, { x: last.x + o.x, y: last.y + o.y }, sagFt(Math.hypot(o.x, o.y), sagDeg))] };
    });
    clearPend();
  };
  const close = () => {
    if (cur.pts.length < 3 || isClosed(cur)) return;
    fieldHaptic("snap");
    update((s) => ({ ...s, pts: [...s.pts, s.start] }));
  };
  const undo = () => {
    if (hasPend || sagDeg) return clearPend();
    update((s) => {
      if (s.pts.length <= 1) return s;
      let n = s.pts.length - 1;
      while (n > 1 && s.pts[n - 1]!.c) n--; // drop a whole curve at once
      return { ...s, pts: s.pts.slice(0, n) };
    });
  };
  // Voice sketching: "up 7", "left 25", "undo", "close", "code FOP"
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const voiceRef = useRef<(t: string) => void>(() => {});
  voiceRef.current = (t: string) => {
    const cmd = parseVoiceCommand(t, SUBAREA_CODES.map((c) => c.code));
    setHeard(cmd ? t : `Didn't catch: "${t}"`);
    if (!cmd) return;
    if (cmd.kind === "undo") undo();
    else if (cmd.kind === "close") close();
    else if (cmd.kind === "newArea") addSection();
    else if (cmd.kind === "switchEnd") { if (!isClosed(cur)) flipEnd(); }
    else if (cmd.kind === "save") { stopVoice(); void save(); }
    else if (cmd.kind === "code") update((s) => ({ ...s, code: cmd.code }));
    else if (!moveMode && !isClosed(cur)) { ok({ x: cmd.dx * cmd.feet, y: cmd.dy * cmd.feet }); fieldHaptic("save"); }
  };
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    setVoiceSupported(!!(w["SpeechRecognition"] || w["webkitSpeechRecognition"]));
  }, []);
  const stopVoice = () => { recRef.current?.stop(); recRef.current = null; setListening(false); };
  const toggleVoice = () => {
    if (listening) return stopVoice();
    const w = window as unknown as Record<string, new () => any>;
    const SR = w["SpeechRecognition"] || w["webkitSpeechRecognition"];
    if (!SR) return;
    const rec = new SR();
    rec.lang = "en-US"; rec.continuous = true; rec.interimResults = false;
    rec.onresult = (e: any) => {
      const r = e.results[e.results.length - 1];
      if (r?.isFinal) voiceRef.current(String(r[0].transcript).trim());
    };
    rec.onend = () => { if (recRef.current === rec) { try { rec.start(); } catch { stopVoice(); } } };
    rec.onerror = (e: any) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") stopVoice(); };
    recRef.current = rec; rec.start(); setListening(true); setHeard("");
  };
  useEffect(() => { if (!open) stopVoice(); }, [open]);
  useEffect(() => () => recRef.current?.stop(), []);
  const addSection = () => {
    const anchor = activeSketchEnd(cur.pts, cur.start);
    setSections((all) => [...all, { code: "FOP", start: anchor, pts: [anchor] }]);
    setActive(sections.length);
    setMoveMode(false); clearPend();
  };
  const removeSection = (i: number) => {
    if (sections.length === 1) return;
    setSections((all) => all.filter((_, j) => j !== i));
    setActive(0); clearPend();
  };
  const addUnsketched = () => {
    const anchor = sections[0]!.pts[0]!;
    setSections((all) => [...all, { code: "FAT", start: anchor, pts: [anchor], manual: 0 }]);
    setActive(sections.length);
    setMoveMode(false); clearPend();
  };
  const flipEnd = () => { update((s) => ({ ...s, pts: [...s.pts].reverse().map((p) => ({ ...p })), start: s.pts[s.pts.length - 1]! })); clearPend(); };
  const reset = () => {
    setSections([{ code: "BAS", start: { x: 0, y: 0 }, pts: [{ x: 0, y: 0 }] }]);
    setActive(0); setLen(""); setMoveMode(false); setView(null); clearPend();
  };

  const totals = useMemo(() => {
    const by = new Map<string, number>();
    let gla = 0;
    for (const s of sections) if (isClosed(s) || (isManual(s) && s.manual! > 0)) {
      const a = isManual(s) ? s.manual! : area(ring(s));
      by.set(s.code, (by.get(s.code) ?? 0) + a);
      if (isLiving(s.code)) gla += a;
    }
    return { by, gla };
  }, [sections]);

  // Bounds for drawing
  const all = [...sections.flatMap((s) => s.pts), ...(hasPend ? [pendEnd] : [])];
  const minX = Math.min(...all.map((p) => p.x), 0), maxX = Math.max(...all.map((p) => p.x), 10);
  const minY = Math.min(...all.map((p) => p.y), 0), maxY = Math.max(...all.map((p) => p.y), 10);

  const save = async () => {
    const W = 1200, H = 1000, pad = 90, header = 110, footer = 40 + totals.by.size * 28 + 40;
    const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
    const scale = Math.min((W - pad * 2) / spanX, (H - header - footer - pad) / spanY);
    const ox = (W - spanX * scale) / 2 - minX * scale;
    const oy = header + pad / 2 - minY * scale;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
    // grid
    g.strokeStyle = "#eef0ec"; g.lineWidth = 1;
    const gridFt = scale > 12 ? 5 : 10;
    for (let x = Math.floor(minX / gridFt) * gridFt; x <= maxX; x += gridFt) { g.beginPath(); g.moveTo(ox + x * scale, oy + minY * scale); g.lineTo(ox + x * scale, oy + maxY * scale); g.stroke(); }
    for (let y = Math.floor(minY / gridFt) * gridFt; y <= maxY; y += gridFt) { g.beginPath(); g.moveTo(ox + minX * scale, oy + y * scale); g.lineTo(ox + maxX * scale, oy + y * scale); g.stroke(); }
    g.fillStyle = "#1f2a1f"; g.font = "bold 30px Arial"; g.fillText(`Area sketch — Parcel ${parcelId}`, 40, 50);
    g.font = "18px Arial"; g.fillStyle = "#555"; g.fillText(new Date().toLocaleString(), 40, 80);
    for (const s of sections) {
      const r = ring(s); if (r.length < 2 || isManual(s)) continue;
      g.beginPath();
      r.forEach((p, i) => (i ? g.lineTo(ox + p.x * scale, oy + p.y * scale) : g.moveTo(ox + p.x * scale, oy + p.y * scale)));
      if (isClosed(s)) { g.closePath(); g.fillStyle = isLiving(s.code) ? "rgba(46,94,62,0.12)" : "rgba(196,140,40,0.12)"; g.fill(); }
      g.strokeStyle = "#1f2a1f"; g.lineWidth = 3; g.stroke();
      // wall dims — collinear segments merged into one summed length
      g.font = "16px Arial"; g.fillStyle = "#1f2a1f"; g.textAlign = "center";
      for (const m of mergedSegs(r, isClosed(s))) {
        const { a, b, len: L } = m;
        const mx = ox + ((a.x + b.x) / 2) * scale, my = oy + ((a.y + b.y) / 2) * scale;
        const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
        g.fillText(`${fmt(L)}'`, mx + nx * 14, my + ny * 14 + 5);
      }
      if (isClosed(s)) {
        const { x: cx, y: cy } = centroid(s);
        g.font = "bold 20px Arial"; g.fillText(s.code, ox + cx * scale, oy + cy * scale - 4);
        g.font = "16px Arial"; g.fillText(`${fmt(area(r))} sf`, ox + cx * scale, oy + cy * scale + 18);
      }
      g.textAlign = "left";
    }
    let y = H - footer + 30;
    g.font = "bold 20px Arial"; g.fillStyle = "#1f2a1f"; g.fillText("Subarea totals", 40, y);
    g.font = "18px Arial";
    for (const [code, a] of totals.by) { y += 28; const un = sections.some((s) => s.code === code && isManual(s)) ? " (incl. unsketched)" : ""; g.fillText(`${code}  ${SUBAREA_CODES.find((x) => x.code === code)?.label ?? ""}${un}: ${fmt(a)} sf`, 40, y); }
    g.font = "bold 20px Arial"; g.fillText(`Heated living area: ${fmt(totals.gla)} sf`, W - 420, H - footer + 30);
    const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), "image/png"));
    setSaving(true);
    try {
      await onSave(new File([blob], `sketch-${Date.now()}.png`, { type: "image/png" }));
      reset(); onOpenChange(false);
    } finally { setSaving(false); }
  };

  // SVG preview
  const vbPad = 6;
  const bX = minX - vbPad, bY = minY - vbPad;
  const bW = maxX - minX + vbPad * 2, bH = maxY - minY + vbPad * 2;
  boxRef.current = { x: bX, y: bY, w: bW, h: bH };
  const zoom = view?.zoom ?? 1;
  const vw = bW / zoom, vh = bH / zoom;
  const vx = view ? view.x : bX, vy = view ? view.y : bY;
  const vb = `${vx} ${vy} ${vw} ${vh}`;
  const fs = Math.max(maxX - minX, maxY - minY) / 28;
  const anyClosed = sections.some((s) => isClosed(s) || (isManual(s) && s.manual! > 0));
  // Alignment guides: corners sharing the pending end point's x (over/under) or y (left/right)
  const guides = hasPend ? sections.flatMap((s) => isManual(s) ? [] : s.pts.filter((p) => !p.c && Math.hypot(p.x - pendEnd.x, p.y - pendEnd.y) > 0.01)
    .flatMap((p) => [
      ...(Math.abs(p.x - pendEnd.x) < 0.01 ? [{ p, kind: p.y < pendEnd.y ? "under" : "over" }] : []),
      ...(Math.abs(p.y - pendEnd.y) < 0.01 ? [{ p, kind: p.x < pendEnd.x ? "right of" : "left of" }] : []),
    ])) : [];
  const onCorner = hasPend && sections.some((s) => !isManual(s) && s.pts.some((p) => Math.hypot(p.x - pendEnd.x, p.y - pendEnd.y) < 0.01));

  const zoomBy = (f: number) => setView((v0) => {
    const b = boxRef.current;
    const z = v0?.zoom ?? 1;
    const nz = clamp(z * f, 1, 12);
    if (nz === z) return v0;
    if (nz === 1) return null;
    const cx = v0 ? v0.x + b.w / z / 2 : b.x + b.w / 2;
    const cy = v0 ? v0.y + b.h / z / 2 : b.y + b.h / 2;
    const nw = b.w / nz, nh = b.h / nz;
    return { zoom: nz, x: clamp(cx - nw / 2, b.x, b.x + b.w - nw), y: clamp(cy - nh / 2, b.y, b.y + b.h - nh) };
  });

  const rawPoint = (x: number, y: number) => {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(x, y).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  };
  const sketchPoint = (x: number, y: number) => {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(x, y).matrixTransform(matrix.inverse());
    return { x: Math.round(point.x), y: Math.round(point.y) };
  };
  const endPointer = () => {
    penDownRef.current = false;
    pointerRef.current = null;
    dragRef.current = null;
    labelDragRef.current = null;
  };
  const toggleExpanded = async () => {
    if (expanded) {
      await safeExitFullscreen(workspaceRef.current);
      setExpanded(false);
      setToolsOpen(false);
      return;
    }
    setExpanded(true);
    try { await workspaceRef.current?.requestFullscreen?.(); } catch { /* Full-window layout remains available in Chrome/PWA. */ }
  };
  useEffect(() => {
    if (!open) {
      setExpanded(false); setToolsOpen(false); endPointer();
      void safeExitFullscreen(workspaceRef.current);
    }
  }, [open]);
  useEffect(() => {
    const changed = () => {
      if (!document.fullscreenElement) { setExpanded(false); setToolsOpen(false); }
    };
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);

  // Wheel zoom — native non-passive listener, anchored at the cursor
  useEffect(() => {
    setView(null);
    if (!open) return;
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const b = boxRef.current;
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      setView((v0) => {
        const z = v0?.zoom ?? 1;
        const nz = clamp(z * Math.exp(-dy * 0.0015), 1, 12);
        if (nz === z) return v0;
        if (nz === 1) return null;
        const sx = v0 ? v0.x + px * (b.w / z) : b.x + px * b.w;
        const sy = v0 ? v0.y + py * (b.h / z) : b.y + py * b.h;
        const nw = b.w / nz, nh = b.h / nz;
        return { zoom: nz, x: clamp(sx - px * nw, b.x, b.x + b.w - nw), y: clamp(sy - py * nh, b.y, b.y + b.h - nh) };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={workspaceRef} aria-describedby={undefined}
        className={cn("max-h-[95dvh] max-w-3xl overflow-y-auto", expanded && "sketch-fullscreen")}
        onEscapeKeyDown={(e) => { if (expanded) { e.preventDefault(); void toggleExpanded(); } }}
        onKeyDown={(e) => {
        const k: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
        if ((e.target as HTMLElement).closest("[role=listbox],[role=combobox]")) return;
        const direction = k[e.key];
        if (direction) { e.preventDefault(); step(...direction); }
        else if (e.key === "Enter") { e.preventDefault(); ok(); }
      }}>
        <DialogHeader className="min-w-0 pr-7 text-left">
          <DialogTitle className="text-sm">Area sketch — <span className="font-mono break-all">{parcelId}</span></DialogTitle>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant={penMode ? "default" : "outline"} aria-pressed={penMode} onClick={() => { setPenMode(!penMode); endPointer(); }}><PenTool className="h-4 w-4" /> S Pen</Button>
            <Button size="sm" variant="outline" onClick={() => void toggleExpanded()} aria-label={expanded ? "Exit full screen sketch" : "Full screen sketch"} title={expanded ? "Exit full screen" : "Full screen"}>{expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</Button>
            {expanded && <Button size="sm" variant={toolsOpen ? "secondary" : "outline"} className="md:hidden" aria-label="Sketch tools" aria-expanded={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}><SlidersHorizontal className="h-4 w-4" /></Button>}
          </div>
        </DialogHeader>
        <div className={cn("grid gap-4 md:grid-cols-[1fr_260px]", expanded && "min-h-0 flex-1 grid-cols-1 gap-2")}>
          <div className={cn("min-w-0 space-y-2", expanded && "flex min-h-0 flex-col space-y-0 gap-2")}>
          <div className={cn("relative aspect-square w-full rounded-md border bg-card", expanded && "min-h-0 flex-1 aspect-auto")}>
            <svg ref={svgRef} viewBox={vb} aria-label="Sketch drawing area" className={cn("h-full w-full select-none touch-none", penMode ? "cursor-crosshair" : zoom > 1 && "cursor-grab")}
              onClickCapture={(e) => { if (penMode && (e.nativeEvent as PointerEvent).pointerType === "touch") { e.preventDefault(); e.stopPropagation(); } }}
              onPointerDownCapture={(e) => {
                if ((penMode && e.pointerType === "touch") || (pointerRef.current !== null && pointerRef.current !== e.pointerId)) {
                  e.preventDefault(); e.stopPropagation();
                  return;
                }
                if (e.pointerType === "pen") setPenMode(true);
              }}
              onPointerDown={(e) => {
                panMovedRef.current = false;
                const svg = svgRef.current;
                if (!svg) return;
                if (e.pointerType === "pen" && !isManual(cur) && !isClosed(cur)) {
                  pointerRef.current = e.pointerId;
                  penDownRef.current = true;
                  svg.setPointerCapture(e.pointerId);
                  e.preventDefault();
                  if (moveMode && cur.pts.length === 1) {
                    const point = sketchPoint(e.clientX, e.clientY);
                    if (point) update((s) => ({ ...s, start: point, pts: [point] }));
                    return;
                  }
                  // Tap commits the hovered (angle- and foot-snapped) segment
                  const raw = rawPoint(e.clientX, e.clientY);
                  if (!raw) return;
                  const off = snapPenOffset(raw.x - lastPt.x, raw.y - lastPt.y);
                  if (Math.hypot(off.x, off.y) > 0.001) { ok(off); fieldHaptic("save"); }
                  return;
                }
                if (zoom <= 1 || !view) return;
                const matrix = svg.getScreenCTM();
                if (!matrix) return;
                dragRef.current = { sx: e.clientX, sy: e.clientY, x: view.x, y: view.y, scale: 1 / matrix.a };
                pointerRef.current = e.pointerId;
                svg.setPointerCapture(e.pointerId);
              }}
              onPointerLeave={(e) => { if (e.pointerType === "pen" && !penDownRef.current) clearPend(); }}
              onPointerMove={(e) => {
                // S Pen hover (tip above glass): preview a snapped segment from the active end
                if (e.pointerType === "pen" && e.buttons === 0 && pointerRef.current === null && !moveMode && !isManual(cur) && !isClosed(cur)) {
                  const raw = rawPoint(e.clientX, e.clientY);
                  if (raw) setPend(snapPenOffset(raw.x - lastPt.x, raw.y - lastPt.y));
                  return;
                }
                if (pointerRef.current !== e.pointerId || (penMode && e.pointerType === "touch")) return;
                if (penDownRef.current && e.pointerType === "pen") return;
                const ld = labelDragRef.current;
                if (ld) {
                  const dx = ld.dx + (e.clientX - ld.sx) * ld.scale, dy = ld.dy + (e.clientY - ld.sy) * ld.scale;
                  setSections((all) => all.map((s, j) => (j === ld.i ? { ...s, label: { dx, dy } } : s)));
                  return;
                }
                const d = dragRef.current;
                if (!d) return;
                if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5) panMovedRef.current = true;
                if (!panMovedRef.current) return;
                const b = boxRef.current, nw = b.w / zoom, nh = b.h / zoom;
                const dx = (e.clientX - d.sx) * d.scale, dy = (e.clientY - d.sy) * d.scale;
                setView((v0) => (v0 ? { ...v0, x: clamp(d.x - dx, b.x, b.x + b.w - nw), y: clamp(d.y - dy, b.y, b.y + b.h - nh) } : v0));
              }}
              onPointerUp={(e) => { if (pointerRef.current === e.pointerId) endPointer(); }}
              onPointerCancel={(e) => { if (pointerRef.current === e.pointerId) endPointer(); }}
              onLostPointerCapture={(e) => { if (pointerRef.current === e.pointerId) endPointer(); }}
            >
              <defs>
                <pattern id="grid5" width="5" height="5" patternUnits="userSpaceOnUse">
                  <path d="M5 0H0V5" fill="none" stroke="var(--border)" strokeWidth={0.15} />
                </pattern>
              </defs>
              <rect x={bX} y={bY} width={bW} height={bH} fill="url(#grid5)" />
              {sections.map((s, i) => {
                if (isManual(s)) return null;
                const r = ring(s); const closed = isClosed(s);
                const d = r.map((p, j) => `${j ? "L" : "M"}${p.x} ${p.y}`).join(" ") + (closed ? "Z" : "");
                return (
                  <g key={i} onClick={() => { if (panMovedRef.current) return; setActive(i); }} className="cursor-pointer">
                    <path d={d} fill={closed ? (isLiving(s.code) ? "var(--primary)" : "var(--accent)") : "none"} fillOpacity={0.15}
                      stroke={i === active ? "var(--primary)" : "var(--foreground)"} strokeWidth={i === active ? fs * 0.18 : fs * 0.1} />
                    {mergedSegs(r, closed).map((m, j) => {
                      const a = m.a, b = m.b;
                      return <text key={j} x={(a.x + b.x) / 2} y={(a.y + b.y) / 2} fontSize={fs * 0.8} textAnchor="middle" fill="var(--foreground)" className="font-mono">{fmt(m.len)}'</text>;
                    })}
                    {closed && (() => {
                      const { x: cx, y: cy } = centroid(s);
                      return <text x={cx} y={cy} fontSize={fs} textAnchor="middle" fontWeight="bold" fill="var(--foreground)" style={{ cursor: "move", touchAction: "none" }}
                        onPointerDown={(e) => {
                          e.stopPropagation(); setActive(i);
                          const svg = svgRef.current;
                          const matrix = svg?.getScreenCTM();
                          if (!svg || !matrix) return;
                          pointerRef.current = e.pointerId;
                          labelDragRef.current = { i, sx: e.clientX, sy: e.clientY, dx: s.label?.dx ?? 0, dy: s.label?.dy ?? 0, scale: 1 / matrix.a };
                          svg.setPointerCapture(e.pointerId);
                        }}>{s.code} {fmt(area(r))}sf</text>;
                    })()}
                    {i === active && !closed && s.pts.length > 1 && <circle cx={s.pts[0]!.x} cy={s.pts[0]!.y} r={fs * 0.25} fill="none" stroke="var(--accent)" strokeWidth={fs * 0.08} />}
                    {i === active && <circle cx={s.pts[s.pts.length - 1]!.x} cy={s.pts[s.pts.length - 1]!.y} r={fs * 0.35} fill="var(--accent)" />}
                  </g>
                );
              })}
              {hasPend && (
                <path d={[lastPt, ...arcPts(lastPt, pendEnd, sagFt(Math.hypot(pend.x, pend.y), sagDeg))].map((p, j) => `${j ? "L" : "M"}${p.x} ${p.y}`).join(" ")}
                  fill="none" stroke="var(--accent)" strokeWidth={fs * 0.18} strokeDasharray={`${fs * 0.5} ${fs * 0.3}`} />
              )}
              {guides.map((g, j) => (
                <line key={j} x1={g.p.x} y1={g.p.y} x2={pendEnd.x} y2={pendEnd.y} stroke="var(--destructive)" strokeWidth={fs * 0.07} strokeDasharray={`${fs * 0.2} ${fs * 0.2}`} />
              ))}
              {hasPend && <circle cx={pendEnd.x} cy={pendEnd.y} r={fs * 0.3} fill={onCorner || guides.length ? "var(--destructive)" : "var(--accent)"} stroke="var(--foreground)" strokeWidth={fs * 0.05} />}
              {hasPend && (
                <text x={pendEnd.x + fs * 0.6} y={pendEnd.y - fs * 0.6} fontSize={fs * 0.9} fontWeight="bold" fill="var(--primary)" stroke="var(--card)" strokeWidth={fs * 0.15} paintOrder="stroke" className="pointer-events-none font-mono">
                  {fmt(Math.hypot(pend.x, pend.y))}' · {fmt(((Math.atan2(-pend.y, pend.x) * 180) / Math.PI + 360) % 360)}°
                </text>
              )}
            </svg>
            <div className="absolute right-2 top-2 flex flex-col gap-1">
              <Button size="icon" variant="secondary" className="h-8 w-8" aria-label="Zoom in" onClick={() => zoomBy(1.5)}><ZoomIn className="h-4 w-4" /></Button>
              <Button size="icon" variant="secondary" className="h-8 w-8" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)} disabled={zoom <= 1}><ZoomOut className="h-4 w-4" /></Button>
              {zoom > 1 && <Button size="sm" variant="secondary" className="h-8" onClick={() => setView(null)}>Reset</Button>}
            </div>
          </div>
          {!isManual(cur) && (
            <div className={cn("space-y-2", expanded && "flex shrink-0 items-center gap-3 space-y-0")}>
              <Input aria-label="Length in feet" inputMode="decimal" placeholder="Length in feet" value={len} onChange={(e) => setLen(e.target.value)} className={cn("font-mono", expanded && "min-w-0 flex-1")} />
              <div className={cn("grid grid-cols-3 gap-1", expanded && "w-44 shrink-0")}>
                <span />
                <Button variant="secondary" onClick={() => step(0, -1)} aria-label="Up"><ArrowUp className="h-4 w-4" /></Button>
                <span />
                <Button variant="secondary" onClick={() => step(-1, 0)} aria-label="Left"><ArrowLeft className="h-4 w-4" /></Button>
                {!moveMode && <Button className="h-auto px-1" aria-label="OK — place line" onClick={() => ok()} disabled={!hasPend}><span className="text-xs font-medium leading-tight whitespace-normal">OK<br />place line</span></Button>}
                {moveMode && <span />}
                <Button variant="secondary" onClick={() => step(1, 0)} aria-label="Right"><ArrowRight className="h-4 w-4" /></Button>
                <span />
                <Button variant="secondary" onClick={() => step(0, 1)} aria-label="Down"><ArrowDown className="h-4 w-4" /></Button>
                <span />
              </div>
            </div>
          )}
          {voiceSupported && (
            <div className="flex shrink-0 items-center gap-2">
              <Button variant={listening ? "default" : "outline"} size="sm" onClick={toggleVoice} aria-pressed={listening}>
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />} {listening ? "Stop voice" : "Voice"}
              </Button>
              <span className="truncate font-mono text-xs text-muted-foreground">{listening ? (heard || 'Say "up 7", "left 25", "undo"') : ""}</span>
            </div>
          )}
          </div>

          <div className={cn("space-y-3", expanded && "min-h-0 overflow-y-auto md:block", expanded && !toolsOpen && "hidden", expanded && toolsOpen && "absolute right-2 top-24 bottom-2 z-10 w-[260px] max-w-[calc(100%-1rem)] rounded-md border bg-background p-3 shadow-panel md:static md:w-auto md:max-w-none md:border-0 md:p-0 md:shadow-none")}>
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Subareas</p>
              {sections.map((s, i) => (
                <div key={i} className={cn("flex items-center gap-2 rounded border px-2 py-1 text-sm", i === active && "border-primary bg-primary/5")}>
                  <button className="flex-1 text-left" onClick={() => { setActive(i); setMoveMode(false); }}>
                    <span className="font-mono font-semibold">{s.code}</span>{" "}
                    <span className="text-muted-foreground">{isManual(s) ? `${fmt(s.manual!)} sf (unsketched)` : isClosed(s) ? `${fmt(area(ring(s)))} sf` : "open"}</span>
                  </button>
                  {sections.length > 1 && <button aria-label="Remove subarea" onClick={() => removeSection(i)}><Trash2 className="h-3.5 w-3.5 text-muted-foreground" /></button>}
                </div>
              ))}
              <Button size="sm" variant="outline" className="w-full" onClick={addSection}><Plus className="h-4 w-4" /> Add subarea</Button>
              <Button size="sm" variant="outline" className="w-full" onClick={addUnsketched}><Plus className="h-4 w-4" /> Add unsketched area</Button>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Code</p>
              <Select value={cur.code} onValueChange={(v) => update((s) => ({ ...s, code: v }))}>
                <SelectTrigger className="font-mono"><SelectValue /></SelectTrigger>
                <SelectContent container={expanded ? workspaceRef.current : null} className="z-[1100]">
                  {SUBAREA_CODES.map((c) => <SelectItem key={c.code} value={c.code} className="font-mono">{c.code} — {c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            {isManual(cur) && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Square feet (unsketched)</p>
                <Input inputMode="decimal" className="font-mono" placeholder="e.g. 420" value={cur.manual || ""}
                  onChange={(e) => { const v = parseFloat(e.target.value); update((s) => ({ ...s, manual: v > 0 ? v : 0 })); }} />
              </div>
            )}
            {isClosed(cur) && cur.label && (
              <Button size="sm" variant="ghost" className="w-full" onClick={() => update((s) => ({ ...s, label: undefined }))}>Reset label position</Button>
            )}
            {isClosed(cur) && !cur.label && <p className="text-xs text-muted-foreground">Drag the area label on the sketch to move it.</p>}
            {!isManual(cur) && !isClosed(cur) && cur.pts.length > 1 && (
              <Button size="sm" variant="outline" className="w-full" onClick={flipEnd}>Switch open end</Button>
            )}
            {!isManual(cur) && cur.pts.length === 1 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={moveMode} onChange={(e) => setMoveMode(e.target.checked)} />
                Move start point (no line)
              </label>
            )}

            {!isManual(cur) && <div className="space-y-2">
              {!moveMode && !isClosed(cur) && (
                <>
                  <div className="grid grid-cols-2 gap-1">
                    <Button size="sm" variant="outline" onClick={() => bend(1)} disabled={!hasPend}><Undo2 className="h-4 w-4" /> Curve left</Button>
                    <Button size="sm" variant="outline" onClick={() => bend(-1)} disabled={!hasPend}>Curve right <Undo2 className="h-4 w-4 -scale-x-100" /></Button>
                  </div>
                  {hasPend && (
                    <p className="font-mono text-xs text-muted-foreground">
                      {fmt(Math.hypot(pend.x, pend.y))}' at {fmt(((Math.atan2(-pend.y, pend.x) * 180) / Math.PI + 360) % 360)}°
                      {sagDeg ? ` · curve ${fmt(Math.abs(sagDeg))}° ${sagDeg > 0 ? "left" : "right"}` : ""}
                    </p>
                  )}
                  <Button variant="outline" className="w-full" onClick={undo}><Undo2 className="h-4 w-4" /> Back</Button>
                </>
              )}
              {moveMode && (
                <Button variant="outline" className="w-full" onClick={undo}><Undo2 className="h-4 w-4" /> Back</Button>
              )}
              <Button variant="outline" className="w-full" onClick={close} disabled={cur.pts.length < 3 || isClosed(cur) || hasPend}>Close shape</Button>
              {!isClosed(cur) && cur.pts.length > 1 && (
                <p className="text-xs text-muted-foreground">Perimeter so far: {fmt(perim(cur.pts, false))}'</p>
              )}
            </div>}

            <div className="rounded border bg-muted/40 p-2 text-sm">
              <p className="font-semibold">Heated living area: <span className="font-mono">{fmt(totals.gla)} sf</span></p>
              {[...totals.by].map(([c, a]) => <p key={c} className="font-mono text-xs">{c}: {fmt(a)} sf</p>)}
            </div>

            <div className="flex gap-2">
              <Button variant="ghost" onClick={reset}>Clear</Button>
              <Button className="flex-1" onClick={save} disabled={!anyClosed || saving || hasPend}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save to parcel
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
