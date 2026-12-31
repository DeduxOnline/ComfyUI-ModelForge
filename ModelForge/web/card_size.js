import { addStyleOnce, element } from "./dom.js";
import { recall, remember } from "./window_memory.js";

// The slider for the size of the cards in the sidebar panel, the model browsers and the store. It sets --df-cards, how many times the usual width the
// cards of a window are; the window's own style says what the usual one is. In percent, kept per window.
const SIZES = { min: 60, usual: 100, max: 300 };
// More specific than the windows' rules for their fields.
const STYLE = "input[type=range].df-size.df-size{flex:0 1 110px;min-width:60px;width:110px;margin:0;padding:0;border:0;background:none;accent-color:var(--primary-background,#0b8ce9);cursor:pointer}";

// root: what gets --df-cards. scrolled(): what scrolls the cards now; about the same ones stay in view.
export function sizeSlider(root, name, scrolled) {
  addStyleOnce("df-size-style", STYLE);
  const key = `cards.${name}`, { size } = recall(key);
  const slider = element("input", { type: "range", class: "df-size", min: SIZES.min, max: SIZES.max, title: "Card size (double-click: the usual one)", "aria-label": "Card size" });
  slider.value = Number.isFinite(size) ? size : SIZES.usual;
  const apply = () => root.style.setProperty("--df-cards", Number(slider.value) / 100);
  const change = () => {
    const box = scrolled(), place = box.scrollTop / box.scrollHeight;
    apply();
    if (place) box.scrollTop = place * box.scrollHeight;
    remember(key, { size: Number(slider.value) });
  };
  slider.addEventListener("input", change);
  slider.addEventListener("dblclick", () => {
    slider.value = SIZES.usual;
    change();
  });
  apply();
  return slider;
}
