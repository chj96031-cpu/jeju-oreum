/**
 * 설문지.md 같은 마크다운 설문 파일을 구글폼 입력용 데이터로 바꾼다.
 *
 * 이해하는 형식 (docs/설문지.md 와 같은 형식)
 *   # 설문 제목                       → 폼 제목
 *   제목 아래 ~ 첫 '---' 사이의 글      → 폼 설명
 *   **Q1. 질문 문장**                 → 문항 제목
 *   - ① 선택지 / - 선택지             → 선택지 (동그라미 숫자는 지운다)
 *   선택지가 하나도 없는 문항           → 장문형(주관식)
 *
 * 유형 판단
 *   제목에 '복수 선택' 또는 '모두 골라' 가 있거나 '(N개 선택)' 이 있으면 체크박스,
 *   '(N개 선택)' 이면 최대 N개까지만 고를 수 있게 한다.
 *   그 밖에 선택지가 있으면 객관식, 없으면 장문형.
 * 필수 여부
 *   선택지가 있는 문항은 필수, 주관식은 선택. 제목에 '(선택)' 이 있으면 선택.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.parseSurveyMarkdown = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CIRCLED = /^[①-⑳⓪]\s*/; // ①~⑳

  function stripMarkdown(text) {
    return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1').trim();
  }

  return function parseSurveyMarkdown(markdown) {
    var lines = String(markdown).replace(/^﻿/, '').split(/\r?\n/);
    var spec = { title: '', description: '', questions: [] };
    var descLines = [];
    var current = null;
    var seenFirstRule = false;

    function finish() {
      if (!current) return;
      var q = current;
      current = null;
      var title = q.title;
      var multiHint = /복수\s*선택|모두\s*골라/.test(title);
      var atMost = title.match(/\((\d+)\s*개\s*선택\)/);
      var type = q.options.length === 0 ? 'text' : (multiHint || atMost ? 'multi' : 'single');
      var optional = /\(선택\)|선택\s*사항/.test(title);
      spec.questions.push({
        title: title,
        type: type,
        options: q.options,
        required: type !== 'text' && !optional,
        max: type === 'multi' && atMost ? parseInt(atMost[1], 10) : null
      });
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();

      var h1 = line.match(/^#\s+(.+)$/);
      if (h1 && !spec.title) { spec.title = stripMarkdown(h1[1]); continue; }

      var q = line.match(/^\*\*\s*(Q\s*\d+\s*[.)]?.*?)\s*\*\*$/i);
      if (q) { finish(); current = { title: stripMarkdown(q[1]), options: [] }; seenFirstRule = true; continue; }

      if (/^-{3,}$/.test(line)) { finish(); seenFirstRule = true; continue; }
      if (/^#{2,}\s/.test(line)) { finish(); seenFirstRule = true; continue; }

      var opt = line.match(/^[-*]\s+(.+)$/);
      if (opt && current) {
        var text = stripMarkdown(opt[1]).replace(CIRCLED, '').trim();
        if (text) current.options.push(text);
        continue;
      }

      if (!seenFirstRule && !current && spec.title && line) descLines.push(stripMarkdown(line));
    }
    finish();

    spec.description = descLines.join('\n');
    return spec;
  };
});
