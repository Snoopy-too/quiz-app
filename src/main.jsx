import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import App from "./App.jsx";
import ErrorBoundary from "./components/common/ErrorBoundary.jsx";
import { initPwaInstallCapture, registerPwaServiceWorker } from "./utils/pwaBootstrap";
import { attemptChunkRecoveryReload } from "./utils/lazyWithRetry";
import "./index.css";
import "./i18n";

if (typeof window !== "undefined") {
  initPwaInstallCapture();
  registerPwaServiceWorker();
  window.addEventListener("vite:preloadError", (event) => {
    if (attemptChunkRecoveryReload(event.payload)) {
      event.preventDefault();
    }
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
