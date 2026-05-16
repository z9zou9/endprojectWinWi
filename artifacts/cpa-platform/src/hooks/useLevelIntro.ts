import { useState, useEffect } from "react";

const INTRO_PENDING_KEY = "winwi_level_intro_pending";
export const ONBOARDING_DONE_EVENT = "winwi-onboarding-done";

export function markLevelIntroPending() {
  localStorage.setItem(INTRO_PENDING_KEY, "true");
}

export function useLevelIntro() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    function tryShow() {
      if (localStorage.getItem(INTRO_PENDING_KEY) === "true") {
        localStorage.removeItem(INTRO_PENDING_KEY);
        setTimeout(() => setShow(true), 700);
      }
    }

    window.addEventListener(ONBOARDING_DONE_EVENT, tryShow);
    return () => window.removeEventListener(ONBOARDING_DONE_EVENT, tryShow);
  }, []);

  return { show, dismiss: () => setShow(false) };
}
