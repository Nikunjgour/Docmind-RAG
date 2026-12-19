// Admin drawer aur confirmation ke liye browser dialog sambhalo.
import { useRef, useEffect } from "react";
import { X } from "lucide-react";

// Native dialog se focus aur Escape sambhalo. Pending action ke beech close mat karo.
export default function Panel({ title, drawer, busy, close, children }) {
  const ref = useRef(null);
  // Mount par focus dialog ke andar rakho.
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={drawer ? "ops-panel ops-drawer" : "ops-panel"}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="ops-row">
        <h2>{title}</h2>
        <button disabled={busy} className="icon" onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
