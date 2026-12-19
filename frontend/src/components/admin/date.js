// Admin ki tables aur drawer mein ek hi format ki date dikhao.
// Missing login ko dash dikhao, audit ke liye local time bhi rakho.
export function date(value, time = false) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    ...(time && { timeStyle: "short" }),
  });
}
