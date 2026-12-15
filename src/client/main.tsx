import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isLoopbackHost } from "./loopback.js";
import { applyScheme, savedScheme } from "./themes.js";
import "./styles.css";

// The public host serves only the landing page. /workspace and /?demo stay on loopback.
const landing = isLoopbackHost(location.hostname) ? location.pathname === "/" && !location.search : true;
if (!landing) applyScheme(savedScheme());
const Page = landing ? (await import("./Landing.tsx")).Landing : (await import("./App.tsx")).App;
const root = document.getElementById("root");
if (!root) throw new Error("LucidDiff: #root is missing from index.html");
createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
