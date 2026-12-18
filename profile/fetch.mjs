import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');
const OUT_PATH = path.join(DATA_DIR, 'github.json');

const token = process.env.GITHUB_TOKEN?.trim();
if (!token) {
  console.log('No GITHUB_TOKEN found; skipping GitHub fetch and using sample data if needed.');
  process.exit(0);
}

const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
const username = config.username;
if (!username) {
  console.error('Missing "username" in profile/config.json');
  process.exit(1);
}

const query = `
query($login: String!) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalRepositoryContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            weekday
            contributionCount
          }
        }
      }
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'profile-cards-fetcher',
  },
  body: JSON.stringify({ query, variables: { login: username } }),
});

if (!res.ok) {
  const text = await res.text();
  throw new Error(`GitHub GraphQL error ${res.status}: ${text}`);
}

const json = await res.json();
if (json.errors?.length) {
  throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
}

const user = json.data?.user;
if (!user) {
  throw new Error(`GitHub user "${username}" not found`);
}

const repos = user.repositories?.nodes ?? [];
const stars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

const langMap = new Map();
for (const repo of repos) {
  for (const edge of repo.languages?.edges ?? []) {
    const name = edge.node?.name;
    if (!name) continue;
    const prev = langMap.get(name) || { name, color: edge.node.color || '#E1141A', size: 0 };
    prev.size += edge.size || 0;
    langMap.set(name, prev);
  }
}

const languages = [...langMap.values()].sort((a, b) => b.size - a.size);

const cc = user.contributionsCollection;
const output = {
  fetchedAt: new Date().toISOString(),
  username: user.login,
  followers: user.followers?.totalCount ?? 0,
  commits: cc?.totalCommitContributions ?? 0,
  pullRequests: Math.max(user.pullRequests?.totalCount ?? 0, cc?.totalPullRequestContributions ?? 0),
  issues: Math.max(user.issues?.totalCount ?? 0, cc?.totalIssueContributions ?? 0),
  stars,
  repos: user.repositories?.totalCount ?? repos.length,
  totalContributions: cc?.contributionCalendar?.totalContributions ?? 0,
  weeks: cc?.contributionCalendar?.weeks ?? [],
  languages,
};

await fs.mkdir(DATA_DIR, { recursive: true });
await fs.writeFile(OUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');
console.log(`Saved GitHub data for ${username} to ${OUT_PATH}`);
