import React from "react";
import ReactDOM from "react-dom/client";

// RCC base styles (your local copy)
import "./vendor/rcc.css";

// Your overrides — must come AFTER rcc.css
import "./App.css";

import App from "./App.jsx";
ReactDOM.createRoot(document.getElementById("root")).render(<App />);
