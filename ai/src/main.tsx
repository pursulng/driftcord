import "@fontsource-variable/fraunces/soft.css";
import { render } from "preact";

import { loadChats } from "./state";
import "./styles.css";
import { App } from "./ui/App";

// Size the app to the visible area, so the composer sits just above the
// iPhone keyboard instead of behind it.
const vv = window.visualViewport;
function fit() {
    const h = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty("--app-h", `${h}px`);
    document.documentElement.classList.toggle("kb", !!vv && window.innerHeight - vv.height > 120);
    if (vv && vv.offsetTop > 0) window.scrollTo(0, 0);
}
vv?.addEventListener("resize", fit);
vv?.addEventListener("scroll", fit);
window.addEventListener("resize", fit);
fit();

render(<App />, document.getElementById("app")!);
loadChats();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register("./sw.js").catch(() => { });
}
