import React from "react";
import ReactDOM from "react-dom/client";
import WorkspaceApp from "./app/WorkspaceApp";
import { startTheme } from "./app/theme";
import "./app/app.css";

startTheme();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <WorkspaceApp />
  </React.StrictMode>,
);
