#!/usr/bin/env node
// LORD IDE — `claw` CLI entrypoint
// Bridges to the native claw binary (Rust) or explains how to get it.

import { LordCLI } from '../index.js';

const cli = new LordCLI();
const args = process.argv.slice(2);

if (args.length === 0) {
  console.log('claw — the LORD terminal agent\n');
  console.log('Usage:');
  console.log('  claw "<request>"        Send a natural-language request');
  console.log('  claw doctor             Health-check the claw installation');
  console.log('  claw --help             Full claw help (native binary)\n');
  console.log('claw is powered by the claw-code Rust harness and supports');
  console.log('Anthropic, OpenAI, Ollama (local) and OpenAI-compatible providers.');
  process.exit(0);
}

process.exit(cli.runClaw(args));
