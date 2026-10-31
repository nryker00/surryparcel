import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useScreenAwake } from "./use-screen-awake";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("screen awake", () => {
  it("requests only after enabling, reacquires on return, and releases when disabled", async () => {
    let visible = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visible as DocumentVisibilityState);
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockImplementation(async () => {
      const lock = new EventTarget() as EventTarget & { released: boolean; release: () => Promise<void> };
      lock.released = false;
      lock.release = async () => { release(); lock.released = true; lock.dispatchEvent(new Event("release")); };
      return lock;
    });
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
    const { result } = renderHook(() => useScreenAwake());
    expect(request).not.toHaveBeenCalled();
    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.active).toBe(true));
    expect(request).toHaveBeenCalledWith("screen");
    visible = "hidden";
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(release).toHaveBeenCalledTimes(1);
    visible = "visible";
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.active).toBe(true));
    act(() => result.current.toggle());
    expect(result.current.active).toBe(false);
    expect(release).toHaveBeenCalledTimes(2);
  });
  it("reports rejection without pretending the display is held awake", async () => {
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: vi.fn().mockRejectedValue(new Error("Battery policy")) } });
    const { result } = renderHook(() => useScreenAwake());
    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.active).toBe(false);
  });
});