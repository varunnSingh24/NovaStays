"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveDraft } from "@/features/units/actions";
import type { UnitDraft, UnitFields } from "@/features/units/editable";

type SaveState = { kind: "idle" | "saving" | "saved" | "error"; at?: string; message?: string };

/**
 * Autosaving draft form. Changed fields are saved ~700ms after the last
 * keystroke. Only changed fields are sent, and only the latest values are kept
 * if saves overlap. Nothing goes live until "Publish changes".
 */
export function useDraftForm<K extends keyof UnitFields>(unitId: string, initial: Pick<UnitFields, K>) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const latest = useRef(values);
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<void> | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    await inflight.current;
    if (dirty.current.size === 0) return;
    const keys = [...dirty.current];
    dirty.current.clear();
    const payload = Object.fromEntries(keys.map((k) => [k, latest.current[k as K]])) as UnitDraft;
    setState({ kind: "saving" });
    inflight.current = (async () => {
      const res = await saveDraft(unitId, payload);
      if (res.ok) {
        setState({ kind: "saved", at: res.savedAt });
        setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.some((key) => k === key || k.startsWith(`${key}.`)))));
        router.refresh(); // header shows "Unpublished changes"
      } else {
        setErrors((e) => ({ ...e, ...(res.fieldErrors ?? {}) }));
        setState({ kind: "error", message: res.error });
      }
    })();
    await inflight.current;
  }, [router, unitId]);

  const set = useCallback(
    <F extends K>(field: F, value: UnitFields[F]) => {
      latest.current = { ...latest.current, [field]: value };
      setValues(latest.current);
      dirty.current.add(field as string);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  /** Save fields as they are (e.g. to confirm a placeholder that happens to be right). */
  const touch = useCallback(
    (fields: K[]) => {
      for (const f of fields) dirty.current.add(f as string);
      void flush();
    },
    [flush],
  );

  // Save before leaving; warn if a save is still pending.
  useEffect(() => {
    const pendingFields = dirty.current; // the same Set for the hook's lifetime
    const warn = (e: BeforeUnloadEvent) => {
      if (pendingFields.size) {
        void flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (pendingFields.size) void flush();
    };
  }, [flush]);

  return { values, set, touch, errors, state, flush };
}
