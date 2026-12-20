import { env } from '../../config/env.js';

const MANIFEST_FILES = new Set(['package.json', 'requirements.txt', 'pom.xml', 'Cargo.toml']);
const CORE_EXT_RE = /\.(js|jsx|ts|tsx|py|java|sql|css)$/i;

/**
 * Fetches lightweight context from a GitHub repository:
 *  - File tree
 *  - README.md
 *  - Dependency manifest (package.json / requirements.txt / pom.xml)
 *  - Up to 5 core source files
 * Strictly capped at maxChars (default 12,000 chars).
 * Optional read-only PAT is held strictly in memory for this call and never persisted.
 */
export class RepoContextExtractor {
  constructor({ apiUrl = env.githubApiUrl, maxChars = env.aiMaxContextChars, timeoutMs = env.aiTimeoutMs } = {}) {
    this.apiUrl = apiUrl;
    this.maxChars = maxChars;
    this.timeoutMs = timeoutMs;
  }

  parseOwnerRepo(repoUrl) {
    const match = String(repoUrl || '').trim().match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
    if (!match) return null;
    return { owner: match[1], repo: match[2].replace(/\.git$/, '') };
  }

  #headers(pat) {
    const h = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'SkillSwap-SEL311-Auditor',
    };
    if (pat) h.Authorization = `Bearer ${pat}`;
    return h;
  }

  async #getJson(url, pat) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, { headers: this.#headers(pat), signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async #getFileText(owner, repo, filePath, pat) {
    const data = await this.#getJson(`${this.apiUrl}/repos/${owner}/${repo}/contents/${encodeURIComponent(filePath)}`, pat);
    if (!data?.content) return null;
    return Buffer.from(data.content, 'base64').toString('utf8');
  }

  async extract(repoUrl, { pat = null } = {}) {
    const parsed = this.parseOwnerRepo(repoUrl);
    if (!parsed) {
      return { contextText: '', commitCount: 0, distinctCommitDays: 0, ok: false };
    }
    const { owner, repo } = parsed;

    const commits = await this.#getJson(`${this.apiUrl}/repos/${owner}/${repo}/commits?per_page=30`, pat);
    const commitList = Array.isArray(commits) ? commits : [];
    const distinctDays = new Set(
      commitList.map((c) => c?.commit?.author?.date?.slice(0, 10)).filter(Boolean)
    );

    const treeData = await this.#getJson(`${this.apiUrl}/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`, pat);
    const allPaths = (treeData?.tree || [])
      .filter((item) => item.type === 'blob')
      .map((item) => item.path)
      .filter((p) => !p.includes('node_modules/') && !p.includes('dist/') && !p.startsWith('.git/'));

    const chunks = [`TREE (${allPaths.length} files):\n${allPaths.slice(0, 80).join('\n')}`];

    const readmePath = allPaths.find((p) => p.toLowerCase() === 'readme.md');
    if (readmePath) {
      const txt = await this.#getFileText(owner, repo, readmePath, pat);
      if (txt) chunks.push(`\n--- README.md ---\n${txt.slice(0, 2500)}`);
    }

    const manifestPath = allPaths.find((p) => MANIFEST_FILES.has(p.split('/').pop()));
    if (manifestPath) {
      const txt = await this.#getFileText(owner, repo, manifestPath, pat);
      if (txt) chunks.push(`\n--- ${manifestPath} ---\n${txt.slice(0, 1500)}`);
    }

    const coreFiles = allPaths
      .filter((p) => CORE_EXT_RE.test(p) && !p.includes('.test.') && !p.includes('.spec.'))
      .slice(0, 5);

    for (const filePath of coreFiles) {
      const txt = await this.#getFileText(owner, repo, filePath, pat);
      if (txt) chunks.push(`\n--- ${filePath} ---\n${txt.slice(0, 1800)}`);
    }

    const contextText = chunks.join('\n').slice(0, this.maxChars);
    return {
      ok: true,
      contextText,
      commitCount: commitList.length,
      distinctCommitDays: distinctDays.size,
      fileCount: allPaths.length,
    };
  }
}
