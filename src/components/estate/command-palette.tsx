"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { WORKSPACES } from "@/lib/estate/registry";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (key: string) => void;
}

export function CommandPalette({ open, onOpenChange, onNavigate }: CommandPaletteProps) {
  const groups = useMemo(() => {
    const gs = new Map<string, typeof WORKSPACES>();
    for (const w of WORKSPACES) {
      if (!gs.has(w.group)) gs.set(w.group, []);
      gs.get(w.group)!.push(w);
    }
    return Array.from(gs.entries());
  }, []);

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      className="vvu-palette border-[var(--ground-line2)] bg-[var(--ground-panel2)] text-[var(--ground-text)]"
    >
      <CommandInput placeholder="Jump to estate surface… (Ctrl+1…0)" />
      <CommandList className="vvu-scroll">
        <CommandEmpty className="text-[var(--ground-dim)]">No surface matches.</CommandEmpty>
        {groups.map(([group, items]) => (
          <CommandGroup key={group} heading={group}>
            {items.map((w) => (
              <CommandItem
                key={w.key}
                value={`${w.title} ${w.short} ${w.key} ${w.description}`}
                onSelect={() => {
                  onNavigate(w.key);
                  onOpenChange(false);
                }}
                className="mono text-[12px]"
              >
                <w.icon className="mr-2 h-4 w-4 text-[var(--ground-dim)]" />
                <span>{w.title}</span>
                <span className="ml-auto vvu-label">{w.shortcut ? `CTRL+${w.shortcut}` : `#/${w.key}`}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}

/** Hook that owns hash routing + keyboard shortcuts. */
export function useEstateRouter() {
  const router = useRouter();
  const [active, setActive] = useState<string>("mission");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const apply = () => {
      const h = window.location.hash || "#/mission";
      const key = h.replace(/^#\/?/, "").split(/[/?]/)[0] || "mission";
      setActive(key);
    };
    apply();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration sync with external hash state
    setHydrated(true);
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  const navigate = (key: string) => {
    if (typeof window !== "undefined") {
      window.location.hash = `#/${key}`;
    }
    setActive(key);
  };

  return { active, navigate, hydrated, router };
}
