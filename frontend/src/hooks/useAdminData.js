// Admin records load karo aur purani request ka result ignore karo.
import { useEffect, useState } from "react";
import { adminRequest } from "../services/api";

// Page ya search badalne par purani request roko. Purana data naye naam ke neeche mat dikhao.
export function useAdminData(path, revision = 0) {
  const [state, setState] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)]);
    adminRequest(path, "GET", undefined, signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ path, revision, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ path, revision, error: error.message });
      });
    return () => controller.abort();
  }, [path, revision]);
  return state.path === path && state.revision === revision ? state : {};
}
