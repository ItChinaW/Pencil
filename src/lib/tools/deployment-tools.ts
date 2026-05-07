import type { ToolDefinition } from './github-tools';

export type WebsiteDeploymentIntent =
  | 'build_site'
  | 'deploy_site'
  | 'build_and_deploy'
  | 'inspect_cloudflare'
  | 'general';

export interface WebsiteDeploymentAnalysis {
  intent: WebsiteDeploymentIntent;
  confidence: number;
  signals: string[];
  recommendedWorkflow: string[];
  github: {
    needed: boolean;
    actions: string[];
  };
  cloudflare: {
    needed: boolean;
    actions: string[];
  };
  missingInfo: string[];
}

const BUILD_PATTERNS = [
  /做.*(网站|网页|站点|页面|官网|landing|落地页)/i,
  /(制作|创建|生成|搭建|写|开发|设计).*(网站|网页|站点|页面|官网|html|css)/i,
  /(website|web\s?page|landing\s?page|homepage|site)/i,
];

const DEPLOY_PATTERNS = [
  /(部署|发布|上线|托管|预览|挂到|连接).*(网站|网页|站点|项目|仓库|cloudflare|pages)/i,
  /(deploy|publish|release|host|preview).*(site|website|page|project|repo|cloudflare|pages)/i,
  /(cloudflare\s?pages|pages\.dev|workers\s?pages)/i,
];

const CLOUDFLARE_PATTERNS = [/cloudflare/i, /pages\.dev/i, /workers\s?pages/i, /cf\s?pages/i];
const GITHUB_PATTERNS = [/github/i, /仓库|代码库|repo|repository/i, /push|commit|分支|branch/i];
const INSPECT_PATTERNS = [/(查看|看看|列出|有哪些|查询|检查).*(cloudflare|项目|pages|workers)/i];

function collectSignals(text: string, patterns: RegExp[], label: string): string[] {
  return patterns.some((pattern) => pattern.test(text)) ? [label] : [];
}

function hasAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

export function analyzeWebsiteDeploymentRequest(input: {
  user_request?: string;
  repository_hint?: string;
  cloudflare_project_hint?: string;
}): WebsiteDeploymentAnalysis {
  const request = input.user_request?.trim() ?? '';
  const hasBuild = hasAny(request, BUILD_PATTERNS);
  const hasDeploy = hasAny(request, DEPLOY_PATTERNS);
  const hasInspect = hasAny(request, INSPECT_PATTERNS);
  const mentionsCloudflare = hasAny(request, CLOUDFLARE_PATTERNS);
  const mentionsGitHub = hasAny(request, GITHUB_PATTERNS);

  let intent: WebsiteDeploymentIntent = 'general';
  if ((mentionsCloudflare || hasInspect) && !hasBuild && !hasDeploy) intent = 'inspect_cloudflare';
  if (hasBuild) intent = 'build_site';
  if (hasDeploy || (mentionsCloudflare && !hasInspect)) intent = 'deploy_site';
  if (hasBuild && (hasDeploy || mentionsCloudflare || mentionsGitHub)) intent = 'build_and_deploy';

  const signals = [
    ...collectSignals(request, BUILD_PATTERNS, '用户在请求制作或修改网站'),
    ...collectSignals(request, DEPLOY_PATTERNS, '用户在请求部署、发布或上线'),
    ...collectSignals(request, GITHUB_PATTERNS, '用户提到了 GitHub、仓库或代码提交'),
    ...collectSignals(request, CLOUDFLARE_PATTERNS, '用户提到了 Cloudflare Pages / pages.dev'),
  ];

  const missingInfo: string[] = [];
  if (
    (intent === 'deploy_site' || intent === 'build_and_deploy') &&
    !input.repository_hint &&
    !mentionsGitHub
  ) {
    missingInfo.push('目标 GitHub 仓库不明确');
  }
  if (
    (intent === 'deploy_site' || intent === 'build_and_deploy') &&
    !input.cloudflare_project_hint
  ) {
    missingInfo.push('Cloudflare Pages 项目或域名不明确');
  }

  const recommendedWorkflow =
    intent === 'build_site'
      ? [
          '确认网站类型、页面内容和视觉风格',
          '读取或创建仓库文件，优先生成可直接部署的静态 HTML/CSS/JS 或现有框架代码',
          '把完整文件写入 GitHub，并说明预览方式',
        ]
      : intent === 'deploy_site' || intent === 'build_and_deploy'
        ? [
            '先确认或发现目标 GitHub 仓库和默认分支',
            '检查仓库是否已有可部署入口和构建配置',
            '必要时创建或更新网站文件并提交到 GitHub',
            '使用 Cloudflare MCP 工具查看 Pages 项目并触发或核对部署状态',
            '返回部署结果、预览 URL、后续自定义域名步骤',
          ]
        : intent === 'inspect_cloudflare'
          ? [
              '使用 Cloudflare MCP 工具列出账户和 Pages/Workers 资源',
              '整理项目名称、域名、最近部署状态',
            ]
          : ['正常回答用户问题；如后续出现建站或部署意图，再调用本工具分类'];

  return {
    intent,
    confidence: signals.length === 0 ? 0.2 : Math.min(0.95, 0.45 + signals.length * 0.15),
    signals,
    recommendedWorkflow,
    github: {
      needed: intent === 'build_site' || intent === 'deploy_site' || intent === 'build_and_deploy',
      actions: [
        '列出仓库并定位目标项目',
        '读取 package.json、index.html、src 或 README 等关键文件',
        '通过 github_upsert_file 创建或更新网站文件',
      ],
    },
    cloudflare: {
      needed:
        intent === 'deploy_site' ||
        intent === 'build_and_deploy' ||
        intent === 'inspect_cloudflare',
      actions: [
        '列出 Cloudflare 账户和 Pages 项目',
        '核对项目绑定的 GitHub 仓库、生产分支、构建命令和输出目录',
        '查看或触发部署，并返回 pages.dev 或自定义域名',
      ],
    },
    missingInfo,
  };
}

export const DEPLOYMENT_ASSISTANT_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'app_analyze_website_deployment_request',
      description:
        '当用户请求制作网站、修改网页、部署/上线站点、查看 Cloudflare Pages、或让 AI 配合 GitHub + Cloudflare 时，先调用此工具识别真实意图并获得执行流程。',
      parameters: {
        type: 'object',
        properties: {
          user_request: {
            type: 'string',
            description: '用户刚刚发来的原始请求',
          },
          repository_hint: {
            type: 'string',
            description: '用户提到的 GitHub 仓库名或 URL（如果有）',
          },
          cloudflare_project_hint: {
            type: 'string',
            description: '用户提到的 Cloudflare Pages 项目名、pages.dev 域名或自定义域名（如果有）',
          },
        },
        required: ['user_request'],
      },
    },
  },
];
