/**
 * 通用小组件与 Toast
 */
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type ToastItem = { id: number; text: string; level: string };
const ToastContext = createContext<(text: string, level?: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

let toastSeq = 0;
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, level = "info") => {
    const id = ++toastSeq;
    setItems((t) => [...t, { id, text, level }]);
    setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.level}`}>{t.text}</div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`switch ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}>
      <span className="knob" />
    </button>
  );
}
