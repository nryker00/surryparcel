import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { EditNote } from "./EditNote";

const api = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => api } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

it("edits the existing note body and tags without replacing its creation time", async () => {
  api.update.mockReturnValue(api);
  api.eq.mockReturnValue(api);
  api.select.mockReturnValue(api);
  api.single.mockResolvedValue({ data: { id: "saved-note" }, error: null });
  render(<QueryClientProvider client={new QueryClient()}><EditNote note={{
    id: "saved-note", parcel_id: "498900549968", parcel_owner: null, parcel_address: null,
    lat: null, lng: null, body: "Original", tags: [],
    created_at: "2026-10-06T12:00:00Z", updated_at: "2026-10-06T12:00:00Z",
  }} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Edit note" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Note text" }), { target: { value: "  Revised  " } });
  fireEvent.click(screen.getByRole("button", { name: "Visited" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(api.single).toHaveBeenCalled());
  expect(api.update).toHaveBeenCalledWith({ body: "Revised", tags: ["Visited"] });
  expect(api.eq).toHaveBeenCalledWith("id", "saved-note");
});