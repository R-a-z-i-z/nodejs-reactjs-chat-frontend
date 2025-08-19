// src/App.jsx
import { useState } from "react";
import AuthPage from "./AuthPage.jsx";
import ChatsPage from "./ChatsPage.jsx";

export default function App() {
  const [user, setUser] = useState(undefined);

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
