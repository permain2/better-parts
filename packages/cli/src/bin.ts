import { CliError, main } from "./index";

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    // Expected problems print one line. Anything else keeps its stack.
    process.stderr.write(`${error instanceof CliError || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? (error as Error).message : (error as Error).stack}\n`);
    process.exitCode = 1;
  },
);
