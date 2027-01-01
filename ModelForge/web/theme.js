// The look ModelForge's menus and smaller windows share, taken from ComfyUI's own palette variables, so they follow the palette the user picks (dark,
// light or their own) with nothing to redraw. A menu gets the class df-pop; the sidebar panel df-look (colours and controls); the folder picker, the
// keys and the comparison df-look df-win (also a window's box).
const THEME = `
.df-pop{--df-fg:var(--fg-color,#fff);--df-primary:var(--primary-background,#0b8ce9);--df-link:color-mix(in srgb,#1e88e5 60%,var(--df-fg));
font:13px var(--font-inter,Inter,sans-serif);background:var(--comfy-menu-bg,#353535);color:var(--df-fg);border:1px solid var(--border-color,#4e4e4e);
border-radius:var(--radius-md,6px);box-shadow:0 6px 20px rgb(0 0 0/.4);--df-pop-hover:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,var(--df-fg));
--df-pop-on:color-mix(in srgb,var(--df-primary) 35%,var(--comfy-menu-bg,#353535))}
.df-look{--df-fg:var(--fg-color,#fff);--df-muted:color-mix(in srgb,var(--descrip-text,#999) 80%,var(--df-fg));--df-line:var(--border-color,#4e4e4e);--df-field:var(--comfy-input-bg,#222);--df-go:var(--primary-background,#0b8ce9);
--df-full:color-mix(in srgb,var(--df-go) 78%,#000);--df-on:color-mix(in srgb,var(--df-go) 35%,var(--df-field));--df-link:color-mix(in srgb,var(--df-go) 55%,var(--df-fg));--df-card:color-mix(in srgb,var(--comfy-menu-bg,#353535) 70%,var(--df-field));--df-twin:color-mix(in srgb,#e0a020 65%,var(--df-fg));
color:var(--df-fg);font:14px/1.45 var(--font-inter,Inter,sans-serif);box-sizing:border-box}
.df-look *{scrollbar-width:thin;scrollbar-color:var(--df-line) transparent}.df-look :focus-visible{outline:2px solid var(--df-link);outline-offset:1px}.df-look [hidden]{display:none!important}.df-look .muted{color:var(--df-muted);font-size:13px}
.df-look :is(input:not([type]),select){background:var(--df-field);color:var(--input-text,#ddd);border:1px solid var(--df-line);border-radius:6px;padding:6px 10px;min-height:34px;min-width:0;box-sizing:border-box;font:inherit}
.df-look button{background:var(--df-field);color:inherit;border:1px solid var(--df-line);border-radius:6px;padding:5px 14px;min-height:34px;cursor:pointer;font:inherit}.df-look button:hover{border-color:var(--df-fg)}.df-look button.on{background:var(--df-on);border-color:var(--df-go)}
.df-look button.go{background:var(--df-full);border-color:var(--df-full);color:#fff;font-weight:600}.df-look button.go:hover{border-color:var(--df-fg)}.df-look button:disabled{opacity:.6;cursor:default;border-color:var(--df-line)}
.df-back{position:fixed;inset:0;background:rgb(0 0 0/.6);display:flex;align-items:center;justify-content:center}
.df-win{background:var(--comfy-menu-bg,#353535);border:1px solid var(--df-line);border-radius:10px;box-shadow:0 10px 40px rgb(0 0 0/.6);max-height:90vh;padding:16px 24px 24px}
.df-win-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:12px}.df-win-head h2{margin:0;font-size:18px;line-height:34px;overflow-wrap:anywhere}
`;
// First in <head>: a panel's own rules of the same specificity, added later, win over these.
export function addThemeStyle() {
  if (document.getElementById("df-theme")) return;
  const style = document.createElement("style");
  style.id = "df-theme";
  style.textContent = THEME;
  document.head.prepend(style);
}
