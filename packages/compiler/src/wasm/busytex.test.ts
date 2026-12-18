import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { describe, expect, test } from 'vitest';
import { relativizeSynctex } from './busytex';

describe('relativizeSynctex', () => {
  test('input paths become relative to the project, other lines are untouched', () => {
    const src = [
      'SyncTeX Version:1',
      'Input:1:/home/web_user/project_dir/./main.tex',
      'Input:2:/home/web_user/project_dir/cap/intro.tex',
      'Input:3:/texlive/texmf-dist/tex/latex/base/article.cls',
      'Output:pdf',
    ].join('\n');
    const out = strFromU8(gunzipSync(relativizeSynctex(gzipSync(strToU8(src)))));
    expect(out.split('\n')).toEqual([
      'SyncTeX Version:1',
      'Input:1:main.tex',
      'Input:2:cap/intro.tex',
      'Input:3:/texlive/texmf-dist/tex/latex/base/article.cls',
      'Output:pdf',
    ]);
  });
});
