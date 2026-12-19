// Search aur pagination ko selected admin list ke saath sync karo.
import { useState, useEffect } from "react";
import { useAdminData } from "./useAdminData";

// Search thoda ruk kar bhejo. Page badalne par sirf nayi list dikhao.
export function useRecords(kind, revision, notify) {
  const [page, go] = useState(1);
  const [input, type] = useState("");
  const [search, filter] = useState("");
  const { data, error } = useAdminData(
    "/" + kind + "?" + new URLSearchParams({ page, search, limit: 12 }),
    revision,
  );
  const pages = data && Math.max(1, Math.ceil(data.total / data.limit));
  // Input settle hone tak API request ko roko.
  useEffect(() => {
    // Pehli render par timer mat lagao, warna turant khula page 2 reset ho jaayega.
    if (input.trim() === search) return;
    const timer = setTimeout(() => {
      filter(input.trim());
      go(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [input, search]);
  // Aakhri row delete ho toh pichhle page par jao.
  useEffect(() => {
    if (pages && page > pages) go(pages);
  }, [page, pages]);
  // Load error ko toast mein dikhao.
  useEffect(() => {
    if (error) notify(error);
  }, [error, notify]);
  return { page, go, input, type, search, data, error, pages };
}
