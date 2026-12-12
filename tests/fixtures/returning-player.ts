import { initialState } from "../../src/lib/game-data";

/** Existing feature/layout smoke tests are not first-run onboarding tests. */
export function returningPlayerState() {
  const state = initialState();
  delete state.tutorial;
  return state;
}
