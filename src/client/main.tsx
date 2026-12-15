import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { applyScheme, savedScheme } from "./themes.js";
import "./styles.css";

const landing = location.pathname === "/" && !location.search;
if (!landing) applyScheme(savedScheme());
const Page = landing ? (await import("./Landing.tsx")).Landing : (await import("./App.tsx")).App;
const root = document.getElementById("root");
if (!root) throw new Error("LucidDiff: #root is missing from index.html");
createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
