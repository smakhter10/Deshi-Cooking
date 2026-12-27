import type { Peer, DataConnection, PeerOptions } from "peerjs";
import type { FurnitureCarry, RunState } from "./core/run";
import type { PlayerInput } from "./core/types";

export const APRONS = ["classic","indigo","leaf","marigold"] as const;
type Apron = typeof APRONS[number];
export interface SeatMember {
  id: string;
  apron: Apron;
}
type ScreenState = "intro" | "game" | "shop" | "results" | "pause" | "upgrades";
export interface OnlineFrame {
  state: RunState;
  revision: number;
  screen: ScreenState;
  arranging: boolean;
  carry: FurnitureCarry | null;
}
interface Callbacks {
  changed(): void;
  frame(frame: OnlineFrame): void;
  ended(message: string): void;
  departed(id: string): void;
}

const ROOM_PREFIX = "deshi-tong-";
const MAX_CHEFS = 4;
const validApron = (apron: unknown): apron is Apron => APRONS.some(color => color === apron);
const clamp = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.max(-1,Math.min(1,value)) : 0;

function options(): PeerOptions {
  const host = import.meta.env.VITE_PEER_HOST;
  return host ? {
    host,
    port: Number(import.meta.env.VITE_PEER_PORT) || 443,
    path: import.meta.env.VITE_PEER_PATH || "/",
    secure: import.meta.env.VITE_PEER_SECURE !== "false",
  } : {};
}

export function normalizeRoom(value: string): string {
  if (value.includes("://")) {
    try {
      value = new URL(value).searchParams.get("room") ?? "";
    } catch {
      return "";
    }
  }
  return value.trim().toLowerCase();
}

export function createOnline(apron: Apron, callbacks: Callbacks) {
  let peer: Peer | undefined;
  let hostConnection: DataConnection | undefined;
  let room = "";
  let localId = "";
  let hosting = false;
  let launched = false;
  let status = "";
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let roster: SeatMember[] = [];
  let lastFrame = 0;
  let connectionAttempt = 0;
  const clients = new Map<DataConnection, string>();
  const controls = new Map<string, { input: PlayerInput; at: number }>();

  function changed(message?: string): void {
    if (message !== undefined) status = message;
    callbacks.changed();
  }

  function clearWatchdog(): void {
    clearTimeout(timeout);
    timeout = undefined;
  }

  function stop(): void {
    connectionAttempt++;
    clearWatchdog();
    const old = peer;
    peer = undefined;
    hostConnection = undefined;
    room = localId = status = "";
    roster = [];
    clients.clear();
    controls.clear();
    hosting = launched = false;
    lastFrame = 0;
    old?.destroy();
  }

  function fail(message: string): void {
    const inRun = launched;
    stop();
    if (inRun) callbacks.ended(message);
    changed(message);
  }

  function listClients(): void {
    changed();
    for (const [client,id] of clients) {
      if (client.open) client.send({ kind: "roster", roster, id });
    }
  }

  function receive(client: DataConnection, id: string, packet: unknown): void {
    if (!packet || typeof packet !== "object" || !("kind" in packet)) return;
    if (packet.kind === "apron" && !launched && "value" in packet && validApron(packet.value)) {
      const member = roster.find(member => member.id === id);
      if (member) member.apron = packet.value;
      listClients();
    } else if (packet.kind === "input" && launched && clients.has(client) && "input" in packet) {
      const next = packet.input as Partial<PlayerInput> | null;
      if (!next || typeof next !== "object") return;
      const before = controls.get(id)?.input;
      controls.set(id, { at: performance.now(), input: {
        playerId: id, moveX: clamp(next.moveX), moveY: clamp(next.moveY),
        pickUpHeld: next.pickUpHeld === true, pickUp: next.pickUp === true || before?.pickUp === true,
        interact: next.interact === true || before?.interact === true,
        confirm: false, load: false, drop: false, unload: false,
      } });
    }
  }

  function accept(client: DataConnection, server: Peer): void {
    if (launched || clients.size >= MAX_CHEFS - 1) {
      client.once("open", () => {
        client.send({ kind: "unavailable" });
        setTimeout(() => client.close(), 250);
      });
      return;
    }
    let authenticated = false;
    client.on("data", packet => {
      if (peer !== server || !client.open) return;
      const existing = clients.get(client);
      if (existing) return receive(client, existing, packet);
      if (authenticated || launched || clients.size >= MAX_CHEFS - 1 || !packet || typeof packet !== "object"
        || !("kind" in packet) || packet.kind !== "hello" || !("value" in packet) || !validApron(packet.value)) return;
      authenticated = true;
      const id = [2,3,4].map(index => "player-"+index).find(key => !roster.some(member => member.id === key))!;
      roster.push({ id, apron: packet.value });
      clients.set(client,id);
      listClients();
    });
    const forget = () => {
      const id = clients.get(client);
      if (peer !== server || !id) return;
      clients.delete(client);
      controls.delete(id);
      if (launched) callbacks.departed(id);
      else {
        roster = roster.filter(member => member.id !== id);
        listClients();
      }
    };
    client.on("close", forget);
    client.on("error", forget);
  }

  async function host(): Promise<void> {
    stop();
    hosting = true;
    room = [...crypto.getRandomValues(new Uint8Array(5))].map(byte => (byte % 32).toString(32)).join("");
    localId = "player-1";
    roster = [{ id: localId, apron }];
    const attempt = connectionAttempt;
    changed("Connecting to the lobby…");
    const library = await import("peerjs").catch(() => null);
    if (attempt !== connectionAttempt) return;
    if (!library) return fail("Could not connect to the online lobby.");
    const server = new library.Peer(ROOM_PREFIX + room, options());
    peer = server;
    server.on("open", () => {
      if (peer !== server) return;
      clearWatchdog();
      changed("Invite friends or start the run.");
    });
    server.on("connection", client => accept(client,server));
    server.on("error", error => {
      if (peer === server && (error.type !== "peer-unavailable")) fail("Could not connect to the online lobby.");
    });
    timeout = setTimeout(() => { if (peer === server) fail("Could not connect to the online lobby."); }, 15000);
  }

  async function join(value: string): Promise<void> {
    const code = normalizeRoom(value);
    if (!/^[0-9a-v]{5}$/.test(code)) {
      changed("Enter a valid room code or invite link.");
      return;
    }
    stop();
    room = code;
    const attempt = connectionAttempt;
    changed("Connecting to the lobby…");
    const library = await import("peerjs").catch(() => null);
    if (attempt !== connectionAttempt) return;
    if (!library) return fail("Could not join that online room.");
    const client = new library.Peer(options());
    peer = client;
    client.on("open", () => {
      if (peer !== client) return;
      const connection = client.connect(ROOM_PREFIX + code, { serialization: "json", reliable: true });
      hostConnection = connection;
      connection.once("open", () => connection.send({ kind: "hello", value: apron }));
      connection.on("data", packet => {
        if (peer !== client || !packet || typeof packet !== "object" || !("kind" in packet)) return;
        if (packet.kind === "roster" && "id" in packet && typeof packet.id === "string" && "roster" in packet && Array.isArray(packet.roster)) {
          localId = packet.id;
          roster = packet.roster;
          clearWatchdog();
          changed("Waiting for the host to start.");
        } else if (packet.kind === "frame" && localId && "frame" in packet && packet.frame && typeof packet.frame === "object") {
          launched = true;
          callbacks.frame(packet.frame as OnlineFrame);
        } else if (packet.kind === "unavailable") fail("The room is full or has already started.");
      });
      connection.on("close", () => { if (peer === client) fail("The host left the game."); });
      connection.on("error", () => { if (peer === client) fail("The connection to the host was lost."); });
    });
    client.on("error", () => { if (peer === client) fail("Could not join that online room."); });
    timeout = setTimeout(() => { if (peer === client) fail("Could not join that online room."); }, 15000);
  }

  return {
    get room() { return room; },
    get roster() { return roster; },
    get status() { return status; },
    get localId() { return localId; },
    get hosting() { return hosting; },
    get launched() { return launched; },
    get ready() { return !!(hosting && peer?.open); },
    get apron() { return apron; },
    host, join, stop,
    start(): boolean {
      if (launched || !hosting || !peer?.open) return false;
      launched = true;
      return true;
    },
    color(value: string): void {
      if (!validApron(value) || launched) return;
      apron = value;
      if (hosting) {
        const local = roster.find(member => member.id === localId);
        if (local) local.apron = value;
        listClients();
      } else if (hostConnection?.open) {
        hostConnection.send({ kind: "apron", value });
      }
      changed();
    },
    remoteInputs(now: number): PlayerInput[] {
      const inputs: PlayerInput[] = [];
      for (const {input,at} of controls.values()) {
        if (now - at > 500) continue;
        inputs.push({ ...input });
        input.interact = input.pickUp = false;
      }
      return inputs;
    },
    sendInput(input: PlayerInput): void {
      if (hostConnection?.open) hostConnection.send({ kind: "input", input });
    },
    broadcast(frame: OnlineFrame, now: number): void {
      if (!hosting || !launched || now - lastFrame < 66) return;
      lastFrame = now;
      for (const client of clients.keys()) {
        if (client.open && client.dataChannel.bufferedAmount < 100000) client.send({ kind: "frame", frame });
      }
    },
  };
}

export type OnlineRoom = ReturnType<typeof createOnline>;
