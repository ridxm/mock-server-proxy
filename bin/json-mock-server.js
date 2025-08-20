#!/usr/bin/env node
import { Command } from "commander";
import { startServer } from "../src/server.js";

const program = new Command();

program
  .name("json-mock-server")
  .description("Lightweight local API mock + proxy server")
  .version("0.1.0")
  .requiredOption("--dir <path>", "mocks directory")
  .option("--port <number>", "port", "5050")
  .option("--proxy <url>", "proxy base url")
  .option("--record", "record proxy responses", false)
  .option("--latency <ms>", "global latency in ms", "0")
  .option("--verbose", "verbose logs", false)
  .option("--watch", "watch for file changes", false);

program.parse(process.argv);
const opts = program.opts();

startServer({
  dir: opts.dir,
  port: Number(opts.port),
  proxy: opts.proxy,
  record: Boolean(opts.record),
  latency: Number(opts.latency),
  verbose: Boolean(opts.verbose),
  watch: Boolean(opts.watch)
});
