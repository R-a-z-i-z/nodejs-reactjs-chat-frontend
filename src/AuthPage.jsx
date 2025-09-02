import { useState, useMemo } from "react";

// PubNub-safe UUID rules: no spaces, only [A-Za-z0-9._-], <= 64 chars
const normalizeUsername = (s) =>
  String(s || "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9._-]/g, "-")
    .slice(0, 64);

const AuthPage = ({ onAuth }) => {
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  // live preview of the UUID that will actually be used
  const normalized = useMemo(() => normalizeUsername(username), [username]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setErr("");

    const raw = username;
    const cleaned = normalizeUsername(raw);

    if (!cleaned) {
      setErr("Please enter a valid username");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("http://localhost:3001/authenticate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Send the *sanitized* username so Objects calls won't 400
        body: JSON.stringify({
          username: cleaned, // becomes the UUID/id server-side
          name: raw?.trim() || cleaned, // optional display name
        }),
      });

      let data = null;
      try {
        data = await res.json();
      } catch {
        /* non-JSON */
      }

      if (!res.ok || !data?.user) {
        const msg =
          data?.error ||
          `Authentication failed (HTTP ${res.status}${
            res.statusText ? ` ${res.statusText}` : ""
          })`;
        throw new Error(msg);
      }

      // Prefer server-provided id; fall back to our cleaned value
      const pubnubUUID = data?.user?.id || cleaned;

      console.log("Auth Success, user:", data.user);
      onAuth({ ...data.user, pubnubUUID });
    } catch (e) {
      console.error("Login error:", e);
      setErr(
        e?.message?.includes("fetch") || e?.message?.includes("NetworkError")
          ? "Could not reach the server. It may be waking up — please try again in 10–20 seconds."
          : e?.message || "There was an error connecting to the server."
      );
      alert(
        "There was an error connecting to the server.\n\n" +
          (e?.message || "Unknown error")
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    // ✅ ADDED: data attribute + wrapper class for front screen styling
    <div className="auth-shell" data-auth-ui="front">
      <div className="auth-card">
        <h1 className="auth-title">
          Welcome <span className="wave">👋</span>
        </h1>
        <p className="auth-sub">Set a username to get started</p>

        {/* ✅ UPDATED: use the class names your CSS expects */}
        <form onSubmit={onSubmit} className="auth-form" noValidate>
          <label className="auth-label" htmlFor="username">
            Username
          </label>

          <input
            id="username"
            name="username" // keeps DevTools happy
            className="auth-input"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            aria-label="Username"
            required
            autoFocus
            placeholder="e.g. Ramses"
            maxLength={64}
            title="Allowed: letters, numbers, dot, underscore, hyphen (max 64)"
          />

          <button
            className="btn-primary"
            type="submit"
            disabled={loading || !normalized}
          >
            {loading ? "Entering…" : "Enter"}
          </button>

          {/* Show what will actually be used as the PubNub UUID */}
          {username && normalized !== username.trim() ? (
            <div className="auth-note">
              Using ID: <code>{normalized}</code>
            </div>
          ) : null}

          {err ? (
            <div className="auth-error" role="alert">
              {err}
            </div>
          ) : null}
        </form>
      </div>
    </div>
  );
};

export default AuthPage;
