import {createRoot} from "react-dom/client"
import App from "./app/page"
// Load app/globals.css and app/session.css in that order.
createRoot(document.getElementById("root")!).render(<App/>)
