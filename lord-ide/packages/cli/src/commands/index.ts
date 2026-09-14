// LORD IDE — CLI command registry

export interface CommandDefinition {
  name: string;
  description: string;
  action: (args: string[]) => Promise<void> | void;
}

export function printHelp(): void {
  console.log(`
LORD IDE CLI — Layer of Orchestrated Rational Development

USAGE
  lord <command> [options]

COMMANDS
  ask <prompt> [--agent <type>]   Chat once with an agent (architect|code|test|devops|research)
  chat                            Interactive agent REPL
  claw [args…]                    Run the native claw terminal agent (Rust)
  skills                          List available agent skills
  apis <query>                    Search the 1,800+ public API registry
  mcp list|start <id>|stop <id>   Manage MCP servers
  test <file>                     Run a test file via the LORD test runners
  help                            Show this help

EXAMPLES
  lord ask "design a rate limiter" --agent architect
  lord chat
  lord apis "weather"
  lord mcp list
`);
}

export const BUILTIN_COMMANDS: CommandDefinition[] = [
  {
    name: 'help',
    description: 'Show help',
    action: () => printHelp(),
  },
  {
    name: 'agent',
    description: 'Interact directly with a specified agent type',
    action: async (args) => {
      console.log(`[LORD Agent] Processing: ${args.join(' ')}`);
      console.log('Tip: use `lord ask "<prompt>" --agent <type>` or `lord chat`.');
    },
  },
  {
    name: 'test',
    description: 'Execute Playwright and container test suites',
    action: async (args) => {
      console.log(`[LORD Testing] Running test suite: ${args.join(' ')}`);
      console.log('Tip: use the Test panel in the IDE or `lord test <file>`.');
    },
  },
  {
    name: 'mcp',
    description: 'Inspect and manage active MCP connectors',
    action: async (args) => {
      console.log(`[LORD MCP] Managing connectors: ${args.join(' ')}`);
      console.log('Tip: use `lord mcp list` in the next release or the MCP Hub panel.');
    },
  },
];
