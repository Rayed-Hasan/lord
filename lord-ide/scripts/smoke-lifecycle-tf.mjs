import { LifecycleService } from '../packages/lifecycle/dist/index.js';

process.env.PATH = 'C:\\Users\\INDIA\\AppData\\Local\\Temp\\tf-bin;' + process.env.PATH;

const root = 'C:/Users/INDIA/OneDrive/Desktop/lord/lord-ide/examples/lord-api';
const svc = new LifecycleService(root);
const run = await svc.createRun({ goal: 'e2e: terraform staging apply', actor: 'devin-smoke' });
await svc.captureChange(run.id);
console.log('run', run.id);

for (const [name, toolId, input] of [
  ['tf init', 'terraform.init', { cwd: 'terraform/staging' }],
  ['tf validate', 'terraform.validate', { cwd: 'terraform/staging' }],
  ['tf plan', 'terraform.plan', { cwd: 'terraform/staging', vars: { environment: 'staging', api_version: 'smoke-1' } }],
]) {
  const c = await svc.runCheck(run.id, { name, toolId, input });
  console.log(name, '→', c.resultStatus, c.exitCode ?? '', (c.error || '').slice(0, 100));
}

const appr = await svc.requestApproval(run.id, {
  environment: 'staging',
  summary: 'terraform apply staging (api_version=smoke-1)',
  toolId: 'terraform.apply',
  input: { cwd: 'terraform/staging', vars: { environment: 'staging', api_version: 'smoke-1' } },
});
console.log('approval', appr.decision);

try {
  await svc.executeApprovedAction(run.id, appr.id);
  console.log('FAIL: ran without approval');
} catch (e) {
  console.log('gate ok:', e.message.slice(0, 60));
}

const proof = await svc.createApprovalProof(run.id, appr.id, 'approved', 'smoke-reviewer');
await svc.decideApproval(run.id, appr.id, { decision: 'approved', approver: 'smoke-reviewer', proof });
const action = await svc.executeApprovedAction(run.id, appr.id);
console.log('action', action.status, action.exitCode, (action.error || '').slice(0, 100));

const proof = await svc.addProof(run.id, {
  kind: 'deployment',
  environment: 'staging',
  toolId: 'terraform.outputs',
  input: { cwd: 'terraform/staging' },
  target: 'terraform_data.staging_deployment',
});
console.log('proof', proof.status);

const done = await svc.completeRun(run.id, 'staging smoke applied');
console.log('run', done.status);
const fresh = await svc.getRun(run.id);
console.log('artifacts:', fresh.artifacts.length, 'actions:', fresh.actions.length, 'proof:', fresh.proof.length);
