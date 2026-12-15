import { z } from 'zod';
import {
  SEARCH_CONSOLE_DATE_SCHEMA,
  searchConsoleDateDescription,
} from './date-validation';
import { SEARCH_CONSOLE_PROPERTY_SCHEMA } from './search-console-property-schema';
import { EXACT_PAGE_URL_SCHEMA } from './exact-page-url-schema';
import {
  DEFAULT_ANALYSIS_RESULT_LIMIT,
  MAX_ANALYSIS_RESULT_LIMIT,
} from './result-bounds';

const POSITION_RANGE_ERROR = {
  message: 'min_position must be less than or equal to max_position.',
  path: ['max_position'],
};

const QUICK_WINS_THRESHOLDS_SHAPE = {
  min_impressions: z.number().int().min(0).default(100).describe('Minimum impressions required to consider an observed query/page row. Must be at least 0. Default is 100. Rows still require positive observed impressions and a valid average position of at least 1.'),
  min_position: z.number().positive().default(8).describe('Minimum Search Console average position for the opportunity range (inclusive). This is an aggregate metric, not a literal current rank. Must be greater than 0. Default is 8.'),
  max_position: z.number().positive().default(20).describe('Maximum Search Console average position for the opportunity range (inclusive). This is an aggregate metric, not a literal current rank. Must be greater than 0. Default is 20.'),
  max_ctr: z.number().min(0).max(1).optional().describe('Optional inclusive upper bound on observed Search Console CTR expressed as a fraction (0.02 means 2%). Applied locally to returned rows after Google pagination; omit to keep all CTR values. A low CTR does not itself prove an SEO problem.'),
};

const promptThresholdText = z.string().max(32).regex(/^(0|[1-9]\d*)(\.\d+)?$/).optional();

export const QUICK_WINS_PROMPT_THRESHOLDS_SHAPE = {
  min_impressions: promptThresholdText.describe('Minimum observed impressions as integer text; default 100.'),
  min_position: promptThresholdText.describe('Inclusive minimum average position as decimal text; default 8.'),
  max_position: promptThresholdText.describe('Inclusive maximum average position as decimal text; default 20.'),
  max_ctr: promptThresholdText.describe('Optional maximum observed CTR as fractional decimal text (0.02 means 2%).'),
};

export function parseQuickWinsPromptThresholds(input: unknown) {
  const parsed = z.object(QUICK_WINS_PROMPT_THRESHOLDS_SHAPE).parse(input);
  return z.object(QUICK_WINS_THRESHOLDS_SHAPE)
    .refine(({ min_position, max_position }) => min_position <= max_position, POSITION_RANGE_ERROR)
    .parse({
      min_impressions: parsed.min_impressions === undefined ? undefined : Number(parsed.min_impressions),
      min_position: parsed.min_position === undefined ? undefined : Number(parsed.min_position),
      max_position: parsed.max_position === undefined ? undefined : Number(parsed.max_position),
      max_ctr: parsed.max_ctr === undefined ? undefined : Number(parsed.max_ctr),
    });
}

export function createQuickWinsInputSchema() {
  return z
    .object({
      site_url: SEARCH_CONSOLE_PROPERTY_SCHEMA,
      start_date: SEARCH_CONSOLE_DATE_SCHEMA.describe(
        searchConsoleDateDescription('Start date (inclusive) in YYYY-MM-DD format.'),
      ),
      end_date: SEARCH_CONSOLE_DATE_SCHEMA.describe(
        searchConsoleDateDescription(
          'End date (inclusive) in YYYY-MM-DD format. Note the 2-3 day GSC data lag.',
        ),
      ),
      search_type: z.enum(['web', 'image', 'video', 'news']).default('web').describe(
        'Google Search surface for opportunity rows: Web (default), Image, Video, or News tab. Thresholds and average position apply only within that surface; not Discover or Google News, which lack average position.',
      ),
      data_state: z.enum(['all', 'final']).optional().describe(
        "Omit for Google's finalized-only default; 'all' includes recent preliminary Search Analytics rows that may still change. 'final' requests finalized data only.",
      ),
      ...QUICK_WINS_THRESHOLDS_SHAPE,
      include_page_summary: z.boolean().default(false).describe(
        'Opt in to a bounded summary of exact pages across all qualifying observed query/page rows before local result pagination. No additional Google requests; not true page totals or predicted gains.',
      ),
      page_url: EXACT_PAGE_URL_SCHEMA.optional().describe(
        'Optional exact page URL within the selected Search Console property. Google applies a case-sensitive page equals filter before query/page pagination; use instead of page_contains to exclude similarly named sibling URLs.',
      ),
      page_contains: z.string().trim().min(1).max(240).optional().describe(
        'Optional case-insensitive page URL substring (for example /de/). Google filters matching pages before query/page pagination, so opportunities are limited to that URL subset, not property-wide results.',
      ),
      query_contains: z.string().trim().min(1).max(240).optional().describe(
        'Optional case-insensitive query topic substring (for example technical seo). Google filters matching queries before query/page pagination; combine with page_contains to target one topic in one URL section. Filtered results are not property-wide.',
      ),
      query: z.string().min(1).max(240).refine((value) => value.trim().length > 0, 'Exact query cannot be blank.').optional().describe(
        'Optional exact case-sensitive Search Console query, preserved verbatim and filtered at Google before pagination. Use instead of query_contains.',
      ),
      country: z.string().trim().regex(/^[a-zA-Z]{3}$/, 'Use a three-letter ISO 3166-1 alpha-3 country code such as SVN or DEU.').optional().describe(
        'Optional searcher country (ISO 3166-1 alpha-3, e.g. DEU for Germany), not URL language. Combined with page_contains and query_contains as Google-side AND filters before pagination; the result is not property-wide.',
      ),
      countries: z.array(z.string().trim().regex(/^[a-zA-Z]{3}$/, 'Use ISO 3166-1 alpha-3 country codes.')).min(1).max(10)
        .refine((values) => new Set(values.map((value) => value.toUpperCase())).size === values.length, 'Country list cannot contain duplicates.')
        .optional().describe('Optional 1-10 distinct searcher countries ORed at Google via filterLists, not page languages. Use instead of country, never both.'),
      device: z.enum(['desktop', 'mobile', 'tablet']).optional().describe(
        'Optional Search Console searcher device. Combined with page_contains, query_contains and country as Google-side AND filters before pagination. Omit for all devices; filtered results are not property-wide.',
      ),
      devices: z.array(z.enum(['desktop', 'mobile', 'tablet'])).min(1).max(3)
        .refine((values) => new Set(values).size === values.length, 'Device list cannot contain duplicates.')
        .optional().describe('Optional 1-3 distinct searcher devices ORed at Google via filterLists. Use instead of device, never both.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(MAX_ANALYSIS_RESULT_LIMIT)
        .default(DEFAULT_ANALYSIS_RESULT_LIMIT)
        .describe('Maximum ordered quick-win results to return in this response.'),
      start_row: z
        .number()
        .int()
        .min(0)
        .default(0)
        .describe('Zero-based offset into the ordered quick-win result list.'),
    })
    .refine(
      ({ min_position, max_position }) => min_position <= max_position,
      POSITION_RANGE_ERROR,
    )
    .superRefine(({ page_url, page_contains, query, query_contains, country, countries, device, devices }, ctx) => {
      if (page_url && page_contains) ctx.addIssue({ code: 'custom', path: ['page_url'], message: 'Supply either page_contains or page_url, not both.' });
      if (query !== undefined && query_contains !== undefined) ctx.addIssue({ code: 'custom', path: ['query'], message: 'Supply either query or query_contains, not both.' });
      if (country && countries) ctx.addIssue({ code: 'custom', path: ['countries'], message: 'Use country or countries, not both.' });
      if (device && devices) ctx.addIssue({ code: 'custom', path: ['devices'], message: 'Use device or devices, not both.' });
    });
}
