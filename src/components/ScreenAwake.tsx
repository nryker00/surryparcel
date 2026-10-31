import { Sun, SunDim } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useScreenAwake } from "@/hooks/use-screen-awake";

export function ScreenAwake() {
  const { enabled, active, supported, failed, toggle } = useScreenAwake();
  if (!supported) return null;
  const label = failed ? "Screen awake unavailable — tap to turn off" : enabled ? (active ? "Keep screen awake: on" : "Keep screen awake: paused") : "Keep screen awake: off";
  return <Button variant="ghost" size="icon" aria-label={label} title={label} aria-pressed={enabled} onClick={toggle}
    className={active ? "shrink-0 bg-ink-foreground/15 text-ink-foreground" : "shrink-0 text-ink-foreground/75 hover:bg-ink-foreground/15 hover:text-ink-foreground"}>
    {active ? <Sun className="h-4 w-4" /> : <SunDim className="h-4 w-4" />}
  </Button>;
}