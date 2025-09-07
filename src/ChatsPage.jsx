// src/ChatsPage.jsx
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import "./styles/ChatsPage.css";
import PubNub from "pubnub";
import { PubNubProvider } from "pubnub-react";
import { Chat, ChannelList } from "@pubnub/react-chat-components";
import { API_BASE_URL } from "./config"; // uses your backend base URL

const DEFAULT_CHANNEL = "General";

// PubNub keys from Vite env
const PUB_KEY = import.meta.env.VITE_PUBNUB_PUBLISH_KEY;
const SUB_KEY = import.meta.env.VITE_PUBNUB_SUBSCRIBE_KEY;

if (!PUB_KEY || !SUB_KEY) {
  console.warn(
    "Missing VITE_PUBNUB_PUBLISH_KEY or VITE_PUBNUB_SUBSCRIBE_KEY. Make sure they're set."
  );
}

/* --------------------------------------------
   Helpers
--------------------------------------------- */
const getInitials = (name = "") => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  const first = parts[0][0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
};

// Canonical DM id for a pair of UUIDs
const dmIdFor = (a, b) => {
  const [x, y] = [String(a), String(b)].sort();
  return `dm:${x}__${y}`;
};

/* --------------------------------------------
   Composer (unchanged)
--------------------------------------------- */
function Composer({ onSend }) {
  const [text, setText] = useState("");
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t) return;
        onSend(t);
        setText("");
      }}
    >
      <div className="composer-avatar" aria-hidden />
      <input
        className="composer-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Type a message…"
        autoComplete="off"
      />
      <button className="composer-send" type="submit" aria-label="Send" />
    </form>
  );
}

/* --------------------------------------------
   Manual message list (strings or {text})
   - Always shows an author label
--------------------------------------------- */
function ManualMessageList({ pubnub, channel, myId, myName }) {
  const [items, setItems] = useState([]); // {tt, publisher, text}
  const scrollerRef = useRef(null);
  const [names, setNames] = useState(() => new Map([[myId, myName || myId]]));

  const pluckText = (msg) =>
    typeof msg === "string"
      ? msg
      : (msg && (msg.text ?? msg.message ?? msg.content ?? "")) || "";

  // fetch history
  useEffect(() => {
    let cancelled = false;
    async function fetchHistory() {
      try {
        const res = await pubnub.fetchMessages({
          channels: [channel],
          count: 25,
        });
        const entries = (res?.channels?.[channel] || []).map((e) => ({
          tt: e.timetoken,
          publisher: e.uuid || e.publisher,
          text: pluckText(e.message),
        }));
        if (!cancelled) setItems(entries);
      } catch (e) {
        console.warn("history fetch failed (non-fatal):", e);
        if (!cancelled) setItems([]);
      }
    }
    setItems([]);
    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [pubnub, channel]);

  // live updates
  useEffect(() => {
    const listener = {
      message: (m) => {
        if (m.channel !== channel) return;
        setItems((prev) => [
          ...prev,
          {
            tt: m.timetoken,
            publisher: m.publisher,
            text: pluckText(m.message),
          },
        ]);
      },
    };
    pubnub.addListener(listener);
    return () => pubnub.removeListener(listener);
  }, [pubnub, channel]);

  // resolve names lazily
  const resolveName = useCallback(
    async (uuid) => {
      if (!uuid || names.has(uuid)) return;
      try {
        const api = pubnub.objects || pubnub;
        if (typeof api.getUUIDMetadata === "function") {
          const r = await api.getUUIDMetadata({ uuid });
          const nm = r?.data?.name || uuid;
          setNames((m) => new Map(m).set(uuid, nm));
        } else {
          setNames((m) => new Map(m).set(uuid, uuid));
        }
      } catch {
        setNames((m) => new Map(m).set(uuid, uuid));
      }
    },
    [names, pubnub]
  );

  useEffect(() => {
    items.forEach((it) => resolveName(it.publisher));
    const el = scrollerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items, resolveName]);

  return (
    <div
      className="pn-message-list__scroller"
      ref={scrollerRef}
      style={{ overflowY: "auto", flex: 1 }}
    >
      <div className="pn-message-list" style={{ padding: "8px 0" }}>
        {items.map((m) => {
          const own = m.publisher === myId;
          const cls = `pn-msg${own ? " pn-msg--own pn-msg--right" : ""}`;
          const label = own
            ? myName || m.publisher
            : names.get(m.publisher) || m.publisher;
          return (
            <div
              className={cls}
              key={m.tt}
              style={{
                display: "flex",
                flexDirection: "column",
                margin: "6px 12px",
              }}
            >
              <div className="pn-msg__author">{label}</div>
              <div className="pn-msg__bubble">
                <div className="pn-msg__text">{m.text}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* --------------------------------------------
   Members panel (click to open a DM)
--------------------------------------------- */
function MembersPanel({ pubnub, channel, myId, onStartDM }) {
  const [ids, setIds] = useState([]); // UUIDs
  const [names, setNames] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const objects = pubnub.objects || pubnub;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        if (typeof objects.getChannelMembers !== "function") {
          if (!cancelled) {
            setIds([]);
            setNames(new Map());
          }
          return;
        }
        const res = await objects
          .getChannelMembers({
            channel,
            limit: 100,
            include: { uuidFields: true },
          })
          .catch(() => null);

        const raw = Array.isArray(res?.data) ? res.data : [];
        const base = raw
          .map((m) => {
            const u =
              typeof m?.uuid === "string"
                ? { id: m.uuid }
                : m?.uuid?.id
                ? { id: m.uuid.id, name: m.uuid.name }
                : m?.user?.id
                ? { id: m.user.id, name: m.user.name }
                : { id: m?.id || m?.uuid };
            return u;
          })
          .filter((u) => u.id);

        if (cancelled) return;

        setIds(base.map((u) => u.id));
        setNames(
          new Map(base.filter((u) => u.name).map((u) => [u.id, u.name]))
        );

        const missing = base.filter((u) => !u.name).map((u) => u.id);
        if (missing.length && typeof objects.getUUIDMetadata === "function") {
          for (const uuid of missing) {
            if (cancelled) break;
            try {
              const r = await objects.getUUIDMetadata({ uuid });
              const nm = r?.data?.name;
              if (nm && !cancelled) {
                setNames((prev) => {
                  const next = new Map(prev);
                  next.set(uuid, nm);
                  return next;
                });
              }
            } catch {}
          }
        }
      } catch (e) {
        console.warn("MembersPanel load error (non-fatal):", e);
        if (!cancelled) {
          setIds([]);
          setNames(new Map());
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [objects, channel, pubnub]);

  if (loading) return <div style={{ padding: 12 }}>Loading…</div>;
  if (!ids.length)
    return <div style={{ padding: 12, color: "#6b7280" }}>No members</div>;

  return (
    <ul style={{ listStyle: "none", padding: 12, margin: 0 }}>
      {ids.map((uuid) => {
        const label = names.get(uuid) || uuid;
        const isMe = uuid === myId;
        return (
          <li
            key={uuid}
            className="member-item"
            data-initials={getInitials(label)}
            title={isMe ? "This is you" : `Message ${label}`}
            style={{ cursor: isMe ? "default" : "pointer" }}
            onClick={() => {
              if (!isMe) onStartDM(uuid, label);
            }}
          >
            <span className="member-name">{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* --------------------------------------------
   Main page
--------------------------------------------- */
export default function ChatsPage({ user }) {
  const [channel, setChannel] = useState(DEFAULT_CHANNEL);
  const [channels, setChannels] = useState([
    { id: DEFAULT_CHANNEL, name: "General" },
  ]); // left list
  const didInit = useRef(false);

  const pubnub = useMemo(
    () =>
      new PubNub({
        publishKey: PUB_KEY,
        subscribeKey: SUB_KEY,
        uuid: user.pubnubUUID || user.id || user.name,
        logLevel: "warn",
      }),
    [user.pubnubUUID, user.id, user.name]
  );

  const objectsApi = useMemo(() => pubnub.objects || pubnub, [pubnub]);
  const myId = pubnub.getUUID();
  const myName = user.name || user.id || myId;

  // Upsert own metadata; join General; load any DM memberships for the left list
  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;

    const listener = {
      status: (s) => console.log("PN status:", s),
      message: (m) => console.log("PN message:", m),
    };
    pubnub.addListener(listener);
    pubnub.subscribe({ channels: [DEFAULT_CHANNEL] });

    (async () => {
      try {
        // set my display name
        if (typeof objectsApi.setUUIDMetadata === "function") {
          await objectsApi.setUUIDMetadata({
            uuid: myId,
            data: { name: myName },
          });
        }
      } catch (e) {
        console.warn("UUID metadata upsert failed (non-fatal):", e);
      }
      try {
        if (typeof objectsApi.setMemberships === "function") {
          await objectsApi.setMemberships({
            uuid: myId,
            channels: [{ id: DEFAULT_CHANNEL }],
          });
        }
      } catch (e) {
        console.warn("setMemberships failed (non-fatal):", e);
      }

      // Load my memberships; add any DMs to the left list
      try {
        if (typeof objectsApi.getMemberships === "function") {
          const res = await objectsApi.getMemberships({
            uuid: myId,
            limit: 100,
            include: { channelFields: true },
          });
          const raw = Array.isArray(res?.data) ? res.data : [];
          const dmIds = raw
            .map((m) => m?.channel?.id || m?.id)
            .filter((id) => typeof id === "string" && id.startsWith("dm:"));

          const toEntry = async (id) => {
            // derive "other" from id and resolve their name
            const ids = id.replace(/^dm:/, "").split("__");
            const other = ids[0] === myId ? ids[1] : ids[0];
            let label = other;
            try {
              if (typeof objectsApi.getUUIDMetadata === "function") {
                const r = await objectsApi.getUUIDMetadata({ uuid: other });
                label = r?.data?.name || other;
              }
            } catch {}
            return { id, name: `@ ${label}` };
          };

          const dmEntries = await Promise.all(dmIds.map(toEntry));
          setChannels((prev) => {
            const map = new Map(prev.map((c) => [c.id, c]));
            dmEntries.forEach((c) => map.set(c.id, c));
            return Array.from(map.values());
          });
        }
      } catch (e) {
        console.warn("getMemberships failed (non-fatal):", e);
      }
    })();

    return () => {
      pubnub.unsubscribeAll();
      pubnub.removeListener(listener);
    };
  }, [objectsApi, pubnub, myId, myName]);

  async function ensureMembership(chan) {
    try {
      if (typeof objectsApi.setMemberships === "function") {
        await objectsApi.setMemberships({
          uuid: myId,
          channels: [{ id: chan }],
        });
      }
    } catch (e) {
      console.warn("setMemberships failed (non-fatal):", e);
    }
  }

  async function switchChannel(c) {
    const id = typeof c === "string" ? c : c?.id;
    if (!id || id === channel) return;
    pubnub.unsubscribe({ channels: [channel] });
    pubnub.subscribe({ channels: [id] });
    setChannel(id);
    await ensureMembership(id);
  }

  // Start or open a DM with target uuid/name
  const startDM = useCallback(
    async (targetUUID, targetName) => {
      const id = dmIdFor(myId, targetUUID);

      // 1) Ask backend to add BOTH members to the DM (best effort)
      try {
        const r = await fetch(`${API_BASE_URL}/dm/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ a: myId, b: targetUUID }),
        });
        if (!r.ok) {
          const t = await r.text().catch(() => "");
          throw new Error(`dm/join failed (${r.status}): ${t}`);
        }
      } catch (e) {
        console.warn("/dm/join failed (non-fatal):", e);
      }

      // 2) Set metadata (nice name) — harmless if it already exists
      try {
        if (typeof objectsApi.setChannelMetadata === "function") {
          await objectsApi.setChannelMetadata({
            channel: id,
            data: { name: `DM: ${targetName}` },
          });
        }
      } catch (e) {
        console.warn("setChannelMetadata (dm) failed (non-fatal):", e);
      }

      // 3) Ensure I am a member (server should do this, but we double-ensure)
      await ensureMembership(id);

      // 4) Add to left list if missing
      setChannels((prev) => {
        if (prev.some((c) => c.id === id)) return prev;
        return [...prev, { id, name: `@ ${targetName}` }];
      });

      // 5) Switch to it
      switchChannel(id);
    },
    [myId, objectsApi]
  );

  // (Optional) Poll memberships so NEW DMs appear without a refresh
  useEffect(() => {
    let stop = false;

    const tick = async () => {
      try {
        if (typeof objectsApi.getMemberships !== "function") return;

        const res = await objectsApi.getMemberships({
          uuid: myId,
          limit: 100,
          include: { channelFields: true },
        });
        const raw = Array.isArray(res?.data) ? res.data : [];
        const dmIds = raw
          .map((m) => m?.channel?.id || m?.id)
          .filter((id) => typeof id === "string" && id.startsWith("dm:"));

        const toEntry = async (id) => {
          const ids = id.replace(/^dm:/, "").split("__");
          const other = ids[0] === myId ? ids[1] : ids[0];
          let label = other;
          try {
            if (typeof objectsApi.getUUIDMetadata === "function") {
              const r = await objectsApi.getUUIDMetadata({ uuid: other });
              label = r?.data?.name || other;
            }
          } catch {}
          return { id, name: `@ ${label}` };
        };

        const dmEntries = await Promise.all(dmIds.map(toEntry));
        if (!stop) {
          setChannels((prev) => {
            const map = new Map(prev.map((c) => [c.id, c]));
            dmEntries.forEach((c) => map.set(c.id, c));
            return Array.from(map.values());
          });
        }
      } catch {}
    };

    const id = setInterval(tick, 15000); // every 15s
    tick();
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [objectsApi, myId]);

  // Publishing works for both General & DM
  const handleSend = useCallback(
    async (text) => {
      const trimmed = (text ?? "").trim();
      if (!trimmed) return;
      try {
        const res = await pubnub.publish({
          channel,
          message: trimmed,
          storeInHistory: true,
        });
        console.log("[Publish] ok:", res);
      } catch (err) {
        console.error("[Publish] failed:", err);
        alert("Message failed to send. Check your network / PubNub keys.");
      }
    },
    [channel, pubnub]
  );

  return (
    <div className="chat-shell" data-chat-ui="custom">
      <PubNubProvider client={pubnub}>
        {/* LEFT: Channels (General + DMs) */}
        <aside className="sidebar-left">
          <div className="topbar">Channels</div>
          <div className="sidebar-body">
            <ChannelList
              channels={channels}
              activeChannel={channel}
              onChannelSwitched={switchChannel}
            />
          </div>
        </aside>

        {/* MIDDLE: Chat */}
        <div className="chat-column">
          <div className="topbar">
            {channel === DEFAULT_CHANNEL ? "# General" : `Direct`}
          </div>
          <Chat
            key={channel}
            channel={channel}
            theme="light"
            typingIndicator="signal"
          >
            <ManualMessageList
              pubnub={pubnub}
              channel={channel}
              myId={myId}
              myName={myName}
            />
            <div className="chat-input">
              <Composer onSend={handleSend} />
            </div>
          </Chat>
        </div>

        {/* RIGHT: Members (click any user to start a DM) */}
        <aside className="chat-sidebar">
          <div className="topbar">Members</div>
          <div className="sidebar-body">
            <MembersPanel
              pubnub={pubnub}
              channel={DEFAULT_CHANNEL}
              myId={myId}
              onStartDM={startDM}
            />
          </div>
        </aside>
      </PubNubProvider>
    </div>
  );
}
