import { useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const W = 600;
const H = 180;
const GROUND = 150;
const INK = "#535353";
const TAN = "#c8ad7f";
const SKIN = "#e8b98f";
const BLACK = "#111";

type House = { x: number; w: number; h: number; kind: number; counted?: boolean };

const TAX_QUOTES = [
  "Time to raise taxes!",
  "That's a new assessment!",
  "Revaluation season!",
  "Great — more tax revenue!",
  "Every roof pays its share!",
  "Nice jump. Higher bill!",
  "That one's getting listed!",
  "Raise those tax rates!",
];

export function drawTracy(c: CanvasRenderingContext2D, x: number, y: number, frame: number, jumping: boolean, dead: boolean) {
  // y = feet baseline
  const top = y - 44;
  // head (fully bald)
  c.fillStyle = SKIN;
  c.fillRect(x + 6, top, 12, 11);
  c.fillStyle = BLACK;
  if (dead) {
    c.fillRect(x + 14, top + 4, 1, 1);
    c.fillRect(x + 13, top + 5, 1, 1);
    c.fillRect(x + 15, top + 5, 1, 1);
  } else {
    c.fillRect(x + 14, top + 4, 2, 2);
  }
  c.fillRect(x + 13, top + 8, 3, 1);
  // black polo
  c.fillStyle = BLACK;
  c.fillRect(x + 4, top + 11, 16, 14);
  c.fillRect(x + 1, top + 12, 4, 6); // sleeves
  c.fillRect(x + 19, top + 12, 4, 6);
  c.fillStyle = "#444";
  c.fillRect(x + 10, top + 11, 4, 3); // collar
  c.fillStyle = SKIN;
  c.fillRect(x + 1, top + 18, 3, 5);
  c.fillRect(x + 20, top + 18, 3, 5);
  // tan cargo pants
  c.fillStyle = TAN;
  c.fillRect(x + 4, top + 25, 16, 6);
  const a = jumping ? 0 : frame % 2;
  if (jumping) {
    c.fillRect(x + 4, top + 31, 7, 8);
    c.fillRect(x + 13, top + 31, 7, 8);
  } else {
    c.fillRect(x + 4, top + 31, 7, a ? 13 : 10);
    c.fillRect(x + 13, top + 31, 7, a ? 10 : 13);
  }
  c.fillStyle = "#a88f62"; // cargo pockets
  c.fillRect(x + 4, top + 32, 3, 4);
  c.fillRect(x + 17, top + 32, 3, 4);
  // shoes
  c.fillStyle = INK;
  if (jumping) {
    c.fillRect(x + 4, top + 39, 8, 3);
    c.fillRect(x + 13, top + 39, 8, 3);
  } else {
    c.fillRect(x + 4, top + (a ? 44 : 41), 9, 3);
    c.fillRect(x + 13, top + (a ? 41 : 44), 9, 3);
  }
}

function drawHouse(c: CanvasRenderingContext2D, h: House) {
  const base = GROUND;
  const wallTop = base - h.h;
  c.fillStyle = INK;
  c.strokeStyle = INK;
  c.lineWidth = 2;
  c.strokeRect(h.x, wallTop, h.w, h.h);
  // roof
  c.beginPath();
  c.moveTo(h.x - 4, wallTop);
  c.lineTo(h.x + h.w / 2, wallTop - (h.kind === 1 ? 8 : 14));
  c.lineTo(h.x + h.w + 4, wallTop);
  c.closePath();
  c.fill();
  if (h.kind === 2) c.fillRect(h.x + h.w - 9, wallTop - 16, 5, 12); // chimney
  // door & window
  c.fillRect(h.x + h.w / 2 - 3, base - 10, 6, 10);
  c.strokeRect(h.x + 4, wallTop + 5, 6, 6);
  if (h.w > 30) c.strokeRect(h.x + h.w - 10, wallTop + 5, 6, 6);
}

export function TracyRunDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const jumpRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let cancelled = false;
    const start = () => {
      const cv = canvasRef.current;
      if (!cv) {
        raf = requestAnimationFrame(start);
        return;
      }
      const c = cv.getContext("2d")!;
      let best = Number(localStorage.getItem("tracy-run-hi") || 0);
      let state: "ready" | "run" | "over" = "ready";
      let y = GROUND, vy = 0, speed = 6, score = 0, frame = 0, tick = 0, ground = 0;
      let houses: House[] = [];
      let nextGap = 60;
      let jumped = 0;
      let bubble: { text: string; until: number } | null = null;
      const clouds = [{ x: 120, y: 30 }, { x: 420, y: 55 }];
      const reset = () => {
        y = GROUND; vy = 0; speed = 6; score = 0; houses = []; nextGap = 60; state = "run";
        jumped = 0; bubble = null;
      };
      jumpRef.current = () => {
        if (state !== "run") return reset();
        if (y >= GROUND) vy = -11.5;
      };
      const loop = () => {
        if (cancelled) return;
        if (state === "run") {
          tick++;
          if (tick % 6 === 0) frame++;
          vy += 0.6;
          y = Math.min(GROUND, y + vy);
          if (y >= GROUND) vy = 0;
          speed = Math.min(14, 6 + score / 500);
          score += speed / 12;
          ground = (ground + speed) % 24;
          for (const h of houses) h.x -= speed;
          houses = houses.filter((h) => h.x + h.w > -10);
          for (const h of houses) {
            if (!h.counted && h.x + h.w < 40) {
              h.counted = true;
              jumped++;
              if (jumped % 10 === 0) bubble = { text: TAX_QUOTES[Math.floor(Math.random() * TAX_QUOTES.length)]!, until: tick + 170 };
            }
          }
          if (--nextGap <= 0) {
            const kind = Math.floor(Math.random() * 3);
            houses.push({ x: W + 10, w: kind === 1 ? 40 : 24 + Math.random() * 10, h: kind === 1 ? 18 : 22 + Math.random() * 10, kind });
            nextGap = 45 + Math.random() * 60 - speed * 1.5;
            if (nextGap < 30) nextGap = 30;
          }
          for (const cl of clouds) { cl.x -= speed * 0.2; if (cl.x < -50) cl.x = W + Math.random() * 100; }
          const tx = 40 + 5, tw = 14, ty = y - 42;
          for (const h of houses) {
            if (tx < h.x + h.w && tx + tw > h.x && y - 2 > GROUND - h.h) {
              state = "over";
              if (score > best) { best = Math.floor(score); localStorage.setItem("tracy-run-hi", String(best)); }
            }
          }
          void ty;
        }
        // draw
        c.fillStyle = "#f7f7f7";
        c.fillRect(0, 0, W, H);
        c.strokeStyle = "#c9c9c9"; c.lineWidth = 2;
        for (const cl of clouds) {
          c.beginPath(); c.moveTo(cl.x, cl.y + 8); c.lineTo(cl.x + 40, cl.y + 8);
          c.arc(cl.x + 28, cl.y + 4, 6, 0, Math.PI, true); c.arc(cl.x + 15, cl.y + 4, 8, 0, Math.PI, true); c.stroke();
        }
        c.fillStyle = INK;
        c.fillRect(0, GROUND, W, 1);
        for (let gx = -ground; gx < W; gx += 24) c.fillRect(gx + 5, GROUND + 5, 3, 1);
        for (const h of houses) drawHouse(c, h);
        drawTracy(c, 40, y, frame, y < GROUND, state === "over");
        if (bubble && tick < bubble.until) {
          const t = bubble.text;
          c.font = "bold 11px 'JetBrains Mono', monospace";
          const bw = c.measureText(t).width + 12;
          const bx = 16, by = y - 44 - 32;
          c.fillStyle = "#ffffff";
          c.fillRect(bx, by, bw, 18);
          c.strokeStyle = INK;
          c.lineWidth = 2;
          c.strokeRect(bx, by, bw, 18);
          c.fillStyle = INK;
          c.beginPath();
          c.moveTo(bx + 14, by + 17);
          c.lineTo(bx + 22, by + 17);
          c.lineTo(bx + 22, by + 25);
          c.closePath();
          c.fill();
          c.textAlign = "left";
          c.fillText(t, bx + 6, by + 13);
          c.textAlign = "right";
        }
        c.font = "bold 14px 'JetBrains Mono', monospace";
        c.textAlign = "right";
        const s = String(Math.floor(score)).padStart(5, "0");
        const flash = state === "run" && Math.floor(score) % 100 < 8 && score > 50 && tick % 10 < 5;
        if (!flash) c.fillText(`HI ${String(best).padStart(5, "0")}  ${s}`, W - 10, 20);
        c.textAlign = "center";
        if (state === "ready") c.fillText("TRACY RUN — press Space or tap to start", W / 2, 80);
        if (state === "over") {
          c.font = "bold 20px 'JetBrains Mono', monospace";
          c.fillText("G A M E   O V E R", W / 2, 70);
          c.font = "12px 'JetBrains Mono', monospace";
          c.fillText("Space or tap to run again", W / 2, 92);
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
        <DialogHeader>
          <DialogTitle className="font-mono">Tracy Run</DialogTitle>
        </DialogHeader>
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={(e) => { e.preventDefault(); jumpRef.current(); }}
          className="w-full touch-none select-none rounded border border-border"
          style={{ imageRendering: "pixelated" }}
          aria-label="Tracy Run game — tap or press Space to jump"
        />
      </DialogContent>
    </Dialog>
  );
}
