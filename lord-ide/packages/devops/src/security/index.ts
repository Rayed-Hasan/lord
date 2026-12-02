// LORD IDE — Container & IaC Security Scanning (@lord/devops)
// Native wrappers & parsers for Trivy (images/fs/misconfig), Checkov (IaC), and Syft (SBOM).

import type { CommandExecutor } from '../terraform/index.js';

export interface SecurityFinding {
  id: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN' | string;
  target: string;
  packageName?: string;
  installedVersion?: string;
  fixedVersion?: string;
  scanner: 'trivy' | 'checkov';
}

export interface SecurityScanReport {
  scanner: 'trivy' | 'checkov';
  totalFindings: number;
  bySeverity: Record<string, number>;
  findings: SecurityFinding[];
}

export interface SbomSummary {
  format: 'cyclonedx-json' | 'spdx-json';
  packageCount: number;
  rawJson: string;
}

/** Parse `trivy ... --format json` output into a normalized SecurityScanReport. */
export function parseTrivyJson(jsonText: string): SecurityScanReport {
  const parsed = JSON.parse(jsonText) as {
    Results?: Array<{
      Target?: string;
      Vulnerabilities?: Array<Record<string, unknown>>;
      Misconfigurations?: Array<Record<string, unknown>>;
    }>;
  };
  const findings: SecurityFinding[] = [];
  const bySeverity: Record<string, number> = {};

  for (const result of parsed.Results ?? []) {
    const target = result.Target ?? '';
    for (const v of result.Vulnerabilities ?? []) {
      const sev = String(v['Severity'] ?? 'UNKNOWN').toUpperCase();
      bySeverity[sev] = (bySeverity[sev] ?? 0) + 1;
      findings.push({
        id: String(v['VulnerabilityID'] ?? ''),
        title: String(v['Title'] ?? v['VulnerabilityID'] ?? ''),
        severity: sev,
        target,
        ...(v['PkgName'] !== undefined ? { packageName: String(v['PkgName']) } : {}),
        ...(v['InstalledVersion'] !== undefined ? { installedVersion: String(v['InstalledVersion']) } : {}),
        ...(v['FixedVersion'] !== undefined ? { fixedVersion: String(v['FixedVersion']) } : {}),
        scanner: 'trivy',
      });
    }
    for (const m of result.Misconfigurations ?? []) {
      const sev = String(m['Severity'] ?? 'UNKNOWN').toUpperCase();
      bySeverity[sev] = (bySeverity[sev] ?? 0) + 1;
      findings.push({
        id: String(m['ID'] ?? ''),
        title: String(m['Title'] ?? ''),
        severity: sev,
        target,
        scanner: 'trivy',
      });
    }
  }

  return { scanner: 'trivy', totalFindings: findings.length, bySeverity, findings };
}

/** Parse `checkov -o json` output into a normalized SecurityScanReport. */
export function parseCheckovJson(jsonText: string): SecurityScanReport {
  const parsed = JSON.parse(jsonText) as
    | { results?: { failed_checks?: Array<Record<string, unknown>> } }
    | Array<{ results?: { failed_checks?: Array<Record<string, unknown>> } }>;
  const blocks = Array.isArray(parsed) ? parsed : [parsed];
  const findings: SecurityFinding[] = [];
  const bySeverity: Record<string, number> = {};

  for (const block of blocks) {
    for (const chk of block.results?.failed_checks ?? []) {
      const sev = String(chk['severity'] ?? 'MEDIUM').toUpperCase();
      bySeverity[sev] = (bySeverity[sev] ?? 0) + 1;
      findings.push({
        id: String(chk['check_id'] ?? ''),
        title: String(chk['check_name'] ?? ''),
        severity: sev,
        target: String(chk['file_path'] ?? ''),
        scanner: 'checkov',
      });
    }
  }

  return { scanner: 'checkov', totalFindings: findings.length, bySeverity, findings };
}

/** Security scanning service for Trivy, Checkov, and Syft. */
export class SecurityScannerService {
  constructor(private readonly executor: CommandExecutor) {}

  public async trivyScanImage(
    cwd: string,
    image: string,
    severities: string[] = ['CRITICAL', 'HIGH'],
  ): Promise<SecurityScanReport> {
    const res = await this.executor.exec(
      'trivy',
      ['image', '--format', 'json', '--severity', severities.join(','), image],
      { cwd },
    );
    if (!res.stdout.trim()) throw new Error(res.stderr || `trivy image failed (${res.exitCode})`);
    return parseTrivyJson(res.stdout);
  }

  public async trivyScanFs(cwd: string, targetPath = '.'): Promise<SecurityScanReport> {
    const res = await this.executor.exec('trivy', ['fs', '--format', 'json', targetPath], { cwd });
    if (!res.stdout.trim()) throw new Error(res.stderr || `trivy fs failed (${res.exitCode})`);
    return parseTrivyJson(res.stdout);
  }

  public async trivyScanConfig(cwd: string, targetPath = '.'): Promise<SecurityScanReport> {
    const res = await this.executor.exec('trivy', ['config', '--format', 'json', targetPath], { cwd });
    if (!res.stdout.trim()) throw new Error(res.stderr || `trivy config failed (${res.exitCode})`);
    return parseTrivyJson(res.stdout);
  }

  public async checkovScan(cwd: string, directory = '.'): Promise<SecurityScanReport> {
    const res = await this.executor.exec('checkov', ['-d', directory, '-o', 'json', '--quiet'], { cwd });
    if (!res.stdout.trim()) throw new Error(res.stderr || `checkov failed (${res.exitCode})`);
    return parseCheckovJson(res.stdout);
  }

  public async syftGenerateSbom(
    cwd: string,
    target: string,
    format: 'cyclonedx-json' | 'spdx-json' = 'cyclonedx-json',
  ): Promise<SbomSummary> {
    const res = await this.executor.exec('syft', [target, '-o', format], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `syft failed (${res.exitCode})`);
    const parsed = JSON.parse(res.stdout) as { components?: unknown[]; packages?: unknown[] };
    const packageCount = parsed.components?.length ?? parsed.packages?.length ?? 0;
    return { format, packageCount, rawJson: res.stdout };
  }
}
