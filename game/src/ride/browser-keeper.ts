/** Keeps the career in this browser: one for everyone who plays in it. */
import type { CareerKeeper } from '../progression/keeper.ts';
import type { KeyValueStore } from '../progression/save.ts';

export const CAREER_KEY = 'moto.career';
export const ASIDE_KEY = 'moto.career.unreadable';

/** `open` may throw, as `localStorage` does where it is blocked. */
export function browserKeeper(open: () => KeyValueStore = () => window.localStorage): CareerKeeper {
  return {
    load: async () => open().getItem(CAREER_KEY),
    // Done before it returns, so that it also works while the page is closing.
    save: async (text, was) => {
      const store = open(), now = store.getItem(CAREER_KEY);
      if (now !== was) return { saved: false, now };
      store.setItem(CAREER_KEY, text);
      return { saved: true };
    },
    setAside: async (text) => {
      const store = open();
      // The oldest is the likeliest to matter.
      for (let i = 1; i <= 5; i++) {
        const key = i === 1 ? ASIDE_KEY : `${ASIDE_KEY}.${i}`, held = store.getItem(key);
        if (held === text) return;
        if (held === null || i === 5) return store.setItem(key, text);
      }
    },
    watch: (changed) => window.addEventListener('storage', (e) => {
      if (e.key === CAREER_KEY || e.key === null) changed();
    }),
  };
}
