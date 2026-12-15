/**
 * 구글폼 편집 화면에 문항을 자동으로 입력하는 콘텐츠 스크립트.
 * popup.js 가 보낸 설문 데이터(spec)를 받아 한 문항씩 입력한다.
 *
 * 구글폼 화면의 언어가 달라도 동작하도록 aria-label 대신 role, jsname,
 * data-value 같은 값을 우선 사용한다. (구글이 화면 구조를 바꾸면 고쳐야 할 수 있다.)
 */
(function () {
  'use strict';
  if (window.__jejuFormFillerLoaded) return;
  window.__jejuFormFillerLoaded = true;

  // 질문 유형 data-value (구글폼 내부 값)
  var TYPE_VALUE = { single: 2, multi: 4, text: 1 };
  // 체크박스 "응답 확인" 의 종류 data-value
  var VALIDATION_AT_MOST = 201;
  var BLANK_TITLES = ['', '제목 없는 질문', 'Untitled Question', 'Untitled question'];

  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  async function waitFor(fn, ms) {
    var end = Date.now() + (ms || 3000);
    while (Date.now() < end) {
      var v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  }

  function mouseEvent(el, type) {
    var r = el.getBoundingClientRect();
    return new MouseEvent(type, {
      bubbles: true, cancelable: true, view: window, button: 0,
      clientX: r.x + r.width / 2, clientY: r.y + r.height / 2
    });
  }

  function click(el) {
    ['mousedown', 'mouseup', 'click'].forEach(function (t) { el.dispatchEvent(mouseEvent(el, t)); });
  }

  function key(el, k, code) {
    ['keydown', 'keyup'].forEach(function (t) {
      el.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, keyCode: code, which: code, bubbles: true, cancelable: true }));
    });
  }

  // 입력칸(input, 편집 가능한 div)의 내용을 통째로 바꾼다.
  function setText(el, text) {
    el.focus();
    if (el.isContentEditable) {
      var sel = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      el.select();
    }
    document.execCommand(text ? 'insertText' : 'delete', false, text);
  }

  // ---------- 화면 요소 찾기 ----------

  function typeListboxes() {
    return Array.prototype.slice.call(document.querySelectorAll('[role=listbox][jsname=iJ7bEf]'));
  }

  function cardOf(el) {
    while (el) {
      var id = el.getAttribute && el.getAttribute('data-item-id');
      if (id && id !== '-1') return el;
      el = el.parentElement;
    }
    return null;
  }

  // 지금 편집 중인(질문 유형 선택칸이 보이는) 문항 카드
  function activeCard() {
    var lb = typeListboxes().filter(visible)[0];
    return lb ? cardOf(lb) : null;
  }

  function questionCount() {
    var ids = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-item-id]'), function (e) {
      var id = e.getAttribute('data-item-id');
      if (id && id !== '-1' && e.querySelector('[role=listbox][jsname=iJ7bEf], [role=radiogroup], [role=group], [role=list]')) ids[id] = true;
    });
    return Object.keys(ids).length;
  }

  function cardTitleEl(card) {
    return Array.prototype.slice.call(card.querySelectorAll('[contenteditable=true][role=textbox]')).filter(visible)[0];
  }

  function optionInputs(card) {
    return Array.prototype.slice.call(card.querySelectorAll('[role=list] input[type=text]')).filter(visible);
  }

  function findAddQuestionButton() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll('[role=button][aria-label]')).filter(visible);
    return buttons.filter(function (b) { return /^(질문 추가|Add question)$/i.test(b.getAttribute('aria-label')); })[0];
  }

  // ---------- 드롭다운 ----------

  function openCount(lb) {
    return Array.prototype.filter.call(lb.querySelectorAll('[role=option]'), function (o) { return o.getBoundingClientRect().height > 0; }).length;
  }

  function getOption(lb, value) {
    return Array.prototype.filter.call(lb.querySelectorAll('[role=option]'), function (o) { return o.getAttribute('data-value') === String(value); })[0];
  }

  async function selectOption(lb, value) {
    function isSelected() {
      var o = getOption(lb, value);
      return !!o && o.getAttribute('aria-selected') === 'true';
    }
    for (var a = 0; a < 3 && !isSelected(); a++) {
      if (openCount(lb) <= 1) {
        key(lb, 'ArrowDown', 40);
        await waitFor(function () { return openCount(lb) > 1; }, 1500);
        await sleep(150);
      }
      var target = getOption(lb, value);
      if (target) click(target);
      await waitFor(isSelected, 1200);
    }
    if (openCount(lb) > 1) {
      key(lb, 'Escape', 27);
      await waitFor(function () { return openCount(lb) <= 1; }, 800);
    }
    return isSelected();
  }

  // ---------- 문항 한 개 입력 ----------

  async function addQuestionCard() {
    var before = activeCard();
    var beforeId = before ? before.getAttribute('data-item-id') : null;
    var btn = findAddQuestionButton();
    if (!btn) throw new Error('"질문 추가" 버튼을 찾지 못했어요. 폼 편집 화면인지 확인해 주세요.');
    click(btn);
    var card = await waitFor(function () {
      var c = activeCard();
      return c && c.getAttribute('data-item-id') !== beforeId ? c : null;
    }, 5000);
    if (!card) throw new Error('새 문항이 만들어지지 않았어요.');
    await sleep(300);
    return card;
  }

  async function fillQuestion(card, q) {
    // 1) 제목
    var titleEl = cardTitleEl(card);
    if (!titleEl) throw new Error('질문 제목 입력칸을 찾지 못했어요.');
    setText(titleEl, q.title);
    await sleep(250);

    // 2) 유형
    var lb = card.querySelector('[role=listbox][jsname=iJ7bEf]');
    if (!lb || !(await selectOption(lb, TYPE_VALUE[q.type]))) throw new Error('질문 유형을 바꾸지 못했어요: ' + q.title);
    await sleep(400);
    card = activeCard() || card;

    // 3) 선택지
    if (q.type !== 'text') {
      var inputs = optionInputs(card);
      for (var i = 0; i < q.options.length; i++) {
        if (!inputs[i]) {
          var prev = inputs[i - 1];
          prev.focus();
          key(prev, 'Enter', 13);
          var count = i;
          await waitFor(function () { return optionInputs(card).length > count; }, 2000);
          inputs = optionInputs(card);
          if (!inputs[i]) throw new Error('선택지를 추가하지 못했어요: ' + q.options[i]);
        }
        setText(inputs[i], q.options[i]);
        await sleep(120);
      }
      // 처음부터 있던 남는 선택지는 지운다
      inputs = optionInputs(card);
      while (inputs.length > q.options.length) {
        var row = inputs[inputs.length - 1].closest('[role=listitem]');
        var del = row && Array.prototype.slice.call(row.querySelectorAll('[role=button]')).filter(visible).filter(function (b) {
          return b.getAttribute('jsname') === 'nUV0Pd' || /삭제|Delete|Remove/i.test(b.getAttribute('aria-label') || '');
        })[0];
        if (!del) break;
        var n = inputs.length;
        click(del);
        await waitFor(function () { return optionInputs(card).length < n; }, 1500);
        inputs = optionInputs(card);
      }
    }

    // 4) 필수 여부
    var req = card.querySelector('[role=checkbox][jsname=aosIG]') ||
      Array.prototype.slice.call(card.querySelectorAll('[role=checkbox]')).filter(visible)[0];
    if (req) {
      var want = q.required ? 'true' : 'false';
      if (req.getAttribute('aria-checked') !== want) {
        click(req);
        await waitFor(function () { return req.getAttribute('aria-checked') === want; }, 1500);
      }
    }

    // 5) 체크박스 "최대 N개 선택" 제한
    if (q.type === 'multi' && q.max) await setAtMostValidation(card, q.max);
  }

  async function setAtMostValidation(card, max) {
    var more = Array.prototype.slice.call(card.querySelectorAll('[role=button]')).filter(visible).filter(function (b) {
      return b.getAttribute('jsname') === 'Li8BO' || /옵션 더보기|More options/i.test(b.getAttribute('aria-label') || '');
    })[0];
    if (!more) throw new Error('"더보기" 메뉴를 찾지 못했어요.');
    click(more);
    var items = await waitFor(function () {
      var list = Array.prototype.slice.call(document.querySelectorAll('[role=menuitemcheckbox]')).filter(visible);
      return list.length >= 2 ? list : null;
    }, 2500);
    if (!items) throw new Error('더보기 메뉴가 열리지 않았어요.');
    // 메뉴 항목은 [설명 표시, 응답 확인, 순서 섞기] 순서다. 화면 언어가 달라도 되도록 글자로 못 찾으면 두 번째 항목을 쓴다.
    function pickValidationItem() {
      var list = Array.prototype.slice.call(document.querySelectorAll('[role=menuitemcheckbox]')).filter(visible);
      return list.filter(function (i) { return /응답 확인|Response validation/i.test(i.textContent); })[0] || list[1];
    }

    function findValidationListbox() {
      return Array.prototype.slice.call(card.querySelectorAll('[role=listbox]')).filter(visible).filter(function (l) { return l.getAttribute('jsname') !== 'iJ7bEf'; })[0];
    }

    // 메뉴가 열린 직후에는 클릭이 무시되는 경우가 있어, 잠깐 기다렸다가 누르고 안 되면 다시 누른다.
    var vlb = findValidationListbox();
    for (var attempt = 0; attempt < 3 && !vlb; attempt++) {
      await sleep(500);
      var current = pickValidationItem();
      if (!current) break;
      if (current.getAttribute('aria-checked') !== 'true') click(current);
      vlb = await waitFor(findValidationListbox, 1500);
    }
    if (!vlb) throw new Error('"응답 확인" 설정칸이 나타나지 않았어요.');
    if (!(await selectOption(vlb, VALIDATION_AT_MOST))) throw new Error('"최대 선택 개수"를 고르지 못했어요.');
    await sleep(300);

    var fields = Array.prototype.slice.call(card.querySelectorAll('input[type=text]')).filter(visible).filter(function (i) {
      return !i.closest('[role=list]') && !/옵션 추가|Add option|기타|Other/i.test(i.getAttribute('aria-label') || '');
    });
    if (fields.length < 1) throw new Error('"응답 확인" 숫자 입력칸을 찾지 못했어요.');
    setText(fields[0], String(max));
    await sleep(200);
    if (fields[1]) setText(fields[1], max + '개까지만 선택할 수 있어요.');
    await sleep(250);
  }

  // ---------- 전체 실행 ----------

  async function fillForm(spec, onProgress) {
    var total = spec.questions.length;
    function progress(done, text) { if (onProgress) onProgress(done, total, text); }

    progress(0, '제목과 설명을 입력하는 중…');
    var headerEditors = Array.prototype.slice.call(document.querySelectorAll('[contenteditable=true][role=textbox]'))
      .filter(visible).filter(function (e) { return !cardOf(e); });
    if (headerEditors[0] && spec.title) { setText(headerEditors[0], spec.title); await sleep(250); }
    if (headerEditors[1] && spec.description) { setText(headerEditors[1], spec.description); await sleep(250); }
    var docTitle = Array.prototype.slice.call(document.querySelectorAll('input[type=text]')).filter(visible).filter(function (i) {
      return /문서 제목|Form title|Untitled/i.test(i.getAttribute('aria-label') || '') && !cardOf(i);
    })[0];
    if (docTitle && spec.title) { setText(docTitle, spec.title); docTitle.blur(); await sleep(250); }

    // 빈 문항이 하나만 있는 새 폼이면 그 문항부터 쓴다
    var first = activeCard();
    var reuse = false;
    if (first && questionCount() <= 1) {
      var t = cardTitleEl(first);
      reuse = !t || BLANK_TITLES.indexOf(t.textContent.trim()) !== -1;
    }

    for (var i = 0; i < total; i++) {
      var q = spec.questions[i];
      progress(i, (i + 1) + '/' + total + ' 문항 입력 중…');
      var card = (i === 0 && reuse) ? first : await addQuestionCard();
      await fillQuestion(card, q);
    }
    progress(total, '입력을 마쳤어요.');
    return { count: total };
  }

  // ---------- 화면 안내 표시 ----------

  var toast;
  function showToast(text, kind) {
    if (!toast) {
      toast = document.createElement('div');
      toast.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;' +
        'padding:10px 18px;border-radius:999px;font:600 14px/1.4 sans-serif;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.3);';
      document.documentElement.appendChild(toast);
    }
    toast.style.background = kind === 'error' ? '#c5221f' : kind === 'done' ? '#188038' : '#0f7c8a';
    toast.textContent = text;
    toast.style.display = 'block';
    if (kind) setTimeout(function () { if (toast) toast.style.display = 'none'; }, 6000);
  }

  var running = false;

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg) return;
      if (msg.type === 'JEJU_PING') { sendResponse({ ok: true }); return; }
      if (msg.type === 'JEJU_FILL') {
        if (running) { sendResponse({ ok: false, error: '이미 입력 중이에요.' }); return; }
        running = true;
        fillForm(msg.spec, function (done, total, text) {
          showToast(text);
          try { chrome.runtime.sendMessage({ type: 'JEJU_PROGRESS', done: done, total: total, text: text }); } catch (e) { /* 팝업이 닫혀 있으면 무시 */ }
        }).then(function (r) {
          showToast('설문 ' + r.count + '문항 입력 완료!', 'done');
          sendResponse({ ok: true, count: r.count });
        }).catch(function (e) {
          showToast('입력 실패: ' + (e && e.message ? e.message : e), 'error');
          sendResponse({ ok: false, error: e && e.message ? e.message : String(e) });
        }).then(function () { running = false; });
        return true; // 비동기 응답
      }
    });
  }

  // 개발 중 콘솔에서 직접 시험해 볼 수 있게 열어 둔다.
  window.__jejuFillForm = fillForm;
})();
