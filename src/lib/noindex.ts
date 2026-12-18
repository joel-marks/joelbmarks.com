import { readdirSync, readFileSync } from 'node:fs';

/**
 * Paths of the pages whose front matter says `noindex: true`.
 *
 * The sitemap's filter runs in the config, before content collections exist,
 * so this reads the front matter directly. A page's path is its file name
 * (`about.mdx` is /about/); `home.mdx` is the home page.
 */
export function noindexUrls(dir: URL): Set<string> {
  const paths = new Set<string>();
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.mdx'))) {
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(new URL(file, dir), 'utf8'))?.[1] ?? '';
    if (!/^noindex:\s*true\s*$/m.test(front)) continue;
    const id = file.replace(/\.mdx$/, '');
    paths.add(id === 'home' ? '/' : `/${id}/`);
  }
  return paths;
}
