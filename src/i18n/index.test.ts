import { describe, it, expect } from 'vitest';
import { translate } from './index';

describe('translate', () => {
  it('returns zh value', () => {
    expect(translate('zh', 'common.cancel')).toBe('取消');
  });

  it('returns en value', () => {
    expect(translate('en', 'common.cancel')).toBe('Cancel');
  });

  it('interpolates {name}', () => {
    expect(translate('zh', 'sidebar.autoTitle.failed', { message: 'oops' })).toBe('生成失败：oops');
  });

  it('keeps placeholder when var missing', () => {
    expect(translate('zh', 'sidebar.autoTitle.failed', {})).toContain('{message}');
  });
});
