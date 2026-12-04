import React from "react";
import ReactDOM from "react-dom/client";
import "../shared/design-system.css";
import "../../fullpage.css";
import { FullPageApp } from "./FullPageApp";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <FullPageApp />
  </React.StrictMode>
);
