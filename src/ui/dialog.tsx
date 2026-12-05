"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "./primitives";

/** Modal built on <dialog>: focus trap, Esc to close and inert background come from the browser. */
export function Dialog({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className={cx("m-auto border", wide ? "w-[min(94vw,64rem)]" : "w-[min(92vw,34rem)]", "border-base-line bg-base-raised p-0 text-text backdrop:bg-base/80 backdrop:backdrop-blur-[2px]")}
    >
      <div className="flex flex-col gap-6 p-7">
        <h2 id={titleId} className="display text-3xl">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
