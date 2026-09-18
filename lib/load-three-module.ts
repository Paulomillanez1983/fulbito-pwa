let threeModulePromise: Promise<typeof import("three")> | null = null;

export function loadThreeModule() {
  threeModulePromise ??= import("three");
  return threeModulePromise;
}
