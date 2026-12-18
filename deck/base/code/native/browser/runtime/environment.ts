// Environment over the Web platform. A page has no process working directory or process environment, so the
// URL pathname and origin-scoped localStorage stand in for them, matching environment/directory and
// environment/variable. A missing variable reads as the empty string, so the public API stays total.
const environment = {
  currentDirectory: (): string => location.pathname,
  getVariable: (name: string): string => localStorage.getItem(name) ?? '',
}
