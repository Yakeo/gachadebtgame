"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { initialState, type GameState, type Player, type PullResult } from "@/lib/game-data";
import type { MaintenanceInfo } from "@/lib/maintenance";
import { parseBattleMove, replayBattle, simulateBattleMove, type BattleJournal } from "@/lib/battle-session";
import { battleJournalKey, emptyJournal, parseJournal } from "@/lib/battle-journal";
import { HttpError, postJson } from "@/lib/http-client";
import { makePendingRequest, parsePendingRequest, pendingRequestKey, type PendingRequest } from "@/lib/pending-request";
export type GameResult = { state: GameState; player: Player; message: string; pulls?: PullResult[] };
export type Action = (action: string, args?: Record<string, unknown>, quiet?: boolean, presentationDelayMs?: number) => Promise<GameResult | null>;
type GameContextType = { state: GameState; player: Player | null; busy: boolean; loading: boolean; error: boolean; googleEnabled: boolean; maintenance: MaintenanceInfo | null; setMaintenance: (info: MaintenanceInfo | null) => void; action: Action; notify: (text: string, type?: "success" | "error") => void; toast: { text: string; type: "success" | "error" } | null; dismissToast: () => void; setAccount: (player: Player, state: GameState) => void; clearSession: () => void; setGoogleEnabled: (enabled: boolean) => void; sound: boolean; setSound: (sound: boolean) => void; reducedMotion: boolean; setReducedMotion: (value: boolean) => void; };
const Context = createContext<GameContextType | null>(null);
export function useGame() { const value = useContext(Context); if (!value) throw new Error("Game context missing"); return value; }
export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>(initialState);
  const [player, setPlayer] = useState<Player | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [sound, setSoundState] = useState(false);
  const [reducedMotion, setReducedState] = useState(false);
  // Non-null only while the doors are shut. Set by the poll below, which is
  // what evicts a player who was mid-battle when a patch went out.
  const [maintenance, setMaintenance] = useState<MaintenanceInfo | null>(null);
  const mutex = useRef(false);
  const booted = useRef(false);
  const notify = useCallback((text: string, type: "success" | "error" = "success") => setToast({ text, type }), []);
  const stateRef = useRef(state);
  const playerRef = useRef(player);
  const journalRef = useRef<BattleJournal | null>(null);
  const pendingRef = useRef<PendingRequest | null>(null);
  const clearPending = useCallback((playerId: string) => {
    pendingRef.current = null;
    try { localStorage.removeItem(pendingRequestKey(playerId)); } catch {}
  }, []);
  const maintenanceRef = useRef(maintenance);
  maintenanceRef.current = maintenance;
  const storeJournal = useCallback((p: Player, journal: BattleJournal) => {
    try { localStorage.setItem(battleJournalKey(p.id, journal.sessionId), JSON.stringify(journal)); }
    catch { notify("Browser storage is unavailable. Keep this tab open until your battle results are saved.", "error"); }
  }, [notify]);
  const setAccount = useCallback((p: Player, saved: GameState) => {
    let next = saved;
    if (playerRef.current?.id !== p.id) pendingRef.current = null;
    try {
      if (!pendingRef.current) {
        const text = localStorage.getItem(pendingRequestKey(p.id));
        if (text) pendingRef.current = parsePendingRequest(text);
      }
    } catch { clearPending(p.id); }
    const pending = pendingRef.current;
    if (pending && (saved.saveMeta?.receipt?.id === pending.input.requestId || pending.input.expectedRevision < (saved.saveMeta?.revision ?? 0))) clearPending(p.id);
    if (saved.lastBattleReceipt) {
      try { localStorage.removeItem(battleJournalKey(p.id, saved.lastBattleReceipt.sessionId)); } catch {}
    }
    const session = saved.battle?.session;
    if (session) {
      let journal = playerRef.current?.id === p.id && journalRef.current?.sessionId === session.id ? journalRef.current : null;
      try {
        if (!journal) {
          const text = localStorage.getItem(battleJournalKey(p.id, session.id));
          journal = text ? parseJournal(text, saved) : emptyJournal(saved);
        }
        if (journal) next = replayBattle(saved, journal);
      } catch {
        journal = emptyJournal(saved);
        notify("The local battle log could not be recovered. Resuming the server checkpoint; your account rewards are safe.", "error");
        if (journal) storeJournal(p, journal);
      }
      journalRef.current = journal;
    } else journalRef.current = null;
    playerRef.current = p; stateRef.current = next;
    setPlayer(p); setState(next); setError(false); setLoading(false);
  }, [notify, storeJournal, clearPending]);
  const clearSession = useCallback(() => {
    playerRef.current = null; journalRef.current = null; pendingRef.current = null;
    const fresh = initialState(); stateRef.current = fresh;
    setPlayer(null); setState(fresh); setError(false); setLoading(false);
  }, []);
  const action: Action = useCallback(async (actionName, args = {}, quiet = false, presentationDelayMs = 0) => {
    if (mutex.current) return null;
    mutex.current = true; setBusy(true);
    try {
      const current = stateRef.current;
      const p = playerRef.current;
      const journal = journalRef.current;
      if (actionName === "act" && current.battle?.session && p && journal) {
        if (maintenanceRef.current) throw new Error("The game is under maintenance. Your battle log is kept on this device.");
        const move = parseBattleMove(args);
        const result = simulateBattleMove(current, move, journal.moves.length);
        const nextJournal = { ...journal, moves: [...journal.moves, move] };
        journalRef.current = nextJournal;
        storeJournal(p, nextJournal);
        stateRef.current = result.state;
        // Present HP and damage together at weapon contact, without any RPC.
        if (presentationDelayMs > 0) await new Promise(resolve => setTimeout(resolve, Math.min(1000, presentationDelayMs)));
        setState(result.state);
        return { ...result, player: p } as GameResult;
      }
      const settling = (actionName === "finishStage" || actionName === "retreat") && current.battle?.session && journal;
      const input = settling ? { action: "settleBattle", sessionId: journal.sessionId, version: journal.version, moves: journal.moves, outcome: actionName } : { ...args, action: actionName };
      let request: Record<string, unknown> = input;
      if (p && actionName !== "init") {
        const command = JSON.stringify(input);
        if (pendingRef.current && pendingRef.current.command !== command) throw new Error("Your previous save needs confirmation. Retry the same action, or reload to check your saved progress before doing something else.");
        const pending = pendingRef.current ?? makePendingRequest(input, current);
        pendingRef.current = pending;
        try { localStorage.setItem(pendingRequestKey(p.id), JSON.stringify(pending)); }
        catch { notify("Save recovery storage is unavailable. Keep this tab open until your request is confirmed.", "error"); }
        request = pending.input;
      }
      const result = await postJson<GameResult>("/api/game", request);
      if (p) clearPending(p.id);
      if (settling && p) {
        // Remove only after an acknowledged, atomic settlement. A lost response
        // leaves the transcript retryable; the server receipt prevents payouts twice.
        try { localStorage.removeItem(battleJournalKey(p.id, journal.sessionId)); } catch {}
        journalRef.current = null;
      }
      setAccount(result.player, result.state);
      if (!quiet && result.message) notify(result.message);
      return result as GameResult;
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.maintenance) {
          const status = await fetch("/api/status", { cache: "no-store" }).then(r => r.json()).catch(() => null);
          if (status?.active) setMaintenance(status);
        }
        // Definite validation/conflict rejections did not apply this request.
        // Network errors/5xx/429 keep its ID so a manual retry cannot spend twice.
        if ([400, 401, 409, 413].includes(e.status) && playerRef.current) clearPending(playerRef.current.id);
      }
      notify(e instanceof Error ? e.message : "Connection lost. Please try again.", "error");
      if (actionName === "init") setError(true);
      return null;
    } finally { mutex.current = false; setBusy(false); }
  }, [notify, setAccount, storeJournal, clearPending]);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    try { setSoundState(localStorage.getItem("gd-sound") === "true"); setReducedState(localStorage.getItem("gd-motion") === "true"); } catch {}
  }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), 5500); return () => clearTimeout(timer); }, [toast]);
  /**
   * The door check.
   *
   * A player with the game already open must be evicted, not left to finish the
   * battle they are in while the database is being patched. Every 15 seconds -
   * and immediately whenever the tab comes back into focus - the client asks
   * /api/status. A maintenance answer replaces the whole screen with Penelope.
   * Once maintenance is on it is not cleared by a later poll: reopening the game
   * means a reload, which is the point of a restart.
   */
  useEffect(() => {
    let stop = false, checking = false, checkedAt = 0;
    const check = async () => {
      if (stop || checking || document.visibilityState === "hidden" || Date.now() - checkedAt < 3000) return;
      checking = true; checkedAt = Date.now();
      try {
        const response = await fetch("/api/status", { cache: "no-store" });
        if (!response.ok && response.status !== 503) return;
        const status = await response.json() as MaintenanceInfo;
        if (!stop && status.active) setMaintenance(status);
      } catch { /* Local turns can continue offline; settlement still needs the server. */ }
      finally { checking = false; }
    };
    void check();
    const timer = setInterval(check, 15000);
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => { stop = true; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onVisible); };
  }, []);
  useEffect(() => { document.documentElement.classList.toggle("reduce-motion", reducedMotion); }, [reducedMotion]);
  const setSound = (v: boolean) => { setSoundState(v); try { localStorage.setItem("gd-sound", String(v)); } catch {} };
  const setReducedMotion = (v: boolean) => { setReducedState(v); try { localStorage.setItem("gd-motion", String(v)); } catch {} };
  useEffect(() => {
    if (!sound) return;
    let context: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let note = 0;
    const notes = [261.63, 329.63, 392, 493.88, 440, 392, 329.63, 293.66];
    const play = () => {
      if (!context || context.state !== "running") return;
      const oscillator = context.createOscillator(); const gain = context.createGain();
      oscillator.type = "sine"; oscillator.frequency.value = notes[note++ % notes.length];
      gain.gain.setValueAtTime(0, context.currentTime); gain.gain.linearRampToValueAtTime(.022, context.currentTime + .12); gain.gain.exponentialRampToValueAtTime(.001, context.currentTime + 1.7);
      oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + 1.8);
    };
    const start = () => { if (context) { void context.resume(); return; } try { context = new AudioContext(); void context.resume(); play(); timer = setInterval(play, 780); } catch {} };
    start(); document.addEventListener("pointerdown", start);
    return () => { document.removeEventListener("pointerdown", start); if (timer) clearInterval(timer); void context?.close(); };
  }, [sound]);
  return <Context.Provider value={{ state, player, busy, loading, error, googleEnabled, maintenance, setMaintenance, action, notify, toast, dismissToast: () => setToast(null), setAccount, clearSession, setGoogleEnabled, sound, setSound, reducedMotion, setReducedMotion }}>{children}{toast && <div className={`toast ${toast.type}`} role="status"><span className="toast-icon">{toast.type === "success" ? "✓" : "!"}</span><p>{toast.text}</p><button aria-label="Dismiss notification" onClick={() => setToast(null)}>×</button></div>}</Context.Provider>;
}
