import { beforeEach, expect, it, vi } from "vitest";
import { attachParcelPdf } from "./pdf-attachment";

const api = vi.hoisted(() => ({ session: vi.fn(), upload: vi.fn(), insert: vi.fn(), enqueue: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getSession: api.session }, storage: { from: () => ({ upload: api.upload }) },
  from: () => ({ insert: api.insert }),
} }));
vi.mock("@/lib/offline-queue", () => ({ enqueue: api.enqueue, isNetworkError: (e: Error) => /fetch/i.test(e.message) }));
beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  api.session.mockResolvedValue({ data: { session: { user: { id: "owner" } } }, error: null });
  api.upload.mockResolvedValue({ error: null });
  api.insert.mockResolvedValue({ error: null });
  api.enqueue.mockResolvedValue(undefined);
});
const pdf = () => ({ arrayBuffer: vi.fn().mockResolvedValue(new TextEncoder().encode("%PDF-1.4 annotated").buffer) }) as unknown as File;

it("saves buffered PDF bytes locally without waiting for a cloud upload", async () => {
  const file = pdf();
  expect(await attachParcelPdf(file, "498900549968")).toBe("queued");
  expect(api.upload).not.toHaveBeenCalled();
  expect(api.insert).not.toHaveBeenCalled();
  expect(api.enqueue).toHaveBeenCalledWith(expect.objectContaining({
    kind: "pdf", user_id: "owner", parcel_id: "498900549968", blob: expect.any(Blob),
    storage_path: expect.stringMatching(/^owner\/498900549968\/.*\.pdf$/),
  }));
  const blob = api.enqueue.mock.calls[0]?.[0].blob;
  expect(blob.size).toBe(18);
  expect(blob).not.toBe(file);
});
it("queues an offline PDF without attempting upload", async () => {
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
  expect(await attachParcelPdf(pdf(), "498900549968")).toBe("queued");
  expect(api.upload).not.toHaveBeenCalled();
});
it("explains an unreadable Drive file without trying upload", async () => {
  const file = { arrayBuffer: vi.fn().mockRejectedValue(new Error("unavailable")) } as unknown as File;
  await expect(attachParcelPdf(file, "498900549968")).rejects.toThrow("Download it to your device");
  expect(api.upload).not.toHaveBeenCalled();
  expect(api.enqueue).not.toHaveBeenCalled();
});