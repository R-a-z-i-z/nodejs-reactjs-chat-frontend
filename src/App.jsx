// src/App.jsx
import { useState, useEffect } from "react";
import AuthPage from "./AuthPage.jsx";
import ChatsPage from "./ChatsPage.jsx";
import { API_BASE_URL } from "./config";

export default function App() {
  const [user, setUser] = useState(undefined);

  // Keep the free Render backend warm so first login isn't slow
  useEffect(() => {
    if (!import.meta.env.PROD) return; // only do this on the deployed site

    const ping = async () => {
      try {
        await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
      } catch {
        // ignore; this is just a keep-alive
      }
    };

    // ping once on load and then every ~12 minutes
    ping();
    const id = setInterval(ping, 12 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  if (!user) {
    return (
      <AuthPage
        onAuth={(u) => {
          console.log("App: user authenticated", u);
          setUser(u);
        }}
      />
    );
  }
  return <ChatsPage user={user} />;
}
