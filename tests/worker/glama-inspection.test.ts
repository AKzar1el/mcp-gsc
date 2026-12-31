import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import worker from '../../src/entrypoint';
import { type Env } from '../../src/index';

type InspectionEnv = Env & {
  GLAMA_INSPECTION_MODE?: string;
};

const workerEnv = env as unknown as InspectionEnv;
const protocolVersion = '2025-06-18';
const modernProtocolVersion = '2026-07-28';

function request(body: Record<string, unknown>) {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': protocolVersion,
  });

  return new Request('https://worker.example/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function modernRequest(method: string, body: Record<string, unknown>) {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': modernProtocolVersion,
    'Mcp-Method': method,
  });

  return new Request('https://worker.example/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function modernParams() {
  return {
    _meta: {
      'io.modelcontextprotocol/protocolVersion': modernProtocolVersion,
      'io.modelcontextprotocol/clientCapabilities': {},
      'io.modelcontextprotocol/clientInfo': {
        name: 'mcp-gsc-modern-regression',
        version: '1.0.0',
      },
    },
  };
}

async function callWorker(req: Request, runtimeEnv: InspectionEnv) {
  return (worker as unknown as {
    fetch(
      request: Request,
      env: InspectionEnv,
      ctx: ExecutionContext,
    ): Promise<Response>;
  }).fetch(req, runtimeEnv, {} as ExecutionContext);
}

async function readJsonRpc(response: Response) {
  const text = await response.text();
  const dataLines = text
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice('data: '.length));
  return JSON.parse(dataLines.length ? dataLines.join('') : text) as Record<string, unknown>;
}

describe('Glama inspection mode', () => {
  it('allows unauthenticated discovery only when explicitly enabled', async () => {
    const initialize = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion,
        capabilities: {},
        clientInfo: { name: 'glama-inspector', version: '1.0.0' },
      },
    };

    const normal = await callWorker(request(initialize), workerEnv);
    expect(normal.status).toBe(401);

    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
    };
    const initialized = await callWorker(request(initialize), inspectionEnv);
    expect(initialized.status).toBe(200);
    expect(initialized.headers.get('mcp-session-id')).toBeNull();
    const initializeEnvelope = await readJsonRpc(initialized);
    expect(initializeEnvelope).toHaveProperty('result');
    const instructions = (initializeEnvelope.result as { instructions?: string }).instructions;
    expect(instructions).toBeDefined();
    expect(instructions!.length).toBeLessThanOrEqual(512);
    expect(instructions).toContain('sites.list');
    expect(instructions).toContain('has_more');
    expect(instructions).toContain('indexing.list_pages');
    expect(instructions).toContain('urls.inspect');
    expect(instructions).toContain('JobPosting');

    const listed = await callWorker(
      request({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      inspectionEnv,
    );
    expect(listed.status).toBe(200);
    const envelope = await readJsonRpc(listed);
    const tools = (envelope.result as { tools: Array<{ name: string }> }).tools;
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        'server.capabilities',
        'sites.list',
        'analytics.query',
        'insights.page_queries',
        'insights.query_pages',
        'urls.inspect',
        'reports.weekly_digest',
        'indexing.request',
      ]),
    );

    const dataCall = await callWorker(
      request(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'sites.list', arguments: {} },
        },
      ),
      inspectionEnv,
    );
    const dataEnvelope = await readJsonRpc(dataCall);
    const dataText = JSON.stringify(dataEnvelope);
    expect(dataText).toContain('Not authenticated');
    expect(dataText).toContain("connector or app settings");
    expect(dataText).not.toContain('Settings → Connectors');
  });

  it('advertises regex patterns all MCP clients can compile without implicit flags', async () => {
    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
    };
    const response = await callWorker(
      request({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      inspectionEnv,
    );
    expect(response.status).toBe(200);
    const envelope = await readJsonRpc(response);
    expect(envelope).not.toHaveProperty('error');
    const tools = (envelope.result as {
      tools: Array<{ name: string; inputSchema?: unknown; outputSchema?: unknown }>;
    }).tools;
    let patternCount = 0;
    const checkPatterns = (value: unknown, location: string): void => {
      if (Array.isArray(value)) {
        value.forEach((entry, index) => checkPatterns(entry, `${location}[${index}]`));
      } else if (value && typeof value === 'object') {
        for (const [key, entry] of Object.entries(value)) {
          const childLocation = `${location}.${key}`;
          if (key === 'pattern' && typeof entry === 'string') {
            // JSON Schema has no regex-flags property; clients may use new RegExp(pattern).
            expect(() => new RegExp(entry), childLocation).not.toThrow();
            // Without the u flag, \p{...} silently changes meaning rather than throwing.
            expect(entry, childLocation).not.toMatch(/\\[pP]\{/);
            patternCount += 1;
          } else {
            checkPatterns(entry, childLocation);
          }
        }
      }
    };
    for (const tool of tools) {
      checkPatterns(tool.inputSchema, `${tool.name}.inputSchema`);
      checkPatterns(tool.outputSchema, `${tool.name}.outputSchema`);
    }
    expect(patternCount).toBeGreaterThan(0);
  });

  it('advertises the complete observed content-decay evidence in tools/list', async () => {
    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
      GSC_ACCESS_MODE: 'readonly',
    };
    const reply = await callWorker(
      request({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      inspectionEnv,
    );
    expect(reply.status).toBe(200);
    const envelope = await readJsonRpc(reply);
    const tools = (envelope.result as {
      tools: Array<{ name: string; outputSchema?: { properties: Record<string, unknown>; required: string[] } }>;
    }).tools;
    const schema = tools.find((tool) => tool.name === 'insights.content_decay')?.outputSchema;
    expect(schema?.required).toEqual(expect.arrayContaining([
      'observed_click_loss', 'observed_click_gain', 'observed_decay_by_classification',
    ]));
    expect(schema?.properties.observed_click_gain).toMatchObject({
      properties: { all_gaining_pages: { type: 'number' }, gaining_page_count: { type: 'integer' } },
    });
    expect(schema?.properties.observed_decay_by_classification).toMatchObject({
      properties: {
        likely_decay: { properties: { page_count: { type: 'integer' }, click_loss: { type: 'number' } } },
        weak_insufficient_evidence: { properties: { page_count: { type: 'integer' }, click_loss: { type: 'number' } } },
        improving_visibility_with_click_volatility: { properties: { page_count: { type: 'integer' }, click_loss: { type: 'number' } } },
      },
    });
  });

  it('advertises bounded incident change-point observations in tools/list', async () => {
    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
      GSC_ACCESS_MODE: 'readonly',
    };
    const reply = await callWorker(
      request({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      inspectionEnv,
    );
    expect(reply.status).toBe(200);
    const envelope = await readJsonRpc(reply);
    expect(envelope).not.toHaveProperty('error');
    const tools = (envelope.result as {
      tools: Array<{ name: string; outputSchema?: { properties: Record<string, unknown> } }>;
    }).tools;
    const schema = tools.find((tool) => tool.name === 'diagnostics.incident_timeline')?.outputSchema;
    const observationItems = { properties: { date: { type: 'string' }, impressions: { type: 'number' } } };
    expect(schema?.properties.change_points).toMatchObject({
      maxItems: 4,
      items: {
        required: expect.arrayContaining(['preceding_observations', 'following_observations']),
        properties: {
          preceding_observations: { minItems: 3, maxItems: 3, items: observationItems },
          following_observations: { minItems: 2, maxItems: 2, items: observationItems },
        },
      },
    });
  });

  it('exposes guided prompts through the client-facing MCP protocol without provider access', async () => {
    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
    };

    const listed = await callWorker(
      request({ jsonrpc: '2.0', id: 1, method: 'prompts/list' }),
      inspectionEnv,
    );
    expect(listed.status).toBe(200);
    const listedEnvelope = await readJsonRpc(listed);
    expect(listedEnvelope).not.toHaveProperty('error');
    const prompts = (listedEnvelope.result as {
      prompts: Array<{ name: string; description?: string }>;
    }).prompts;
    const names = prompts.map((prompt) => prompt.name);
    expect(names.length).toBeGreaterThanOrEqual(17);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining([
      'gsc-property-readiness-review',
      'gsc-weekly-client-report',
      'gsc-visibility-incident-review',
      'gsc-sitemap-health-review',
      'gsc-content-decay-review',
    ]));
    expect(prompts.every((prompt) => Boolean(prompt.description?.trim()))).toBe(true);

    const retrieved = await callWorker(
      request({
        jsonrpc: '2.0',
        id: 2,
        method: 'prompts/get',
        params: { name: 'gsc-property-readiness-review', arguments: {} },
      }),
      inspectionEnv,
    );
    expect(retrieved.status).toBe(200);
    const retrievedEnvelope = await readJsonRpc(retrieved);
    expect(retrievedEnvelope).not.toHaveProperty('error');
    expect(JSON.stringify(retrievedEnvelope.result)).toContain('sites.list');
    const incident = await callWorker(
      request({
        jsonrpc: '2.0',
        id: 3,
        method: 'prompts/get',
        params: { name: 'gsc-visibility-incident-review', arguments: {
          site_url: 'sc-domain:example.com',
          baseline_start_date: '2026-10-01', baseline_end_date: '2026-10-07',
          incident_start_date: '2026-10-08', incident_end_date: '2026-10-14',
          countries: 'deu,AUT', devices: 'mobile,tablet',
        } },
      }),
      inspectionEnv,
    );
    const incidentEnvelope = await readJsonRpc(incident);
    expect(incidentEnvelope).not.toHaveProperty('error');
    expect(JSON.stringify(incidentEnvelope.result)).toContain('diagnostics.incident_timeline');
    expect(JSON.stringify(incidentEnvelope.result)).toContain('diagnostics.query_page_shift');
    expect(JSON.stringify(incidentEnvelope.result)).toContain('preceding_observations and following_observations');
    expect(JSON.stringify(incidentEnvelope.result)).toContain('not necessarily the first changed day');
    const segmentIncident = await callWorker(
      request({
        jsonrpc: '2.0',
        id: 33,
        method: 'prompts/get',
        params: { name: 'gsc-visibility-incident-review', arguments: {
          site_url: 'sc-domain:example.com',
          baseline_start_date: '2026-10-01', baseline_end_date: '2026-10-03',
          incident_start_date: '2026-10-11', incident_end_date: '2026-10-13',
          search_type: 'webMultimodal', page_contains: '/de/', countries: 'deu,AUT', shift_detail: 'device',
        } },
      }),
      inspectionEnv,
    );
    expect(segmentIncident.status).toBe(200);
    const segmentEnvelope = await readJsonRpc(segmentIncident);
    expect(segmentEnvelope).not.toHaveProperty('error');
    const segmentGuidance = (segmentEnvelope.result as {
      messages: Array<{ content: { text: string } }>;
    }).messages[0].content.text;
    const [segmentTimeline, segmentCompare] = segmentGuidance.split('\n')
      .filter((line) => line.startsWith('{')).map((line) => JSON.parse(line));
    expect(segmentCompare).toMatchObject({
      dimension: 'device', search_type: 'webMultimodal', data_state: 'final',
      start_date_a: '2026-10-11', end_date_a: '2026-10-13',
      start_date_b: '2026-10-01', end_date_b: '2026-10-03',
      dimension_filter_groups: segmentTimeline.dimension_filter_groups,
    });
    expect(segmentGuidance).toContain('two initial Analytics reads');
    expect(segmentGuidance).not.toContain('diagnostics.query_page_shift');
    const decay = await callWorker(
      request({
        jsonrpc: '2.0',
        id: 4,
        method: 'prompts/get',
        params: { name: 'gsc-content-decay-review', arguments: {
          site_url: 'sc-domain:example.com', compare_days: '14',
          page_contains: '/de/', countries: 'deu,AUT', devices: 'mobile,tablet',
          classification_filter: 'likely_decay', min_click_loss: '20',
        } },
      }),
      inspectionEnv,
    );
    expect(decay.status).toBe(200);
    const decayEnvelope = await readJsonRpc(decay);
    expect(decayEnvelope).not.toHaveProperty('error');
    const guidance = (decayEnvelope.result as {
      messages: Array<{ content: { text: string } }>;
    }).messages[0].content.text;
    expect(guidance).toContain('insights.content_decay');
    expect(guidance).toContain('preliminary_data_possible');
    expect(guidance).toContain('"compare_days":14');
    expect(guidance).toContain('"min_click_loss":20');
    expect(guidance).toContain('"countries":["DEU","AUT"]');
    expect(guidance).toContain('"devices":["mobile","tablet"]');
  });

  it('serves the MCP 2026-07-28 stateless lifecycle without initialize', async () => {
    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
    };

    const discovered = await callWorker(
      modernRequest('server/discover', {
        jsonrpc: '2.0',
        id: 1,
        method: 'server/discover',
        params: modernParams(),
      }),
      inspectionEnv,
    );
    expect(discovered.status).toBe(200);
    expect(discovered.headers.get('mcp-session-id')).toBeNull();
    const discoverEnvelope = await readJsonRpc(discovered);
    expect(discoverEnvelope).toHaveProperty('result');
    const discoverResult = discoverEnvelope.result as {
      _meta?: Record<string, unknown>;
      supportedVersions?: string[];
    };
    expect(discoverResult.supportedVersions).toContain(modernProtocolVersion);
    expect(discoverResult._meta?.['io.modelcontextprotocol/serverInfo']).toMatchObject({
      name: 'mcp-gsc',
    });

    const listed = await callWorker(
      modernRequest('tools/list', {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: modernParams(),
      }),
      inspectionEnv,
    );
    expect(listed.status).toBe(200);
    expect(listed.headers.get('mcp-session-id')).toBeNull();
    const listEnvelope = await readJsonRpc(listed);
    const result = listEnvelope.result as {
      _meta?: Record<string, unknown>;
      resultType?: string;
      tools: Array<{ name: string }>;
    };
    expect(result.resultType).toBe('complete');
    expect(result._meta?.['io.modelcontextprotocol/serverInfo']).toMatchObject({
      name: 'mcp-gsc',
    });
    expect(result.tools.map((tool) => tool.name)).toContain('analytics.query');
  });

  it('rejects a modern MCP request that omits MCP-Protocol-Version', async () => {
    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
    };
    const missingVersionHeader = new Request('https://worker.example/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'Mcp-Method': 'server/discover',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 7,
        method: 'server/discover',
        params: modernParams(),
      }),
    });

    const response = await callWorker(missingVersionHeader, inspectionEnv);
    expect(response.status).toBe(400);
    const envelope = await readJsonRpc(response);
    expect(envelope).toMatchObject({
      jsonrpc: '2.0',
      id: 7,
      error: {
        code: -32020,
      },
    });
  });

  it('keeps legacy initialization compatible when no protocol header is sent', async () => {
    const inspectionEnv: InspectionEnv = {
      ...workerEnv,
      GLAMA_INSPECTION_MODE: 'true',
    };
    const legacyWithoutVersionHeader = new Request('https://worker.example/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 8,
        method: 'initialize',
        params: {
          protocolVersion,
          capabilities: {},
          clientInfo: { name: 'legacy-no-version-header', version: '1.0.0' },
        },
      }),
    });

    const response = await callWorker(legacyWithoutVersionHeader, inspectionEnv);
    expect(response.status).toBe(200);
    const envelope = await readJsonRpc(response);
    expect(envelope).toHaveProperty('result');
  });
});
