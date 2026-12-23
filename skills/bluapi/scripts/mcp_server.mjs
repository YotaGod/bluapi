#!/usr/bin/env node
/**
 * bluapi Pure-Stdlib Node.js MCP Server (stdio JSON-RPC 2.0)
 * Exposes target safety preflight, secret redaction, artifact validation,
 * and report/inventory generation to MCP-compatible IDEs (Cursor, Claude Code,
 * Windsurf, Cline, Antigravity, etc.).
 */
import fs from 'node:fs';
import readline from 'node:readline';

import { redactSecrets } from './redact.mjs';
import { checkTargetSafety } from './safety-preflight.mjs';
import { validateArtifacts } from './validate-artifacts.mjs';
import { generateArtifactsFromConfig } from './render-report.mjs';

const TOOLS = [
  {
    name: 'bluapi_safety_preflight',
    description: 'Validate base URL and .env/env indicators before starting a test server or running API tests.',
    inputSchema: {
      type: 'object',
      required: ['baseUrl'],
      properties: {
        baseUrl: { type: 'string' },
        cwd: { type: 'string' },
        allowRemote: { type: 'boolean' },
        allowProduction: { type: 'boolean' },
      },
    },
  },
  {
    name: 'bluapi_redact',
    description: 'Redact auth headers, JWTs, API keys, cookies, PEM keys, and credentials from logs or test output.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' }, file: { type: 'string' }, in_place: { type: 'boolean' } },
    },
  },
  {
    name: 'bluapi_validate_artifacts',
    description: 'Validate api-inventory.md and run test (X).md consistency.',
    inputSchema: {
      type: 'object',
      required: ['inventoryPath', 'reportPath'],
      properties: { inventoryPath: { type: 'string' }, reportPath: { type: 'string' } },
    },
  },
  {
    name: 'bluapi_generate_report',
    description: 'Generate and validate api-inventory.md and numbered run test (X).md from run config & runner output.',
    inputSchema: {
      type: 'object',
      required: ['configPath'],
      properties: {
        configPath: { type: 'string' },
        runnerOutputPath: { type: 'string' },
        framework: { type: 'string' },
        outDir: { type: 'string' },
        runnerExitCode: { type: 'number' },
      },
    },
  },
];

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (rawLine) => {
  const line = rawLine.trim();
  if (!line) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  const id = req.id;
  if (id === undefined || id === null) return;
  const method = req.method || '';
  const params = req.params || {};

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'bluapi-mcp', version: '3.7.0' },
        },
      });
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      const name = params.name || '';
      const args = params.arguments || {};
      let out = '';
      if (name === 'bluapi_safety_preflight') {
        out = JSON.stringify(checkTargetSafety(args), null, 2);
      } else if (name === 'bluapi_redact') {
        if (args.file) {
          out = redactSecrets(fs.readFileSync(args.file, 'utf8'));
          if (args.in_place) fs.writeFileSync(args.file, out, 'utf8');
        } else {
          out = redactSecrets(args.text || '');
        }
      } else if (name === 'bluapi_validate_artifacts') {
        const errors = validateArtifacts({
          inventoryText: fs.readFileSync(args.inventoryPath, 'utf8'),
          reportText: fs.readFileSync(args.reportPath, 'utf8'),
        });
        out = JSON.stringify({ valid: errors.length === 0, errors }, null, 2);
      } else if (name === 'bluapi_generate_report') {
        const cfg = JSON.parse(fs.readFileSync(args.configPath, 'utf8'));
        const runnerRaw = args.runnerOutputPath && fs.existsSync(args.runnerOutputPath)
          ? fs.readFileSync(args.runnerOutputPath, 'utf8')
          : '';
        const res = generateArtifactsFromConfig(cfg, {
          runnerRaw,
          framework: args.framework || cfg.runnerFramework || 'auto',
          outDir: args.outDir || 'blu-result/bluapi',
          runnerExitCode: Number(args.runnerExitCode ?? 0),
        });
        out = JSON.stringify({
          mode: res.mode,
          inventoryPath: res.inventoryPath,
          reportPath: res.reportPath,
          overallStatus: res.aggregate?.overallStatus ?? null,
        }, null, 2);
      } else {
        throw new Error(`Unknown tool: ${name}`);
      }
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: out }], isError: false } });
    } else if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(err?.message || err) }], isError: true } });
  }
});
