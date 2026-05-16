import { createContext, useContext, useEffect, useState, ReactNode } from "react";

type Theme = "dark" | "light" | "glass";

const CYCLE: Theme[] = ["dark", "glass", "light"];

interface ThemeContextValue {
  theme: Theme;
  toggle: () => void;
  setTheme: (t: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggle: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem("winwi-theme") as Theme | null;
    if (stored && CYCLE.includes(stored)) return stored;
    return "dark";
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light", "glass");
    root.classList.add(theme);
    localStorage.setItem("winwi-theme", theme);
  }, [theme]);

  const toggle = () =>
    setThemeState(t => {
      const idx = CYCLE.indexOf(t);
      return CYCLE[(idx + 1) % CYCLE.length];
    });

  const setTheme = (t: Theme) => setThemeState(t);

  return (
    <ThemeContext.Provider value={{ theme, toggle, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
