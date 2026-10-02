import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { purgeExpiredPhotoFiles } from "@/lib/retention";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    void purgeExpiredPhotoFiles(data.user.id).catch(() => {});
    return { user: data.user };
  },
  component: () => <Outlet />,
});
