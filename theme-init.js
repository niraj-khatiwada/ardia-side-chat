(() => {
  try {
    const t = localStorage.getItem("ardia-theme");
    if (t === "light" || t === "dark") {
      document.documentElement.setAttribute("data-theme", t);
    }
  } catch {}
})();
