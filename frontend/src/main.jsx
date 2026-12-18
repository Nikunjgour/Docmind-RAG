import { createRoot } from "react-dom/client";
import { AuthProvider } from "./Auth";
import App from "./App.jsx";

// AuthProvider login verify karne ke baad hi chat app mount karta hai.
createRoot(document.getElementById("root")).render(<AuthProvider><App /></AuthProvider>);
