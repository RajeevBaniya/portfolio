// Cancels F12, DevTools and view-source shortcuts and the right-click menu.
// ponytail: only stops casual use. DevTools still opens from the browser menu; nothing is hidden.
export const isInspectKey = (e) => {
  const key = String(e.key).toLowerCase();
  if (key === "f12") return true;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey && "ijc".includes(key)) return true;
  if (e.ctrlKey && key === "u") return true;
  return Boolean(e.metaKey && e.altKey && "ijcu".includes(key));
};

// Text fields keep their menu so paste still works.
export const allowsMenu = (el) => ["INPUT", "TEXTAREA"].includes(el?.tagName);

export const installBlockInspect = (win = window) => {
  win.addEventListener("keydown", (e) => isInspectKey(e) && e.preventDefault());
  win.addEventListener("contextmenu", (e) => allowsMenu(e.target) || e.preventDefault());
};
