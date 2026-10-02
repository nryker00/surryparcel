import { useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { drawTracy } from "@/components/TracyRunDialog";

const W = 600;
const H = 180;
const GROUND = 150;
const ASPHALT = "#3a3a3a";
const LINE = "#f2c500";
const INK = "#535353";

type Ob = { x: number; w: number; h: number; kind: "block" | "cone" | "cart" };

const QUOTES = ["Measure twice, tax once!", "That's 40 more feet!", "Paved = improved!", "Lot's worth more now!"];

export function AsphaltCatcherDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const jumpRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let cancelled = false;
    const start = () => {
      const cv = canvasRef.current;
      if (!cv) { raf = requestAnimationFrame(start); return; }
      const c = cv.getContext("2d")!;
      let best = Number(localStorage.getItem("asphalt-catcher-hi") || 0);
      let state: "ready" | "run" | "over" = "ready";
      let y = GROUND, vy = 0, speed = 5, feet = 0, frame = 0, tick = 0, stripe = 0, wheel = 0;
      let obs: Ob[] = [];
      let nextGap = 70;
      let lastMilestone = 0;
      let bubble: { text: string; until: number } | null = null;
      const reset = () => {
        y = GROUND; vy = 0; speed = 5; feet = 0; obs = []; nextGap = 70; state = "run"; lastMilestone = 0; bubble = null;
      };
      jumpRef.current = () => {
        if (state !== "run") return reset();
        if (y >= GROUND) vy = -11;
      };
      const loop = () => {
        if (cancelled) return;
        if (state === "run") {
          tick++;
          if (tick % 6 === 0) frame++;
          vy += 0.6;
          y = Math.min(GROUND, y + vy);
          if (y >= GROUND) vy = 0;
          speed = Math.min(13, 5 + feet / 400);
          feet += speed / 10;
          stripe = (stripe + speed) % 80;
          wheel += speed / 6;
          for (const o of obs) o.x -= speed;
          obs = obs.filter((o) => o.x + o.w > -10);
          if (--nextGap <= 0) {
            const r = Math.random();
            const kind: Ob["kind"] = r < 0.45 ? "block" : r < 0.8 ? "cone" : "cart";
            obs.push({ x: W + 10, kind, w: kind === "block" ? 30 : kind === "cone" ? 12 : 22, h: kind === "block" ? 8 : kind === "cone" ? 20 : 26 });
            nextGap = Math.max(32, 50 + Math.random() * 60 - speed * 1.5);
          }
          const m = Math.floor(feet / 250);
          if (m > lastMilestone) { lastMilestone = m; bubble = { text: QUOTES[m % QUOTES.length]!, until: tick + 150 }; }
          for (const o of obs) {
            if (45 < o.x + o.w && 70 > o.x && y - 2 > GROUND - o.h) {
              state = "over";
              if (feet > best) { best = Math.floor(feet); localStorage.setItem("asphalt-catcher-hi", String(best)); }
            }
          }
        }
        // sky + lot
        c.fillStyle = "#f7f7f7"; c.fillRect(0, 0, W, H);
        c.fillStyle = ASPHALT; c.fillRect(0, 100, W, H - 100);
        c.fillStyle = LINE;
        for (let sx = -stripe; sx < W; sx += 80) { c.fillRect(sx, 104, 3, 34); }
        c.fillStyle = "#555"; c.fillRect(0, GROUND, W, 2);
        c.fillStyle = "#e8e8e8";
        for (let sx = -stripe * 1.5 % 40; sx < W; sx += 40) c.fillRect(sx, 165, 18, 2);
        // obstacles
        for (const o of obs) {
          const top = GROUND - o.h;
          if (o.kind === "block") { c.fillStyle = "#cfcfcf"; c.fillRect(o.x, top, o.w, o.h); c.fillStyle = LINE; c.fillRect(o.x + 4, top + 2, o.w - 8, 2); }
          else if (o.kind === "cone") {
            c.fillStyle = "#ff7a1a"; c.beginPath(); c.moveTo(o.x, GROUND); c.lineTo(o.x + o.w / 2, top); c.lineTo(o.x + o.w, GROUND); c.fill();
            c.fillStyle = "#fff"; c.fillRect(o.x + 3, top + 10, o.w - 6, 3);
          } else {
            c.strokeStyle = "#bbb"; c.lineWidth = 2; c.strokeRect(o.x, top, o.w, o.h - 6);
            c.fillStyle = "#111"; c.fillRect(o.x + 2, GROUND - 4, 4, 4); c.fillRect(o.x + o.w - 6, GROUND - 4, 4, 4);
          }
        }
        // measuring wheel ahead of Tracy
        const wx = 72, wy = y - 7;
        c.strokeStyle = "#ddd"; c.lineWidth = 2;
        c.beginPath(); c.moveTo(62, y - 26); c.lineTo(wx, wy); c.stroke();
        c.beginPath(); c.arc(wx, wy, 6, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + Math.cos(wheel) * 6, wy + Math.sin(wheel) * 6); c.stroke();
        drawTracy(c, 40, y, frame, y < GROUND, state === "over");
        if (bubble && tick < bubble.until) {
          c.font = "bold 11px 'JetBrains Mono', monospace"; c.textAlign = "left";
          const bw = c.measureText(bubble.text).width + 12, bx = 16, by = y - 76;
          c.fillStyle = "#fff"; c.fillRect(bx, by, bw, 18);
          c.strokeStyle = INK; c.lineWidth = 2; c.strokeRect(bx, by, bw, 18);
          c.fillStyle = INK; c.fillText(bubble.text, bx + 6, by + 13);
        }
        c.fillStyle = INK; c.font = "bold 14px 'JetBrains Mono', monospace"; c.textAlign = "right";
        c.fillText(`HI ${String(best).padStart(5, "0")} FT  ${String(Math.floor(feet)).padStart(5, "0")} FT`, W - 10, 20);
        c.textAlign = "center";
        if (state === "ready") c.fillText("ASPHALT CATCHER — Space or tap to start measuring", W / 2, 60);
        if (state === "over") {
          c.font = "bold 20px 'JetBrains Mono', monospace";
          c.fillText("M E A S U R E M E N T   O V E R", W / 2, 50);
          c.font = "12px 'JetBrains Mono', monospace";
          c.fillText(`${Math.floor(feet)} linear ft · ~${Math.floor(feet * 18).toLocaleString()} sq ft of lot · tap to retry`, W / 2, 72);
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    };
    start();
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp") { e.preventDefault(); jumpRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { cancelled = true; cancelAnimationFrame(raf); window.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle className="font-mono">Asphalt Catcher</DialogTitle></DialogHeader>
        <canvas
          ref={canvasRef} width={W} height={H}
          onPointerDown={(e) => { e.preventDefault(); jumpRef.current(); }}
          className="w-full touch-none select-none rounded border border-border"
          style={{ imageRendering: "pixelated" }}
          aria-label="Asphalt Catcher game — tap or press Space to jump"
        />
      </DialogContent>
    </Dialog>
  );
}
