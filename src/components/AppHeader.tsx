import { Link, useNavigate } from "@tanstack/react-router";
import { ClipboardCheck, History, LogOut, Map as MapIcon, NotebookPen } from "lucide-react";
import surrySeal from "@/assets/surry-seal.png";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SyncStatus } from "@/components/SyncStatus";
import { ScreenAwake } from "@/components/ScreenAwake";

export function AppHeader() {
  const navigate = useNavigate();
  const tab =
    "inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-semibold text-ink-foreground/75 transition-colors hover:text-ink-foreground sm:px-3";
  return (
    <header className="z-[1000] flex h-14 shrink-0 items-center justify-between gap-2 bg-ink px-3 text-ink-foreground sm:px-5">
      <div className="flex min-w-0 items-center gap-2 font-display text-xs font-extrabold sm:text-base">
        <img
          src={surrySeal}
          alt="Seal of Surry County, North Carolina"
          className="h-7 w-7 shrink-0 rounded-full bg-card object-contain"
        />
        <Link to="/" className="min-w-0">Surry County Tax Office</Link>
      </div>
      <nav className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <SyncStatus />
        <ScreenAwake />
        <Link to="/map" aria-label="Map" title="Map" className={tab} activeProps={{ className: "bg-ink-foreground/15 !text-ink-foreground" }}>
          <MapIcon className="h-4 w-4" /> <span className="hidden sm:inline">Map</span>
        </Link>
        <Link to="/reval" aria-label="Reval" title="Reval" className={tab} activeProps={{ className: "bg-ink-foreground/15 !text-ink-foreground" }}>
          <ClipboardCheck className="h-4 w-4" /> <span className="hidden sm:inline">Reval</span>
        </Link>
        <Link to="/notes" aria-label="Notes" title="Notes" className={tab} activeProps={{ className: "bg-ink-foreground/15 !text-ink-foreground" }}>
          <NotebookPen className="h-4 w-4" /> <span className="hidden sm:inline">Notes</span>
        </Link>
        <Link to="/history" aria-label="History" title="History" className={tab} activeProps={{ className: "bg-ink-foreground/15 !text-ink-foreground" }}>
          <History className="h-4 w-4" /> <span className="hidden sm:inline">History</span>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Sign out"
          className="text-ink-foreground/75 hover:bg-ink-foreground/15 hover:text-ink-foreground"
          onClick={async () => {
            await supabase.auth.signOut();
            navigate({ to: "/auth" });
          }}
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </nav>
    </header>
  );
}
