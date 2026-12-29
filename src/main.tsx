import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// The font is bundled (and inlined), so nothing is requested from elsewhere.
import "@fontsource-variable/figtree";
import "./index.css";
import App from "./App";

// Follow the system's light or dark setting, including changes while open.
const dark = window.matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => {
  document.documentElement.classList.toggle("dark", dark.matches);
  document.documentElement.style.colorScheme = dark.matches ? "dark" : "light";
};
applyTheme();
dark.addEventListener("change", applyTheme);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
