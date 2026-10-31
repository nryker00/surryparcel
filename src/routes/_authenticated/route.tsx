import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { purgeExpiredPhotoFiles } from "@/lib/retention";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      // Preserve only known shortcut destinations, never arbitrary redirects.
      const action = new URLSearchParams(location.searchStr).get("action");
      if (location.pathname === "/notes") sessionStorage.setItem("field-launch", "notes");
      else if (action === "locate" || action === "search") sessionStorage.setItem("field-launch", action);
      throw redirect({ to: "/auth" });
    }
    void purgeExpiredPhotoFiles(data.user.id).catch(() => {});
    return { user: data.user };
  },
  component: () => <Outlet />,
});
