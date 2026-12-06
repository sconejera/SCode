import { dataDirectory } from "@scode/platform/data-dir";

export async function developerCommand(args: string[]): Promise<number> {
  console.log("Developer command placeholder");
  return 0;
}

export const runCommand = developerCommand;
