// Prove the help-centre sync pushes only changed articles and keeps Zoho IDs it receives.
import { describe, expect, it, vi } from 'vitest';
import {
  applySync,
  articleHash,
  parseArticle,
  planSync,
} from '../../scripts/help-centre-sync.mjs';

const source = (title: string, body = '<p>Body</p>') =>
  `<!-- title: ${title} -->\n<!-- summary: Short summary -->\n<!-- tags: one, two -->\n${body}\n`;

const env = {
  ZOHO_DESK_CLIENT_ID: 'client',
  ZOHO_DESK_CLIENT_SECRET: 'secret',
  ZOHO_DESK_ORG_ID: 'org',
  ZOHO_DESK_REFRESH_TOKEN: 'refresh',
};

function fixture() {
  const files: Record<string, string> = {
    'a.html': source('Same'),
    'b.html': source('Edited', '<p>New text</p>'),
    'c.html': source('Brand new'),
  };
  const map = {
    sections: [
      {
        articles: [
          {
            articleId: '1',
            file: 'a.html',
            hash: articleHash(parseArticle(source('Same')), 'cat'),
          },
          { articleId: '2', file: 'b.html', hash: 'old' },
          { articleId: '3', file: 'gone.html', hash: 'old' },
        ],
        categoryId: 'cat',
        dir: 'sec',
      },
    ],
  };
  const plan = planSync(map, {
    listFiles: () => Object.keys(files),
    readText: (_dir: string, file: string) => files[file],
  });
  return { map, plan };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('help-centre sync', () => {
  it('reads the title, summary and tags header and keeps only the body as the answer', () => {
    expect(parseArticle(source('Title'))).toEqual({
      answer: '<p>Body</p>',
      summary: 'Short summary',
      tags: ['one', 'two'],
      title: 'Title',
    });
  });

  it('plans only edited and new articles and reports files that disappeared', () => {
    const { plan } = fixture();
    expect(plan.steps.map((step) => [step.action, step.file])).toEqual([
      ['update', 'b.html'],
      ['create', 'c.html'],
    ]);
    expect(plan.missing).toEqual(['sec/gone.html']);
  });

  it('updates by ID, creates new articles and saves the new ID and fingerprints', async () => {
    const { map, plan } = fixture();
    const fetcher = vi.fn(async (url: string, _init: RequestInit) =>
      url.endsWith('/oauth/v2/token')
        ? json({ access_token: 'token' })
        : json({ id: '99' }),
    );
    const saveMap = vi.fn();

    await applySync(plan, { delay: async () => {}, env, fetcher, saveMap });

    const [, update, create] = fetcher.mock.calls;
    expect(update[0]).toBe('https://desk.zoho.in/api/v1/articles/2');
    expect(update[1]).toMatchObject({ method: 'PATCH' });
    expect(JSON.parse(String(update[1].body))).toEqual({
      answer: '<p>New text</p>',
      categoryId: 'cat',
      permission: 'ALL',
      status: 'Published',
      tags: ['one', 'two'],
      title: 'Edited',
    });
    expect(create[0]).toBe('https://desk.zoho.in/api/v1/articles');
    expect(create[1]).toMatchObject({ method: 'POST' });
    expect(map.sections[0].articles[1].hash).toBe(plan.steps[0].hash);
    expect(map.sections[0].articles.at(-1)).toEqual({
      articleId: '99',
      file: 'c.html',
      hash: plan.steps[1].hash,
    });
    expect(saveMap).toHaveBeenCalledTimes(2);
  });

  it('stops at the first Zoho failure and keeps the earlier progress', async () => {
    const { map, plan } = fixture();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ access_token: 'token' }))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({ message: 'no' }, 429));
    const saveMap = vi.fn();

    await expect(
      applySync(plan, { delay: async () => {}, env, fetcher, saveMap }),
    ).rejects.toThrow('Zoho create failed for sec/c.html with HTTP 429');
    expect(saveMap).toHaveBeenCalledTimes(1);
    expect(map.sections[0].articles).toHaveLength(3);
  });

  it('refuses to run without Zoho settings or outside the India endpoint', async () => {
    const { plan } = fixture();
    const fetcher = vi.fn();
    await expect(
      applySync(plan, {
        delay: async () => {},
        env: {},
        fetcher,
        saveMap: vi.fn(),
      }),
    ).rejects.toThrow('Missing environment variables');
    await expect(
      applySync(plan, {
        delay: async () => {},
        env: { ...env, ZOHO_DESK_API_BASE: 'https://desk.zoho.com' },
        fetcher,
        saveMap: vi.fn(),
      }),
    ).rejects.toThrow('India endpoint');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
