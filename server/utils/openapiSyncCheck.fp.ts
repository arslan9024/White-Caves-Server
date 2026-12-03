export function findMissingOpenApiPaths(
  registeredPaths: string[],
  openApiPaths: Record<string, unknown>,
): string[] {
  const documented = new Set(Object.keys(openApiPaths));
  return registeredPaths.filter((p: any) => !documented.has(p));
}
