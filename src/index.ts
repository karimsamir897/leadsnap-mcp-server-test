import { makeOAuthConsent } from './app';
import { McpAgent } from 'agents/mcp';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import OAuthProvider from '@cloudflare/workers-oauth-provider';
import { z } from 'zod';
import type { ExportedHandler } from '@cloudflare/workers-types';

// ── Inline API client — no SDK dependency ─────────────────────────────────────

const ENV_BASE_URLS: Record<string, string> = {
  Staging: 'https://staging.crmthrive.com',
  Thrive: 'https://app.crmthrive.com',
  Leadsnap: 'https://app.leadsnap.com',
};

class ApiClient {
  private baseUrl: string;
  private headers: Record<string, string>;

  constructor(bearerToken: string, environment: string) {
    this.baseUrl = ENV_BASE_URLS[environment] ?? ENV_BASE_URLS['Leadsnap'];
    this.headers = {
      Authorization: `Bearer ${bearerToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  async get(path: string, params?: Record<string, unknown>) {
    const url = new URL(path, this.baseUrl);
    if (params) {
      for (const [key, val] of Object.entries(params)) {
        if (val !== undefined && val !== null) url.searchParams.set(key, String(val));
      }
    }
    const res = await fetch(url.toString(), { method: 'GET', headers: this.headers });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${await res.text()}`);
    return res.json();
  }

  async post(path: string, body?: unknown) {
    const res = await fetch(new URL(path, this.baseUrl).toString(), {
      method: 'POST',
      headers: this.headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${await res.text()}`);
    return res.json();
  }

  async patch(path: string, body?: unknown) {
    const res = await fetch(new URL(path, this.baseUrl).toString(), {
      method: 'PATCH',
      headers: this.headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${await res.text()}`);
    return res.json();
  }
}

// ── MCP server ────────────────────────────────────────────────────────────────

type MCPProps = {
  clientProps: { bearerToken?: string; environment?: string };
};

const serverConfig: ServerConfig = {
  orgName: 'ThriveMcp',
  instructionsUrl: undefined,
  logoUrl: undefined,
  clientProperties: [
    {
      key: 'bearerToken',
      label: 'Bearer Token',
      description:
        'Authenticate using a Sanctum bearer token. Use @unauthenticated on a route method to mark public endpoints.',
      required: true,
      default: undefined,
      placeholder: 'My Bearer Token',
      type: 'password',
    },
    {
      key: 'environment',
      label: 'Environment',
      description: 'The environment to use for the client',
      required: false,
      default: 'Leadsnap',
      placeholder: 'Leadsnap',
      type: 'select',
      options: [
        { label: 'Leadsnap', value: 'Leadsnap' },
        { label: 'Thrive', value: 'Thrive' },
        { label: 'Staging', value: 'Staging' },
      ],
    },
  ],
};

const asText = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
});

const asError = (err: unknown) => ({
  content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
  isError: true as const,
});

export class MyMCP extends McpAgent<Env, unknown, MCPProps> {
  #resolveServer!: (server: McpServer) => void;
  #rejectServer!: (error: unknown) => void;
  server: Promise<McpServer> = new Promise<McpServer>((resolve, reject) => {
    this.#resolveServer = resolve;
    this.#rejectServer = reject;
  });

  async init() {
    try {
      if (this.props == null) throw new Error('MCP props are not initialized');

      const { bearerToken = '', environment = 'Leadsnap' } = this.props.clientProps;
      const api = new ApiClient(bearerToken, environment);

      const server = new McpServer(
        { name: 'thrive_mcp_api', version: '0.5.0' },
        { capabilities: { tools: {}, logging: {} } },
      );

      // ── Heatmaps ─────────────────────────────────────────────────────────────

      server.tool(
        'list_heatmaps',
        'Returns a paginated list of heatmaps. Supports filtering by status, keyword, location, date range, and more.',
        {
          'filter[status]': z.string().optional().describe('queue | in_progress | completed | incomplete | failed'),
          'filter[keyword]': z.string().optional(),
          'filter[location_id]': z.number().optional(),
          'filter[business_name]': z.string().optional(),
          'filter[google_place_id]': z.string().optional(),
          'filter[search_type]': z.string().optional().describe('google_maps | local_pack'),
          'filter[tag]': z.string().optional(),
          'filter[company_id]': z.number().optional(),
          'filter[created_at][date]': z.string().optional().describe(
            'today | yesterday | this_week | last_week | last_7_days | last_30_days | last_90_days | this_month | last_month | this_quarter | last_quarter | this_year | year_to_date | last_year | all_time',
          ),
          'filter[created_at][start_date]': z.string().optional().describe('YYYY-MM-DD'),
          'filter[created_at][end_date]': z.string().optional().describe('YYYY-MM-DD'),
          page: z.number().optional(),
          per_page: z.number().optional(),
          sort: z.string().optional().describe(
            'Prefix with - for descending. Accepted: created_at, average, top_3_points, top_3_position, top_3_percentage, keyword, business_name, average_position, market_share, etc.',
          ),
          search: z.string().optional(),
        },
        async (args) => {
          try {
            return asText(await api.get('/public/api/v1/heatmaps', args));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'retrieve_heatmap',
        'Returns full details of a single heatmap including grid points, place info, and ranking statistics.',
        { heatmap_id: z.number().describe('The heatmap ID') },
        async ({ heatmap_id }) => {
          try {
            return asText(await api.get(`/public/api/v1/heatmaps/${heatmap_id}`));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'create_heatmap',
        'Creates one or more heatmaps. Each combination of keyword × search_type generates a separate heatmap.',
        {
          place_id: z.string().describe('Google Place ID of the business'),
          lat: z.number().describe('Latitude of the grid center'),
          lng: z.number().describe('Longitude of the grid center'),
          keyword: z.array(z.string()).describe('Keywords to track'),
          search_type: z.array(z.string()).describe('Search types: google_maps | local_pack'),
          grid_size: z.number().nullable().describe('Grid points per side (e.g. 7 = 7×7), max 13'),
          grid_radius: z.number().describe('Radius between grid points in the chosen unit'),
          distanceType: z.string().describe('Unit for the radius: km | mi | m'),
          points: z.array(z.object({ lat: z.number(), lng: z.number() }).nullable()).optional()
            .describe('Pre-computed grid points (max 169). If provided, grid_size and grid_radius are ignored.'),
        },
        async (args) => {
          try {
            return asText(await api.post('/public/api/v1/heatmaps', args));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'retrieve_heatmap_competitors',
        'Returns aggregated ranking statistics for all competitor businesses found across the grid points of a heatmap.',
        { heatmap_id: z.number().describe('The heatmap ID') },
        async ({ heatmap_id }) => {
          try {
            return asText(await api.get(`/public/api/v1/heatmaps/${heatmap_id}/competitors`));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'retrieve_heatmap_point',
        'Returns details for a single grid point within a heatmap, including coordinates, rank, and surrounding place rankings.',
        {
          point_id: z.number().describe('The grid point ID'),
          heatmap_id: z.number().describe('The ID of the heatmap this point belongs to'),
        },
        async ({ point_id, heatmap_id }) => {
          try {
            return asText(await api.get(`/public/api/v1/heatmaps/${heatmap_id}/points/${point_id}`));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'generate_grid_points',
        'Returns computed grid point coordinates for a given configuration without creating a heatmap. Use to preview a grid or obtain the points array for create_heatmap or create_schedule.',
        {
          lat: z.number().describe('Latitude of the grid center'),
          lng: z.number().describe('Longitude of the grid center'),
          grid_size: z.number().describe('Grid points per side (e.g. 7 = 7×7), max 13'),
          grid_radius: z.number().describe('Spacing between points in meters (e.g. 1000 = 1 km, 1609 ≈ 1 mile)'),
          polygon: z.record(z.string(), z.unknown()).nullable().optional()
            .describe('Optional polygon to clip the grid — only points inside it are returned'),
        },
        async (args) => {
          try {
            return asText(await api.post('/public/api/v1/heatmap/grid-points', args));
          } catch (e) { return asError(e); }
        },
      );

      // ── Locations ─────────────────────────────────────────────────────────────

      server.tool(
        'list_locations',
        'Returns a paginated list of Google Business Profile locations for the authenticated account.',
        {
          'filter[location_name]': z.string().optional(),
          'filter[address]': z.string().optional(),
          'filter[city]': z.string().optional(),
          'filter[state]': z.string().optional(),
          'filter[zip_code]': z.string().optional(),
          'filter[place_id]': z.string().optional(),
          'filter[primary_category]': z.string().optional(),
          'filter[id]': z.number().optional(),
          page: z.number().optional(),
          per_page: z.number().optional(),
          sort: z.string().optional().describe(
            'Prefix with - for descending. Accepted: location_name, address, city, state, zip_code, primary_category, review_count, ave_review_rating, created_at, etc.',
          ),
        },
        async (args) => {
          try {
            return asText(await api.get('/public/api/v1/heatmaps/locations', args));
          } catch (e) { return asError(e); }
        },
      );

      // ── Schedules ─────────────────────────────────────────────────────────────

      server.tool(
        'list_schedules',
        'Returns a paginated list of heatmap schedules. Supports filtering by status, keyword, location, repeat type, and more.',
        {
          'filter[status]': z.string().optional().describe('active | paused'),
          'filter[keyword]': z.string().optional(),
          'filter[location_id]': z.number().optional(),
          'filter[name]': z.string().optional(),
          'filter[place_id]': z.number().optional(),
          'filter[repeat_type]': z.string().optional().describe('week | month | custom-day | custom-week | custom-month'),
          'filter[repeat_on]': z.number().optional(),
          'filter[repeat_every]': z.number().optional(),
          'filter[company_id]': z.number().optional(),
          'filter[google_place_id]': z.string().optional(),
          'filter[created_at][start_date]': z.string().optional().describe('YYYY-MM-DD'),
          'filter[created_at][end_date]': z.string().optional().describe('YYYY-MM-DD'),
          page: z.number().optional(),
          per_page: z.number().optional(),
          sort: z.string().optional().describe(
            'Prefix with - for descending. Accepted: created_at, name, status, scheduled_at, last_schedule_ran_at, repeat_type, repeat_every, place_id, location_id.',
          ),
          search: z.string().optional(),
        },
        async (args) => {
          try {
            return asText(await api.get('/public/api/v1/heatmap/schedules', args));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'retrieve_schedule',
        'Returns full details of a single heatmap schedule including its configuration and next run time.',
        { schedule_id: z.number().describe('The schedule ID') },
        async ({ schedule_id }) => {
          try {
            return asText(await api.get(`/public/api/v1/heatmap/schedules/${schedule_id}`));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'create_schedule',
        'Creates a new automated heatmap schedule that runs heatmaps on a recurring interval (weekly, monthly, or custom).',
        {
          heatmap_config: z.object({
            name: z.string().describe('Schedule name'),
            place_id: z.number().describe('The heatmap place ID (numeric ID from list_locations)'),
            grid_points: z.array(z.object({ lat: z.number(), lng: z.number() }).nullable())
              .describe('Grid point coordinates (min 1, max 169). Use generate_grid_points to compute these.'),
            keywords: z.array(z.string()).describe('Keywords to search'),
            lat: z.number().optional().describe('Grid center latitude (informational)'),
            lng: z.number().optional().describe('Grid center longitude (informational)'),
            location_id: z.number().optional(),
            lead_source_id: z.number().optional(),
          }),
          schedule_config: z.object({
            repeat_type: z.string().describe('week | month | custom-day | custom-week | custom-month'),
            repeat_on: z.number().optional().describe('For week: day of week (1=Mon–7=Sun). For month: day of month (1–31).'),
            repeat_every: z.number().optional().describe('Interval for custom-* types (≥ 1). Ignored for week and month.'),
            schedule_hour_minute: z.string().optional().describe('Time of day in HH:MM 24-hour format, defaults to 12:00'),
            timezone: z.string().optional().describe('IANA timezone e.g. America/New_York. Defaults to UTC.'),
          }),
        },
        async (args) => {
          try {
            return asText(await api.post('/public/api/v1/heatmap/schedules', args));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'update_schedule',
        'Updates the grid configuration and/or recurrence settings of an existing schedule.',
        {
          schedule_id: z.number().describe('The schedule ID to update'),
          heatmap_config: z.object({
            name: z.string().describe('Schedule name'),
            place_id: z.number().describe('The heatmap place ID'),
            grid_points: z.array(z.record(z.string(), z.unknown()).nullable()).optional()
              .describe('Updated grid points (max 169). Omit to keep existing.'),
            keywords: z.array(z.string()).optional().describe('Updated keywords. Omit to keep existing.'),
          }),
          schedule_config: z.object({
            repeat_type: z.string().describe('week | month | custom-day | custom-week | custom-month'),
            repeat_on: z.number().optional().describe('Day of week (1–7) or day of month (1–31)'),
          }),
        },
        async ({ schedule_id, heatmap_config, schedule_config }) => {
          try {
            return asText(await api.patch(`/public/api/v1/heatmap/schedules/${schedule_id}`, { heatmap_config, schedule_config }));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'pause_schedule',
        'Pauses an active schedule so it stops running until resumed.',
        { schedule_id: z.number().describe('The schedule ID to pause') },
        async ({ schedule_id }) => {
          try {
            return asText(await api.post(`/public/api/v1/heatmap/schedules/${schedule_id}/pause`));
          } catch (e) { return asError(e); }
        },
      );

      server.tool(
        'resume_schedule',
        'Resumes a paused schedule so it runs again on its next scheduled date.',
        { schedule_id: z.number().describe('The schedule ID to resume') },
        async ({ schedule_id }) => {
          try {
            return asText(await api.post(`/public/api/v1/heatmap/schedules/${schedule_id}/resume`));
          } catch (e) { return asError(e); }
        },
      );

      this.#resolveServer(server);
    } catch (error) {
      this.#rejectServer(error);
      throw error;
    }
  }
}

export type ServerConfig = {
  orgName: string;
  logoUrl?: string;
  instructionsUrl?: string;
  clientProperties: ClientProperty[];
};

export type ClientProperty = {
  key: string;
  label: string;
  description?: string;
  required: boolean;
  default?: unknown;
  placeholder?: string;
  type: 'string' | 'number' | 'password' | 'select';
  options?: { label: string; value: string }[];
};

export default new OAuthProvider({
  apiHandlers: {
    // @ts-expect-error
    '/sse': MyMCP.serveSSE('/sse'),
    // @ts-expect-error
    '/mcp': MyMCP.serve('/mcp'),
  },
  // Type assertion needed due to Headers type mismatch between Hono and @cloudflare/workers-types
  defaultHandler: makeOAuthConsent(serverConfig) as unknown as ExportedHandler,
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  clientRegistrationEndpoint: '/register',
});
