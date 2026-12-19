// Login, chat aur admin mein ek hi saved color theme padho.
import { useState, useEffect } from "react";
const system = window.matchMedia("(prefers-color-scheme: dark)");

// Pehle saved choice dekho. Nahi mile toh system ki theme lo.
function initialTheme() {
  const saved = localStorage.getItem("docmind-theme");
  if (saved) return saved === "dark";
  return system.matches;
}

// Theme aur toggle do. Normal app system change bhi sunta hai.
export function useTheme(followSystem = true) {
  const [dark, setDark] = useState(initialTheme);
  // User ki apni choice ho toh system change ignore karo.
  useEffect(() => {
    if (!followSystem) return;
    // Browser ki theme tabhi lo jab saved preference na ho.
    function sync() {
      if (!localStorage.getItem("docmind-theme")) setDark(system.matches);
    }
    system.addEventListener("change", sync);
    return () => system.removeEventListener("change", sync);
  }, [followSystem]);

  // Login aur chat dono mein wahi theme rakho.
  function toggleTheme() {
    localStorage.setItem("docmind-theme", dark ? "light" : "dark");
    setDark(!dark);
  }
  return { dark, toggleTheme };
}
