// LORD IDE — Public API Registry helpers
// Curated featured APIs shown on the IDE welcome screen, plus utilities that
// layer on top of the full embedded dataset (see ./index.ts, 1,808 entries).

import type { PublicAPI } from '@lord/core';
import { PUBLIC_APIS, PublicAPIRegistry } from './index.js';

/** Curated featured APIs shown in the IDE welcome screen */
export const FEATURED_APIS: PublicAPI[] = [
  {
    name: 'OpenAI',
    description: 'GPT-4, DALL-E, Whisper and more AI capabilities',
    auth: 'apiKey',
    https: true,
    cors: 'yes',
    link: 'https://platform.openai.com/docs/api-reference',
    category: 'Machine Learning',
  },
  {
    name: 'GitHub',
    description: "Build integrations with the world's largest code host",
    auth: 'oauth',
    https: true,
    cors: 'yes',
    link: 'https://docs.github.com/en/rest',
    category: 'Development',
  },
  {
    name: 'Stripe',
    description: 'Payments infrastructure for the internet',
    auth: 'apiKey',
    https: true,
    cors: 'unknown',
    link: 'https://stripe.com/docs/api',
    category: 'Finance',
  },
  {
    name: 'Twilio',
    description: 'SMS, voice, video, and email messaging APIs',
    auth: 'apiKey',
    https: true,
    cors: 'yes',
    link: 'https://www.twilio.com/docs/api',
    category: 'Communication',
  },
  {
    name: 'NASA',
    description: 'NASA data including Astronomy Picture of the Day',
    auth: 'apiKey',
    https: true,
    cors: 'yes',
    link: 'https://api.nasa.gov/',
    category: 'Science & Math',
  },
  {
    name: 'The Cat API',
    description: 'Cats as a service — random cat images and facts',
    auth: 'apiKey',
    https: true,
    cors: 'yes',
    link: 'https://thecatapi.com/api',
    category: 'Animals',
  },
  {
    name: 'Open-Meteo',
    description: 'Free weather forecast API with no API key required',
    auth: 'none',
    https: true,
    cors: 'yes',
    link: 'https://open-meteo.com/en/docs',
    category: 'Weather',
  },
  {
    name: 'JSONPlaceholder',
    description: 'Free fake REST API for testing and prototyping',
    auth: 'none',
    https: true,
    cors: 'yes',
    link: 'https://jsonplaceholder.typicode.com/',
    category: 'Test Data',
  },
];

/** Shared registry instance for quick lookups */
export const sharedRegistry = new PublicAPIRegistry();

/** Search the full embedded dataset by query and optional category */
export function searchApis(query: string, category?: string): PublicAPI[] {
  return sharedRegistry.search(query, category);
}

/** Get one page of results for UI lists */
export function listApisPage(page: number, pageSize = 50, category?: string): PublicAPI[] {
  const all = category ? sharedRegistry.search('', category) : sharedRegistry.getAll();
  const start = (page - 1) * pageSize;
  return all.slice(start, start + pageSize);
}

/** Count of all embedded APIs */
export const TOTAL_APIS = PUBLIC_APIS.length;
