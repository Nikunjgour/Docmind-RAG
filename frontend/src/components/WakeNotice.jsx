// Slow server par login screen mein wait ka message dikhao.
import { useState, useEffect } from "react";

// Server ko uthne mein waqt lage toh do second baad status dikhao.
export default function WakeNotice({ active }) {
  const [slow, setSlow] = useState(false);
  // Request jaldi khatam ho toh notice ka timer hatao.
  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), 2000);
    return () => clearTimeout(timer);
  }, [active]);
  return active && slow ? <p role="status">Server is waking up, please wait...</p> : null;
}
