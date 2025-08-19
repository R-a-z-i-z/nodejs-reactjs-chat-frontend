// src/ChatsPage.jsx
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import PubNub from "pubnub";
import { PubNubProvider } from "pubnub-react";
import { Chat, ChannelList } from "@pubnub/react-chat-components"; // ← no MessageList import

const DEFAULT_CHANNEL = "General";

/* ---------- Simple composer (unchanged) ---------- */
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

/* ---------- Manual message list that shows strings or {text} ---------- */
function ManualMessageList({ pubnub, channel, myId, myName }) {
  const [items, setItems] = useState([]); // {tt, publisher, text}
  const scrollerRef = useRef(null);

  // map uuid -> display name (starts with "me")
  const [names, setNames] = useState(() => new Map([[myId, myName || myId]]));

  // helper: extract display text from any message payload
  const pluckText = (msg) =>
    typeof msg === "string"
      ? msg
      : (msg && (msg.text ?? msg.message ?? msg.content ?? "")) || "";

  // fetch recent history on mount/when channel changes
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

  // lazy name resolver for other publishers (best-effort)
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

  // whenever items change, make sure we know everyone’s name & scroll to bottom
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
              <div className="pn-msg__author">
                {names.get(m.publisher) || m.publisher}
              </div>
              <div className="pn-msg__bubble">
                <div className="pn-msg__text">{m.text}</div>
                {/* optional timestamp/meta slot */}
                {/* <div className="pn-msg__meta">{new Date(Number(m.tt)/10000).toLocaleTimeString()}</div> */}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Members panel (unchanged) ---------- */
function MembersPanel({ pubnub, channel }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const objects = pubnub.objects || pubnub;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        if (typeof objects.getChannelMembers !== "function") {
          if (!cancelled) setItems([]);
          return;
        }
        const res = await objects.getChannelMembers({ channel, limit: 100 });
        const arr = Array.isArray(res?.data) ? res.data : [];
        const mapped = arr
          .map((m) =>
            m?.uuid && (m.uuid.id || typeof m.uuid === "string")
              ? m.uuid.id || m.uuid
              : m?.user?.id || m?.id || m?.uuid
          )
          .filter(Boolean);
        if (!cancelled) setItems(mapped);
      } catch (e) {
        console.warn("MembersPanel load error (non-fatal):", e);
        if (!cancelled) setItems([]);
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
  if (!items.length)
    return <div style={{ padding: 12, color: "#6b7280" }}>No members</div>;

  return (
    <ul style={{ listStyle: "none", padding: 12, margin: 0 }}>
      {items.map((id) => (
        <li
          key={id}
          style={{ padding: "6px 0", borderBottom: "1px solid #eee" }}
        >
          {id}
        </li>
      ))}
    </ul>
  );
}

export default function ChatsPage({ user }) {
  const [channel, setChannel] = useState(DEFAULT_CHANNEL);
  const didInit = useRef(false);

  const pubnub = useMemo(
    () =>
      new PubNub({
        publishKey: "pub-c-eeba98ee-2c11-4399-b908-410fb018a813",
        subscribeKey: "sub-c-caeb3094-2051-4c39-b87d-c5b0eeaa622b",
        uuid: user.pubnubUUID || user.id || user.name,
        logLevel: "warn",
      }),
    [user.pubnubUUID, user.id, user.name]
  );

  const objectsApi = useMemo(() => pubnub.objects || pubnub, [pubnub]);

  async function upsertSelfMetadata() {
    try {
      const uuid = pubnub.getUUID();
      const name = user.name || user.id || uuid;
      if (typeof objectsApi.setUUIDMetadata === "function") {
        await objectsApi.setUUIDMetadata({ uuid, data: { name } });
      } else if (typeof objectsApi.objects?.setUUIDMetadata === "function") {
        await objectsApi.objects.setUUIDMetadata({ uuid, data: { name } });
      }
    } catch (e) {
      console.warn("UUID metadata upsert failed (non-fatal):", e);
    }
  }

  async function ensureMembership(chan) {
    try {
      if (typeof objectsApi.setMemberships === "function") {
        await objectsApi.setMemberships({
          uuid: pubnub.getUUID(),
          channels: [{ id: chan }],
        });
      }
    } catch (e) {
      console.warn("setMemberships failed (non-fatal):", e);
    }
  }

  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    const listener = {
      status: (s) => console.log("PN status:", s),
      message: (m) => console.log("PN message:", m),
    };
    pubnub.addListener(listener);
    pubnub.subscribe({ channels: [DEFAULT_CHANNEL] });
    upsertSelfMetadata();
    ensureMembership(DEFAULT_CHANNEL);
    return () => {
      pubnub.unsubscribeAll();
      pubnub.removeListener(listener);
    };
  }, [pubnub]);

  async function switchChannel(c) {
    const id = typeof c === "string" ? c : c?.id;
    if (!id || id === channel) return;
    pubnub.unsubscribe({ channels: [channel] });
    pubnub.subscribe({ channels: [id] });
    setChannel(id);
    await ensureMembership(id);
  }

  // keep publishing plain strings, as you changed
  const handleSend = useCallback(
    async (text) => {
      const trimmed = (text ?? "").trim();
      if (!trimmed) return;
      try {
        const res = await pubnub.publish({
          channel,
          message: trimmed, // ← string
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
        {/* LEFT: Channels */}
        <aside className="sidebar-left">
          <div className="topbar">Channels</div>
          <div className="sidebar-body">
            <ChannelList
              channels={[{ id: "General", name: "General" }]}
              activeChannel={channel}
              onChannelSwitched={switchChannel}
            />
          </div>
        </aside>

        {/* MIDDLE: Chat */}
        <div className="chat-column">
          <div className="topbar"># {channel}</div>

          {/* We keep <Chat> for consistency, but render our own list */}
          <Chat
            key={channel}
            channel={channel}
            theme="light"
            typingIndicator="signal"
          >
            <ManualMessageList
              pubnub={pubnub}
              channel={channel}
              myId={pubnub.getUUID()}
              myName={user.name || user.id}
            />

            <div className="chat-input">
              <Composer onSend={handleSend} />
            </div>
          </Chat>
        </div>

        {/* RIGHT: Members */}
        <aside className="chat-sidebar">
          <div className="topbar">Members</div>
          <div className="sidebar-body">
            <MembersPanel pubnub={pubnub} channel={channel} />
          </div>
        </aside>
      </PubNubProvider>
    </div>
  );
}
