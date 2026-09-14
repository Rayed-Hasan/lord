#!/usr/bin/env node
// LORD IDE — `lord` CLI entry point binary

import { LordCLI } from './lord-cli.js';

const cli = new LordCLI();
cli.run();
