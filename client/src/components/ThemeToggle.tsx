import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyTheme, readTheme, setTheme, watchSystemTheme, type Theme } from "@/lib/theme";

/**
 * A three-way theme switch: Light / System / Dark.
 *
 * Three states rather than a two-way toggle because "follow my OS" is a real
 * preference and a plain on/off switch silently destroys it — a user who never
 * touched the control would find their app stuck in whatever mode they last
 * clicked. The current choice is announced via aria-pressed on each option.
 */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setThemeState] = useState<Theme>(() => readTheme());

  // Keep "system" honest: if the OS flips while the page is open, re-apply.
  useEffect(() => {
    if (theme !== "system") return;
    return watchSystemTheme(() => applyTheme("system"));
  }, [theme]);

  function choose(next: Theme) {
    setThemeState(next);
    setTheme(next);
  }

  const options: { key: Theme; label: string; Icon: typeof Sun }[] = [
    { key: "light", label: "Light theme", Icon: Sun },
    { key: "system", label: "Match system theme", Icon: Monitor },
    { key: "dark", label: "Dark theme", Icon: Moon },
  ];

  return (
    <div
      role="group"
      aria-label="Colour theme"
      className={
        "inline-flex items-center rounded-lg border border-border bg-card p-0.5 " + className
      }
    >
      {options.map(({ key, label, Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => choose(key)}
          aria-label={label}
          aria-pressed={theme === key}
          title={label}
          className={
            "rounded-md p-1.5 transition-colors " +
            (theme === key
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground")
          }
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
