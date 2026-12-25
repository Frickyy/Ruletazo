import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { startLite } from "./services/lite.js";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { isOverlayLocation } from "./services/streamerOverlay.js";
import { placeAfterLogin } from "./services/loginReturn.js";
import "./index.css";

// De vuelta de Steam: a la pantalla donde estaba (una sala, un foro), antes de que se lea la dirección.
const returnPath = placeAfterLogin(window.location);
if (returnPath) window.history.replaceState(null, "", returnPath);

// /obs?perfil=… es la superposición del modo streamer: solo la ruleta, sin barra ni pie de página.
const StreamerOverlay = lazy(() => import("./pages/StreamerOverlay.jsx"));
const overlay = isOverlayLocation(window.location);

startLite();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      {overlay ? (
        <Suspense fallback={null}>
          <StreamerOverlay />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </React.StrictMode>
);
