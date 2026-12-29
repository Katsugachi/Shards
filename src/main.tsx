import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// The font is bundled (and inlined), so nothing is requested from elsewhere.
import "@fontsource-variable/figtree";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
