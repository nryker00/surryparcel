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

it("uploads buffered PDF bytes with the annotated-card caption", async () => {
  const file = pdf();
  expect(await attachParcelPdf(file, "498900549968")).toBe("uploaded");
  const call = api.upload.mock.calls[0];
  if (!call) throw new Error("Expected a PDF upload");
  const [path, blob, options] = call;
  expect(path).toMatch(/^owner\/498900549968\/.*\.pdf$/);
  expect(blob).toBeInstanceOf(Blob);
  expect(blob).not.toBe(file);
  expect(blob.size).toBe(18);
  expect(options.contentType).toBe("application/pdf");
  expect(api.insert).toHaveBeenCalledWith(expect.objectContaining({ parcel_id: "498900549968", caption: "Annotated record card", user_id: "owner" }));
});
it("retains buffered bytes and original owner on failed fetch", async () => {
  api.upload.mockRejectedValue(new TypeError("Failed to fetch"));
  expect(await attachParcelPdf(pdf(), "498900549968")).toBe("queued");
  const call = api.upload.mock.calls[0];
  if (!call) throw new Error("Expected an upload attempt");
  expect(api.enqueue).toHaveBeenCalledWith(expect.objectContaining({ kind: "pdf", user_id: "owner", parcel_id: "498900549968", blob: expect.any(Blob), storage_path: call[0] }));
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