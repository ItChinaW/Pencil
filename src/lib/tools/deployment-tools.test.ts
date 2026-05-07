import { describe, expect, it } from 'vitest';
import { analyzeWebsiteDeploymentRequest } from './deployment-tools';

describe('analyzeWebsiteDeploymentRequest', () => {
  it('detects build and deploy requests that mention GitHub and Cloudflare', () => {
    const result = analyzeWebsiteDeploymentRequest({
      user_request: '帮我制作一个产品官网，提交到 GitHub，然后部署到 Cloudflare Pages',
    });

    expect(result.intent).toBe('build_and_deploy');
    expect(result.github.needed).toBe(true);
    expect(result.cloudflare.needed).toBe(true);
    expect(result.recommendedWorkflow.join('\n')).toContain('GitHub');
  });

  it('detects Cloudflare inspection requests', () => {
    const result = analyzeWebsiteDeploymentRequest({
      user_request: '查看 cloudflare 有哪些项目',
    });

    expect(result.intent).toBe('inspect_cloudflare');
    expect(result.cloudflare.needed).toBe(true);
    expect(result.github.needed).toBe(false);
  });

  it('asks for missing deployment targets when they are not supplied', () => {
    const result = analyzeWebsiteDeploymentRequest({
      user_request: '你帮我部署这个网站',
    });

    expect(result.intent).toBe('deploy_site');
    expect(result.missingInfo).toContain('目标 GitHub 仓库不明确');
    expect(result.missingInfo).toContain('Cloudflare Pages 项目或域名不明确');
  });
});
