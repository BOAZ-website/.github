// PR 커버리지 댓글 수치 계산 확인. 실행: node .github/scripts/coverage-summary.test.js
'use strict';
const assert = require('assert');
const { fromJacoco, fromLcov, render, MARKER } = require('./coverage-summary.js');

// jacoco: 패키지·클래스 counter 뒤에 오는 맨 끝 report counter를 써야 함
const xml = '<report><package><counter type="LINE" missed="1" covered="1"/></package>'
  + '<counter type="BRANCH" missed="5" covered="15"/><counter type="LINE" missed="8" covered="92"/></report>';
assert.deepStrictEqual(fromJacoco(xml), { lines: { covered: 92, total: 100 }, branches: { covered: 15, total: 20 } });

// lcov: 파일별 LF/LH, BRF/BRH 합계
const lcov = 'SF:a.ts\nLF:10\nLH:5\nBRF:4\nBRH:1\nend_of_record\nSF:b.ts\nLF:30\nLH:25\nend_of_record\n';
assert.deepStrictEqual(fromLcov(lcov), { lines: { covered: 30, total: 40 }, branches: { covered: 1, total: 4 } });

// 분기 정보가 없으면 분기 행을 빼고, 표시는 맨 앞에 둠
const body = render(fromLcov('LF:3\nLH:2\n'), { sha: 'abcdef1234', codecovUrl: '' });
assert.ok(body.startsWith(MARKER));
assert.ok(body.includes('| 라인 | **66.67%** | 2 / 3 |'));
assert.ok(!body.includes('| 분기 |'));
assert.ok(body.includes('`abcdef1`'));
console.log('coverage-summary 검사 통과');
