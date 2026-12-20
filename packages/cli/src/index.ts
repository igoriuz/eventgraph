#!/usr/bin/env node
import { Command } from 'commander';
import { registerInitCommand } from './commands/init.js';
import { registerQueryCommand } from './commands/query.js';
import { registerImpactCommand } from './commands/impact.js';
import { registerValidateCommand } from './commands/validate.js';
import { registerViewCommand } from './commands/view.js';
import { registerListCommand } from './commands/list.js';
import { registerAddCommand } from './commands/add.js';
import { registerConnectCommand } from './commands/connect.js';
import { registerCheckCommand } from './commands/check.js';
import { registerTracesCommand } from './commands/traces.js';
import { registerContractCommand } from './commands/contract.js';
import { registerQuintCommand } from './commands/quint.js';
import { registerSliceCommand } from './commands/slice.js';
import { registerVerifyCommand } from './commands/verify.js';
import { registerApplyCommand } from './commands/apply.js';
import { registerMigrateCommand } from './commands/migrate.js';
import { registerScaffoldCommand } from './commands/scaffold.js';
import { printGuide, registerGuideCommand } from './commands/guide.js';
import { registerAgentSetupCommand } from './commands/agent-setup.js';
import { cliVersion } from './util.js';

const program = new Command();

program
  .name('eventgraph')
  .description('Event modelling you can check')
  .version(cliVersion());

registerInitCommand(program);
registerQueryCommand(program);
registerImpactCommand(program);
registerValidateCommand(program);
registerViewCommand(program);
registerListCommand(program);
registerAddCommand(program);
registerConnectCommand(program);
registerCheckCommand(program);
registerTracesCommand(program);
registerContractCommand(program);
registerQuintCommand(program);
registerSliceCommand(program);
registerVerifyCommand(program);
registerApplyCommand(program);
registerMigrateCommand(program);
registerScaffoldCommand(program);
registerGuideCommand(program);
registerAgentSetupCommand(program);

// An agent that only knows the name runs the bare command first; it gets the
// guide rather than a list of flags. Not a root action: that would turn an
// unknown command into "too many arguments".
if (process.argv.length <= 2) printGuide(false);
else program.parse();
