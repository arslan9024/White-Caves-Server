export function findUndocumentedModels(
  prismaModels: string[],
  erdContent: string,
): string[] {
  return prismaModels.filter((model: any) => !erdContent.includes(model));
}
