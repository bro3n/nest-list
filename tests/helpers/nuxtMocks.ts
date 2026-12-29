import { computed, ref, type Ref } from "vue";
import { vi } from "vitest";

export interface NuxtTestContext {
  states: Map<string, Ref<unknown>>;
  fetchMock: ReturnType<typeof vi.fn>;
  navigateToMock: ReturnType<typeof vi.fn>;
}

// Stubs Nuxt auto-imports (Vue reactivity, useState, $fetch, navigateTo, useRouter)
// so composables can be unit-tested directly in a Node environment.
export const setupNuxtMocks = (initialPath = "/"): NuxtTestContext => {
  const states = new Map<string, Ref<unknown>>();
  const fetchMock = vi.fn();
  const navigateToMock = vi.fn();

  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useState", <T>(key: string, init?: () => T): Ref<T> => {
    if (!states.has(key)) {
      states.set(key, ref(init ? init() : undefined) as Ref<unknown>);
    }
    return states.get(key) as Ref<T>;
  });
  vi.stubGlobal("$fetch", fetchMock);
  vi.stubGlobal("navigateTo", navigateToMock);
  vi.stubGlobal("useRouter", () => ({
    currentRoute: { value: { path: initialPath, fullPath: initialPath } },
  }));

  return { states, fetchMock, navigateToMock };
};
