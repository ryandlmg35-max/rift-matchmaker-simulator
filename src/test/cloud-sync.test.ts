import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  upsert: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({
    upsert: api.upsert,
    select: () => ({ eq: api.read }),
    delete: () => ({ eq: () => ({ in: api.remove }) }),
  }) },
}));
import { decodeSave, encodeSave, installSaveStorage } from "@/lib/cloud/storage";
import { flushSync, startSync, stopSync, subscribeSync } from "@/lib/cloud/sync";

describe("salvamento na nuvem independente da cota local", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    api.upsert.mockReset().mockResolvedValue({ error: null });
    api.read.mockReset().mockResolvedValue({ data: [], error: null });
    api.remove.mockReset().mockResolvedValue({ error: null });
    installSaveStorage();
  });
  afterEach(async () => {
    api.upsert.mockResolvedValue({ error: null });
    api.remove.mockResolvedValue({ error: null });
    await stopSync();
    vi.useRealTimers();
  });

  it("compacta um save acima de 5 MB sem perder os dados e mantém saves antigos legíveis", () => {
    const original = JSON.stringify({ matches: "resultado ".repeat(600000) });
    expect(original.length).toBeGreaterThan(5 * 1024 * 1024);
    const encoded = encodeSave(original);
    expect(encoded.length).toBeLessThan(1024 * 1024);
    expect(decodeSave(encoded)).toBe(original);
    expect(decodeSave('{"legacy":true}')).toBe('{"legacy":true}');
    localStorage.setItem("lol-esports-sim:v2", '{"cash":12345}');
    expect(localStorage.getItem("lol-esports-sim:v2")).toBe('{"cash":12345}');
  }, 20000);

  it("envia a alteração e confirma a nuvem mesmo quando setItem excede a cota de 5 MB", async () => {
    await startSync("owner-a");
    // jsdom implements the same localStorage quota; unrelated data cannot be compressed.
    localStorage.setItem("unrelated", "x".repeat(4999900));
    const value = JSON.stringify({ cash: 123456, data: Array.from({ length: 1000 }, (_, i) => `player-${i}`).join("|") });
    expect(() => localStorage.setItem("lol-esports-sim:v2", value)).toThrow();
    await flushSync();
    expect(api.upsert).toHaveBeenCalledWith([expect.objectContaining({ user_id: "owner-a", key: "lol-esports-sim:v2", data: value })]);
    let status = "";
    const unsubscribe = subscribeSync((next) => { status = next; });
    expect(status).toBe("saved");
    unsubscribe();
  });

  it("retém a alteração em falha e só confirma após uma repetição bem-sucedida", async () => {
    await startSync("owner-a");
    api.upsert.mockResolvedValueOnce({ error: { message: "offline" } });
    localStorage.setItem("lol-esports-sim:v2", '{"cash":987654}');
    let status = "";
    const unsubscribe = subscribeSync((next) => { status = next; });
    await flushSync();
    expect(status).toBe("error");
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.upsert).toHaveBeenCalledTimes(2);
    expect(status).toBe("saved");
    unsubscribe();
  });

  it("não descarta alterações realizadas durante um envio em andamento", async () => {
    await startSync("owner-a");
    let complete: ((value: { error: null }) => void) | undefined;
    api.upsert.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
    localStorage.setItem("lol-esports-sim:v2", '{"cash":1}');
    const first = flushSync();
    localStorage.setItem("lol-esports-sim:v2", '{"cash":2}');
    if (!complete) throw new Error("request did not start");
    complete({ error: null });
    await first;
    await flushSync();
    expect(api.upsert).toHaveBeenLastCalledWith([expect.objectContaining({ data: '{"cash":2}' })]);
  });

  it("mantém a exclusão pendente quando a nuvem falha", async () => {
    await startSync("owner-a");
    api.remove.mockResolvedValueOnce({ error: { message: "offline" } });
    localStorage.removeItem("lol-esports-sim:v2");
    await flushSync();
    await flushSync();
    expect(api.remove).toHaveBeenCalledTimes(2);
  });
});