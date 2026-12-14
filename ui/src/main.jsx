import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import Extra from "./lab.jsx";
import Auto from "./auto.jsx";
import "./page.js";
import "./style.css";
import "./dark.css";
createRoot(document.getElementById("root")).render(<><App /><Extra /><Auto /></>);
