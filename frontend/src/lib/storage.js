// Per-browser preferences. Blocked storage (private mode) just doesn't persist.
export const readPref = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(`transcribe.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
};

export const savePref = (key, value) => {
  try {
    localStorage.setItem(`transcribe.${key}`, JSON.stringify(value));
  } catch {
    // Not persisted; the choice still applies until the page closes.
  }
};
