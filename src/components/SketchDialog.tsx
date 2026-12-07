import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Loader2, Maximize2, Mic, MicOff, Minimize2, PenTool, Plus, SlidersHorizontal, Trash2, Undo2, ZoomIn, ZoomOut, Check, X, Save, Ruler, Crosshair, Sun, GripHorizontal, CornerDownLeft, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { activeSketchEnd } from "@/lib/sketch-start";
import { fieldHaptic } from "@/lib/haptics";
import { snapPenOffset } from "@/lib/sketch-snap";
import { parseVoiceCommands } from "@/lib/voice-sketch";
import { applySketchCommands, closureGap, dimensionOffset, sketchFill, type SketchSection } from "@/lib/sketch-commands";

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
type Section = SketchSection;

const area = (pts: Pt[]) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
};
const perim = (pts: Pt[], closed: boolean) => {
  let s = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    s += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return s;
};
const isClosed = (s: Section) => {
  if (s.pts.length < 4) return false;
  const a = s.pts[0], b = s.pts.at(-1);
  if (!a || !b) return false;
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
    const a = pts[i], b = pts[(i + 1) % n];
    if (!a || !b) return null;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    return L < 0.001 ? null : { ux: (b.x - a.x) / L, uy: (b.y - a.y) / L };
  };
  // For closed rings, start at a corner so a merged run can't straddle the seam.
  let start = 0;
  if (closed) {
    const d0 = dir(0);
    for (let i = 1; i < n; i++) {
      const d = dir(i);
      if (d && d0 && !pts[i]?.c && (Math.abs(d.ux - d0.ux) > 1e-4 || Math.abs(d.uy - d0.uy) > 1e-4)) { start = i; break; }
    }
  }
  const ordered = [...pts.slice(start), ...pts.slice(0, start)];
  const segs: { a: Pt; b: Pt; len: number; ux: number; uy: number; arc?: boolean }[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i];
    if (!a) continue;
    const b = closed ? ordered[(i + 1) % ordered.length] : ordered[i + 1];
    if (!b) break;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.001) continue;
    const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    const prev = segs.at(-1);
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
  open, onOpenChange, parcelId, address, onSave,
}: { open: boolean; onOpenChange: (o: boolean) => void; parcelId: string; address?: string; onSave: (file: File) => Promise<void> }) {
  const [sections, setSections] = useState<Section[]>([{ code: "BAS", start: { x: 0, y: 0 }, pts: [{ x: 0, y: 0 }] }]);
  const [active, setActive] = useState(0);
  const [len, setLen] = useState("");
  const [moveMode, setMoveMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [penMode, setPenMode] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [sunlight, setSunlight] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<Pt[]>([]);
  const [north, setNorth] = useState("unset");
  const [palette, setPalette] = useState<{ x: number; y: number | null }>({ x: 12, y: null });
  const paletteDrag = useRef<{ x: number; y: number; px: number; py: number; id: number } | null>(null);
  const snapAngle = useRef<number | null>(null);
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
  const cur = sections[active] ?? sections[0] ?? { code: "BAS", start: { x: 0, y: 0 }, pts: [{ x: 0, y: 0 }] };
  const hasPend = Math.hypot(pend.x, pend.y) > 0.001;
  const lastPt = cur.pts.at(-1) ?? cur.start;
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
      const last = s.pts.at(-1) ?? s.start;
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
      while (n > 1 && s.pts[n - 1]?.c) n--; // drop a whole curve at once
      return { ...s, pts: s.pts.slice(0, n) };
    });
  };
  // Voice sketching: "up 7", "left 25", "undo", "close", "code FOP"
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const voiceRef = useRef<(t: string) => void>(() => {});
  const [interim, setInterim] = useState("");
  const [voiceState, setVoiceState] = useState<"idle" | "listening" | "success" | "error">("idle");
  const [saveConfirmed, setSaveConfirmed] = useState(false);
  const saveConfirmation = useRef(false);
  const draftRef = useRef({ sections, active });
  draftRef.current = { sections, active };
  voiceRef.current = (text: string) => {
    setInterim("");
    const commands = parseVoiceCommands(text, SUBAREA_CODES.map(c => c.code));
    if (!commands) { setHeard(`Not applied: ${text}`); setVoiceState("error"); return; }
    if (commands[0]?.kind === "save") {
      if (!saveConfirmation.current) {
        saveConfirmation.current = true; setSaveConfirmed(true); setHeard('Save ready — say “save sketch” again'); setVoiceState("success"); return;
      }
      saveConfirmation.current = false; setSaveConfirmed(false); stopVoice(); void save(); return;
    }
    saveConfirmation.current = false; setSaveConfirmed(false);
    if (hasPend || moveMode) { setHeard("Place or undo the preview first."); setVoiceState("error"); return; }
    try {
      const result = applySketchCommands(draftRef.current.sections, draftRef.current.active, commands);
      draftRef.current = { sections: result.sections, active: result.active };
      setSections(result.sections); setActive(result.active); clearPend();
      setHeard(`✓ ${text}`); setVoiceState("success"); fieldHaptic("save");
    } catch (error) { setHeard(error instanceof Error ? error.message : "Command not applied."); setVoiceState("error"); }
  };
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    setVoiceSupported(!!(w["SpeechRecognition"] || w["webkitSpeechRecognition"]));
  }, []);
  const stopVoice = () => { const rec = recRef.current; recRef.current = null; rec?.stop(); setListening(false); setInterim(""); };
  const toggleVoice = () => {
    if (listening) return stopVoice();
    const w = window as unknown as Record<string, new () => any>;
    const SR = w["SpeechRecognition"] || w["webkitSpeechRecognition"];
    if (!SR) return;
    const rec = new SR();
    rec.lang = "en-US"; rec.continuous = true; rec.interimResults = true;
    rec.onresult = (e: any) => {
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r?.[0]) continue;
        if (r.isFinal) voiceRef.current(String(r[0].transcript).trim());
        else partial += String(r[0].transcript);
      }
      setInterim(partial);
      if (partial) setVoiceState("listening");
    };
    rec.onend = () => { if (recRef.current === rec) { try { rec.start(); } catch { stopVoice(); } } };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech") { setHeard("No speech detected"); return; }
      setHeard(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Microphone permission denied" : e.error === "network" ? "Voice connection unavailable" : "Microphone unavailable");
      setVoiceState("error"); stopVoice();
    };
    try { recRef.current = rec; rec.start(); setListening(true); setHeard(""); setVoiceState("listening"); }
    catch { recRef.current = null; setHeard("Microphone unavailable"); setVoiceState("error"); }
  };
  useEffect(() => { if (!open) stopVoice(); }, [open]);
  useEffect(() => () => { const rec = recRef.current; recRef.current = null; rec?.stop(); }, []);
  useEffect(() => {
    const hidden = () => { if (document.hidden) stopVoice(); };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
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
    const anchor = sections[0]?.pts[0] ?? { x: 0, y: 0 };
    setSections((all) => [...all, { code: "FAT", start: anchor, pts: [anchor], manual: 0 }]);
    setActive(sections.length);
    setMoveMode(false); clearPend();
  };
  const flipEnd = () => { update((s) => ({ ...s, pts: [...s.pts].reverse().map((p) => ({ ...p })), start: s.pts.at(-1) ?? s.start })); clearPend(); };
  const reset = () => {
    setSections([{ code: "BAS", start: { x: 0, y: 0 }, pts: [{ x: 0, y: 0 }] }]);
    setActive(0); setLen(""); setMoveMode(false); setView(null); setMeasurePoints([]); saveConfirmation.current = false; setSaveConfirmed(false); clearPend();
  };

  const totals = useMemo(() => {
    const by = new Map<string, number>();
    let gla = 0;
    for (const s of sections) if (isClosed(s) || (isManual(s) && (s.manual ?? 0) > 0)) {
      const a = isManual(s) ? (s.manual ?? 0) : area(ring(s));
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
    if (hasPend || !sections.some(s => isClosed(s) || (s.manual ?? 0) > 0)) { setHeard("Close an area before saving."); setVoiceState("error"); return; }
    const W = 1200, footer = 100 + totals.by.size * 28, H = 900 + footer, pad = 100, header = address ? 140 : 110;
    const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
    const scale = Math.min((W - pad * 2) / spanX, (H - header - footer - pad) / spanY);
    const ox = (W - spanX * scale) / 2 - minX * scale;
    const oy = header + pad / 2 - minY * scale;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    if (!g) return;
    const css = getComputedStyle(workspaceRef.current ?? document.documentElement);
    const color = (token: string) => css.getPropertyValue(token).trim();
    g.fillStyle = color("--sketch-paper"); g.fillRect(0, 0, W, H);
    // grid
    g.strokeStyle = color("--sketch-grid"); g.lineWidth = 1;
    const gridFt = scale > 12 ? 5 : 10;
    for (let x = Math.floor(minX / gridFt) * gridFt; x <= maxX; x += gridFt) { g.beginPath(); g.moveTo(ox + x * scale, oy + minY * scale); g.lineTo(ox + x * scale, oy + maxY * scale); g.stroke(); }
    for (let y = Math.floor(minY / gridFt) * gridFt; y <= maxY; y += gridFt) { g.beginPath(); g.moveTo(ox + minX * scale, oy + y * scale); g.lineTo(ox + maxX * scale, oy + y * scale); g.stroke(); }
    g.fillStyle = color("--sketch-ink"); g.font = "bold 30px Archivo"; g.fillText(`CAMA AREA SKETCH · ${parcelId}`, 40, 50);
    g.font = "18px Archivo"; g.fillStyle = color("--sketch-ink"); g.fillText(new Date().toLocaleString("en-US"), 40, 80);
    if (address) g.fillText(address, 40, 108, W - 200);
    if (north !== "unset") {
      g.save(); g.strokeStyle = color("--sketch-ink"); g.lineWidth = 2; g.translate(W - 70, 65); g.rotate(Number(north) * Math.PI / 180);
      g.beginPath(); g.moveTo(0, 20); g.lineTo(0, -20); g.moveTo(-7, -10); g.lineTo(0, -20); g.lineTo(7, -10); g.stroke();
      g.font = "bold 18px Archivo"; g.textAlign = "center"; g.fillText("N", 0, -28); g.restore();
    } else { g.font = "14px Archivo"; g.fillText("Orientation not set", W - 180, 80); }
    for (const s of sections) {
      const r = ring(s); if (r.length < 2 || isManual(s)) continue;
      g.beginPath();
      r.forEach((p, i) => (i ? g.lineTo(ox + p.x * scale, oy + p.y * scale) : g.moveTo(ox + p.x * scale, oy + p.y * scale)));
      if (isClosed(s)) { g.closePath(); g.fillStyle = color(sketchFill(s.code, isLiving(s.code))); g.fill(); }
      g.strokeStyle = color("--sketch-ink"); g.lineWidth = isLiving(s.code) ? 4 : 2; g.stroke();
      // wall dims — collinear segments merged into one summed length
      g.font = "16px Archivo"; g.fillStyle = color("--sketch-ink"); g.textAlign = "center";
      for (const m of mergedSegs(r, isClosed(s))) {
        const { a, b, len: L } = m;
        const d = dimensionOffset(a, b, r, 22 / scale);
        const ax = ox + (a.x + d.nx * 22 / scale) * scale, ay = oy + (a.y + d.ny * 22 / scale) * scale;
        const bx = ox + (b.x + d.nx * 22 / scale) * scale, by = oy + (b.y + d.ny * 22 / scale) * scale;
        g.lineWidth = 1; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by);
        g.moveTo(ox + a.x * scale, oy + a.y * scale); g.lineTo(ax + d.nx * 5, ay + d.ny * 5);
        g.moveTo(ox + b.x * scale, oy + b.y * scale); g.lineTo(bx + d.nx * 5, by + d.ny * 5); g.stroke();
        const label = `${fmt(L)}'`, width = g.measureText(label).width + 10;
        const x = ox + d.x * scale, y = oy + d.y * scale;
        g.fillStyle = color("--sketch-paper"); g.fillRect(x - width / 2, y - 10, width, 20);
        g.fillStyle = color("--sketch-ink"); g.fillText(label, x, y + 5);
      }
      if (isClosed(s)) {
        const { x: cx, y: cy } = centroid(s);
        g.font = "bold 20px Archivo"; g.fillText(s.code, ox + cx * scale, oy + cy * scale - 4);
        g.font = "16px Archivo"; g.fillText(`${fmt(area(r))} sf`, ox + cx * scale, oy + cy * scale + 18);
      }
      g.textAlign = "left";
    }
    let y = H - footer + 30;
    g.strokeStyle = color("--sketch-ink"); g.lineWidth = 1; g.strokeRect(30, H - footer, W - 60, footer - 20);
    g.font = "bold 20px Archivo"; g.fillStyle = color("--sketch-ink"); g.fillText("SUBAREA SCHEDULE", 40, y);
    g.font = "18px Archivo";
    for (const [code, a] of totals.by) { y += 28; const un = sections.some((s) => s.code === code && isManual(s)) ? " (incl. unsketched)" : ""; g.fillText(`${code}  ${SUBAREA_CODES.find((x) => x.code === code)?.label ?? ""}${un}: ${fmt(a)} sf`, 40, y); }
    g.font = "bold 20px Archivo"; g.fillText(`Heated living area: ${fmt(totals.gla)} sf`, W - 420, H - footer + 30);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
    if (!blob) return;
    setSaving(true);
    try {
      await onSave(new File([blob], `sketch-${Date.now()}.png`, { type: "image/png" }));
      reset(); onOpenChange(false);
    } catch (error) { setHeard(error instanceof Error ? error.message : "Sketch could not be saved. Draft retained."); setVoiceState("error"); } finally { setSaving(false); }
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
  const fs = Math.max(1, Math.max(maxX - minX, maxY - minY) / 24);
  const anyClosed = sections.some((s) => isClosed(s) || (isManual(s) && (s.manual ?? 0) > 0));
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
  const penOffset = (dx: number, dy: number) => {
    const offset = snapEnabled ? snapPenOffset(dx, dy) : { x: dx, y: dy };
    if (snapEnabled && Math.hypot(offset.x, offset.y) > 0) {
      const angle = Math.round(Math.atan2(offset.y, offset.x) * 180 / Math.PI);
      if (snapAngle.current !== null && snapAngle.current !== angle) fieldHaptic("snap");
      snapAngle.current = angle;
    }
    return offset;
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
        className={cn("sketch-workspace max-w-5xl", expanded && "sketch-fullscreen")}
        onEscapeKeyDown={(e) => { if (expanded) { e.preventDefault(); void toggleExpanded(); } }}
        onKeyDown={(e) => {
        const k: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
        if ((e.target as HTMLElement).closest("input,textarea,[role=listbox],[role=combobox]")) return;
        const direction = k[e.key];
        if (direction) { e.preventDefault(); step(...direction); }
        else if (e.key === "Enter") { e.preventDefault(); ok(); }
      }}>
        <DialogHeader className="flex-row items-center justify-between gap-2 border-b px-3 py-2 pr-10 text-left">
          <div className="min-w-0">
            <DialogTitle className="text-sm">CAMA area sketch</DialogTitle>
            <p className="truncate font-mono text-xs text-muted-foreground">{parcelId}</p>
          </div>
          <div className="flex gap-1">
            <Button size="icon" variant={sunlight ? "secondary" : "ghost"} aria-label="Sunlight contrast" title="Sunlight contrast" aria-pressed={sunlight} onClick={() => setSunlight(!sunlight)}><Sun /></Button>
            <Button size="icon" variant="ghost" onClick={() => void toggleExpanded()} aria-label={expanded ? "Exit full screen sketch" : "Full screen sketch"} title="Full screen">{expanded ? <Minimize2 /> : <Maximize2 />}</Button>
          </div>
        </DialogHeader>
        <div className="sketch-layout">
          <div className="sketch-main">
          <div className="grid shrink-0 grid-cols-[1fr_auto] items-center gap-2 border-b bg-card px-3 py-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2"><span className="font-mono text-sm font-bold text-primary">{cur.code}</span><span className="truncate text-xs">{SUBAREA_CODES.find(c => c.code === cur.code)?.label}</span></div>
              <p className="font-mono text-[10px] text-muted-foreground">{isManual(cur) ? `${fmt(cur.manual ?? 0)} sf · manual` : isClosed(cur) ? `${fmt(area(ring(cur)))} sf · closed` : `Open end ${fmt(closureGap(cur).feet)}'`} {!isManual(cur) && `· ${fmt(perim(cur.pts, false))}' perimeter`}</p>
            </div>
            <div className="text-right"><p className="text-[10px] text-muted-foreground">HEATED AREA</p><p className="font-mono text-sm font-semibold">{fmt(totals.gla)} <span className="text-xs">sf</span></p></div>
          </div>
          <div className="sketch-canvas">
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
                if (measureMode) {
                  const point = rawPoint(e.clientX, e.clientY);
                  if (!point) return;
                  const corners = sections.flatMap(s => s.manual === undefined ? s.pts.filter(p => !p.c) : []);
                  const nearest = corners.sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y))[0];
                  if (nearest && Math.hypot(nearest.x - point.x, nearest.y - point.y) < fs * 2) setMeasurePoints(old => old.length === 1 ? [...old, nearest] : [nearest]);
                  return;
                }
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
                  const off = penOffset(raw.x - lastPt.x, raw.y - lastPt.y);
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
                if (e.pointerType === "pen" && e.buttons === 0 && pointerRef.current === null && !measureMode && !moveMode && !isManual(cur) && !isClosed(cur)) {
                  const raw = rawPoint(e.clientX, e.clientY);
                  if (raw) setPend(penOffset(raw.x - lastPt.x, raw.y - lastPt.y));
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
                  <path d="M5 0H0V5" fill="none" stroke="var(--sketch-grid)" strokeWidth={sunlight ? .08 : .035} />
                </pattern>
              </defs>
              {zoom > 1 && <defs><pattern id="grid1" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r=".03" fill="var(--sketch-grid)" /></pattern></defs>}
              {zoom > 1 && <rect x={bX} y={bY} width={bW} height={bH} fill="url(#grid1)" />}
              <rect x={bX} y={bY} width={bW} height={bH} fill="url(#grid5)" />
              {sections.map((s, i) => {
                if (isManual(s)) return null;
                const r = ring(s); const closed = isClosed(s);
                const d = r.map((p, j) => `${j ? "L" : "M"}${p.x} ${p.y}`).join(" ") + (closed ? "Z" : "");
                return (
                  <g key={i} onClick={() => { if (panMovedRef.current || i === active) return; setActive(i); clearPend(); setMeasurePoints([]); }} className="cursor-pointer">
                    <path d={d} fill={closed ? `var(${sketchFill(s.code, isLiving(s.code))})` : "none"}
                      stroke={i === active ? "var(--primary)" : "var(--sketch-ink)"} strokeWidth={fs * (isLiving(s.code) ? .16 : .09) * (sunlight ? 1.5 : 1)} />
                    {mergedSegs(r, closed).map((m, j) => {
                      const a = m.a, b = m.b;
                      const d = dimensionOffset(a, b, r, fs * 1.5);
                      const ax = a.x + d.nx * fs * 1.5, ay = a.y + d.ny * fs * 1.5;
                      const bx = b.x + d.nx * fs * 1.5, by = b.y + d.ny * fs * 1.5;
                      const width = (`${fmt(m.len)}'`.length * .52 + .6) * fs;
                      return <g key={j} className="pointer-events-none">
                        <path d={`M${a.x} ${a.y}L${ax + d.nx * fs * .3} ${ay + d.ny * fs * .3}M${b.x} ${b.y}L${bx + d.nx * fs * .3} ${by + d.ny * fs * .3}M${ax} ${ay}L${bx} ${by}`} fill="none" stroke="var(--sketch-ink)" strokeWidth={fs * .035} />
                        <rect x={d.x - width / 2} y={d.y - fs * .55} width={width} height={fs * 1.1} rx={fs * .12} fill="var(--sketch-paper)" />
                        <text x={d.x} y={d.y + fs * .27} fontSize={fs * .8} textAnchor="middle" fill="var(--sketch-ink)" className="font-mono">{fmt(m.len)}'</text>
                      </g>;
                    })}
                    {closed && (() => {
                      const { x: cx, y: cy } = centroid(s);
                      return <text x={cx} y={cy} fontSize={fs} textAnchor="middle" fontWeight="bold" fill="var(--sketch-ink)" stroke="var(--sketch-paper)" strokeWidth={fs * .14} paintOrder="stroke" className="cursor-move touch-none"
                        onPointerDown={(e) => {
                          if (measureMode) return;
                          e.stopPropagation(); setActive(i);
                          const svg = svgRef.current;
                          const matrix = svg?.getScreenCTM();
                          if (!svg || !matrix) return;
                          pointerRef.current = e.pointerId;
                          labelDragRef.current = { i, sx: e.clientX, sy: e.clientY, dx: s.label?.dx ?? 0, dy: s.label?.dy ?? 0, scale: 1 / matrix.a };
                          svg.setPointerCapture(e.pointerId);
                        }}>{s.code} {fmt(area(r))}sf</text>;
                    })()}
                    {i === active && !closed && s.pts.length > 1 && <circle cx={(s.pts[0]?.x ?? 0)} cy={(s.pts[0]?.y ?? 0)} r={fs * 0.25} fill="none" stroke="var(--accent)" strokeWidth={fs * 0.08} />}
                    {i === active && <circle cx={(s.pts.at(-1)?.x ?? 0)} cy={(s.pts.at(-1)?.y ?? 0)} r={fs * 0.35} fill="var(--accent)" />}
                  </g>
                );
              })}
              {measureMode && sections.flatMap((s, i) => s.pts.filter(p => !p.c).map((p, j) => <circle key={`corner-${i}-${j}`} cx={p.x} cy={p.y} r={fs * .22} fill="var(--sketch-paper)" stroke="var(--primary)" strokeWidth={fs * .08} />))}
              {measurePoints.length === 2 && (() => {
                const a = measurePoints[0], b = measurePoints[1]; if (!a || !b) return null;
                return <g className="pointer-events-none"><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--gps)" strokeWidth={fs * .09} strokeDasharray={`${fs * .3} ${fs * .2}`} /><text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - fs * 2} fontSize={fs} textAnchor="middle" fill="var(--sketch-ink)" stroke="var(--sketch-paper)" strokeWidth={fs * .18} paintOrder="stroke" className="font-mono">{fmt(Math.hypot(b.x - a.x, b.y - a.y))}' diagonal</text></g>;
              })()}
              {penMode && hasPend && !measureMode && <g className="pointer-events-none" fill="none" stroke="var(--primary)" strokeWidth={fs * .04}>
                <circle cx={pendEnd.x} cy={pendEnd.y} r={fs * .65} />
                <path d={`M${pendEnd.x - fs} ${pendEnd.y}h${fs * 2}M${pendEnd.x} ${pendEnd.y - fs}v${fs * 2}`} />
                {snapEnabled && [30,45,60,90].map(angle => <line key={angle} x1={lastPt.x} y1={lastPt.y} x2={lastPt.x + Math.cos(angle * Math.PI / 180) * fs * 4} y2={lastPt.y - Math.sin(angle * Math.PI / 180) * fs * 4} opacity=".35" />)}
              </g>}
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
              <Button size="icon" variant="outline" className="h-10 w-10" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.5)}><ZoomIn /></Button>
              <Button size="icon" variant="outline" className="h-10 w-10" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.5)} disabled={zoom <= 1}><ZoomOut /></Button>
              <Button size="icon" variant="outline" className="h-10 w-10" aria-label="Fit sketch" title="Fit sketch" onClick={() => setView(null)}><Maximize2 /></Button>
            </div>
            {penMode && <div className="absolute z-10 flex max-w-[calc(100%-24px)] flex-col rounded-md border bg-card shadow-panel" style={{ left: palette.x, top: palette.y === null ? undefined : `min(${palette.y}px, calc(100% - 80px))`, bottom: palette.y === null ? 12 : undefined }}>
              <Button size="sm" variant="ghost" className="h-6 cursor-move touch-none" aria-label="Move pen palette" title="Move pen palette"
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); paletteDrag.current = { x: e.clientX, y: e.clientY, px: palette.x, py: e.currentTarget.parentElement ? e.currentTarget.parentElement.offsetTop : 12, id: e.pointerId }; }}
                onPointerMove={e => { const drag = paletteDrag.current; const canvas = svgRef.current?.parentElement; if (!drag || drag.id !== e.pointerId || !canvas) return; setPalette({ x: clamp(drag.px + e.clientX - drag.x, 4, Math.max(4, canvas.clientWidth - 272)), y: clamp(drag.py + e.clientY - drag.y, 4, Math.max(4, canvas.clientHeight - 80)) }); }}
                onPointerUp={() => { paletteDrag.current = null; }} onPointerCancel={() => { paletteDrag.current = null; }}><GripHorizontal /></Button>
              <div className="flex p-1 [&_button]:h-11 [&_button]:w-11">
                <Button size="icon" variant="ghost" aria-label="Pen undo" title="Undo" onClick={undo}><Undo2 /></Button>
                <Button size="icon" variant={snapEnabled ? "secondary" : "ghost"} aria-label="Angle snapping" title="Angle snapping" aria-pressed={snapEnabled} onClick={() => { setSnapEnabled(!snapEnabled); clearPend(); snapAngle.current = null; }}><Crosshair /></Button>
                <Button size="icon" variant="ghost" aria-label="Pen place line" title="Place preview line" onClick={() => ok()} disabled={!hasPend || isClosed(cur)}><Check /></Button>
                <Button size="icon" variant="ghost" aria-label="Pen close shape" title="Close shape" onClick={close} disabled={cur.pts.length < 3 || isClosed(cur) || hasPend}><CornerDownLeft /></Button>
                <Button size="icon" variant={measureMode ? "secondary" : "ghost"} aria-label="Diagonal measure" title="Measure between corners" aria-pressed={measureMode} onClick={() => { setMeasureMode(!measureMode); setMeasurePoints([]); clearPend(); }}><Ruler /></Button>
                <Button size="icon" variant="ghost" aria-label="Pen switch end" title="Switch open end" onClick={flipEnd} disabled={isClosed(cur)}><RotateCcw /></Button>
              </div>
            </div>}
          </div>
          <div className="sketch-dock">
            {!isManual(cur) && !isClosed(cur) && <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1 space-y-2">
                <label className="block text-[10px] font-semibold text-muted-foreground" htmlFor="sketch-length">WALL LENGTH · FT</label>
                <Input id="sketch-length" aria-label="Length in feet" inputMode="decimal" placeholder="1 ft" value={len} onChange={e => setLen(e.target.value)} className="h-11 font-mono text-base" />
                <div className="flex gap-1">{[1, 5, 10, 20].map(n => <Button key={n} variant="secondary" size="sm" className="h-8 min-w-0 flex-1 px-1 font-mono" onClick={() => setLen(String(n))}>{n}'</Button>)}</div>
              </div>
              <div className="sketch-direction">
                <span /><Button variant="secondary" onClick={() => step(0, -1)} aria-label="Up"><ArrowUp /></Button><span />
                <Button variant="secondary" onClick={() => step(-1, 0)} aria-label="Left"><ArrowLeft /></Button>
                <Button aria-label="OK — place line" title="Place line" onClick={() => ok()} disabled={!hasPend || moveMode}><Check /></Button>
                <Button variant="secondary" onClick={() => step(1, 0)} aria-label="Right"><ArrowRight /></Button>
                <span /><Button variant="secondary" onClick={() => step(0, 1)} aria-label="Down"><ArrowDown /></Button><span />
              </div>
            </div>}
            {(listening || heard) && <div role="status" aria-live="polite" className={cn("mt-1 flex min-h-8 items-center gap-2 text-xs", voiceState === "error" ? "text-destructive" : "text-primary")}>
              <Mic className={cn("h-3.5 w-3.5 shrink-0", listening && "sketch-voice-active")} /><span className="min-w-0 break-words">{interim || heard || "Listening…"}</span>
            </div>}
            <div className="sketch-toolbar mt-1 flex items-center justify-between gap-1">
              <Button size="icon" variant="ghost" aria-label="Undo wall" title="Undo wall" onClick={undo}><Undo2 /></Button>
              <Button size="icon" variant={penMode ? "secondary" : "ghost"} aria-label="S Pen" title="S Pen" aria-pressed={penMode} onClick={() => { setPenMode(!penMode); endPointer(); setMeasureMode(false); }}><PenTool /></Button>
              <Button size="icon" variant={listening ? "default" : "ghost"} aria-label={listening ? "Stop voice" : "Voice"} title={voiceSupported ? "Voice sketching" : "Voice unavailable in this browser"} disabled={!voiceSupported} aria-pressed={listening} onClick={toggleVoice}>{listening ? <MicOff /> : <Mic />}</Button>
              <Button size="icon" variant="ghost" className="md:hidden" aria-label="Sketch tools" title="Subareas and tools" aria-expanded={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}><SlidersHorizontal /></Button>
              <Button size="icon" variant="ghost" aria-label="Close shape" title="Close shape" onClick={close} disabled={cur.pts.length < 3 || isClosed(cur) || hasPend || isManual(cur)}><CornerDownLeft /></Button>
              <Button size="icon" aria-label="Save to parcel" title="Save to parcel" onClick={() => void save()} disabled={!anyClosed || saving || hasPend}>{saving ? <Loader2 className="animate-spin" /> : <Save />}</Button>
            </div>
          </div>
          </div>
          <div className={cn("sketch-sidebar space-y-3", toolsOpen && "is-open")}>
            <div className="flex items-center justify-between md:hidden"><p className="text-sm font-semibold">Subareas & tools</p><Button size="icon" variant="ghost" aria-label="Close sketch tools" onClick={() => setToolsOpen(false)}><X /></Button></div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Subareas</p>
              {sections.map((s, i) => (
                <div key={i} className={cn("flex items-center gap-2 rounded border px-2 py-1 text-sm", i === active && "border-primary bg-primary/5")}>
                  <Button variant="ghost" className="h-auto min-w-0 flex-1 justify-start px-0 text-left" onClick={() => { setActive(i); setMoveMode(false); clearPend(); setMeasurePoints([]); }}>
                    <span className="font-mono font-semibold">{s.code}</span>{" "}
                    <span className="text-muted-foreground">{isManual(s) ? `${fmt((s.manual ?? 0))} sf (unsketched)` : isClosed(s) ? `${fmt(area(ring(s)))} sf` : "open"}</span>
                  </Button>
                  {sections.length > 1 && <Button size="icon" variant="ghost" aria-label="Remove subarea" onClick={() => removeSection(i)}><Trash2 className="h-3.5 w-3.5 text-muted-foreground" /></Button>}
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
              <Button variant="outline" className="w-full" onClick={() => {
                try { const result = applySketchCommands(sections, active, [{ kind: "squareOff" }]); setSections(result.sections); }
                catch (error) { setHeard(error instanceof Error ? error.message : "Cannot square off"); }
              }} disabled={cur.pts.length < 3 || isClosed(cur) || hasPend}>Square off</Button>
              {!isClosed(cur) && cur.pts.length > 1 && (
                <p className="text-xs text-muted-foreground">Perimeter so far: {fmt(perim(cur.pts, false))}'</p>
              )}
            </div>}

            <div className="rounded border bg-muted/40 p-2 text-sm">
              <p className="font-semibold">Heated living area: <span className="font-mono">{fmt(totals.gla)} sf</span></p>
              {[...totals.by].map(([c, a]) => <p key={c} className="font-mono text-xs">{c}: {fmt(a)} sf</p>)}
            </div>

            <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">North on sketch</p><Select value={north} onValueChange={setNorth}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent container={expanded ? workspaceRef.current : null} className="z-[1100]"><SelectItem value="unset">Not set</SelectItem><SelectItem value="0">Up</SelectItem><SelectItem value="90">Right</SelectItem><SelectItem value="180">Down</SelectItem><SelectItem value="270">Left</SelectItem></SelectContent></Select></div>
            {saveConfirmed && <p className="text-xs text-primary">Save awaiting voice confirmation</p>}
            <Button variant="ghost" className="w-full text-destructive" onClick={() => { if (window.confirm("Clear this sketch?")) reset(); }}><Trash2 /> Clear sketch</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
