// The look of ModelForge's right-click menus, taken from ComfyUI's own palette variables, so they follow the palette the user picks (dark, light or
// their own) with nothing to redraw. A menu gets the classes df-ui df-pop.
const THEME = `
.df-pop{--df-fg:var(--fg-color,#fff);--df-primary:var(--primary-background,#0b8ce9);--df-link:color-mix(in srgb,#1e88e5 60%,var(--df-fg));
font:13px var(--font-inter,Inter,sans-serif);background:var(--comfy-menu-bg,#353535);color:var(--df-fg);border:1px solid var(--border-color,#4e4e4e);
border-radius:var(--radius-md,6px);box-shadow:0 6px 20px rgb(0 0 0/.4);--df-pop-hover:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,var(--df-fg));
--df-pop-on:color-mix(in srgb,var(--df-primary) 35%,var(--comfy-menu-bg,#353535))}
`;
// First in <head>: a panel's own rules of the same specificity, added later, win over these.
export function addThemeStyle() {
  if (document.getElementById("df-theme")) return;
  const style = document.createElement("style");
  style.id = "df-theme";
  style.textContent = THEME;
  document.head.prepend(style);
}
