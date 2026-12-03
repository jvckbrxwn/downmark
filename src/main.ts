import { mount } from "svelte";
import App from "./App.svelte";
import "./styles/app.css";
import "./styles/markdown.css";
import "./styles/editor.css";
import "./styles/print.css";

export default mount(App, { target: document.getElementById("app")! });
