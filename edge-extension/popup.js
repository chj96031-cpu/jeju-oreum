(function () {
  'use strict';

  var FORM_EDIT_URL = /^https:\/\/docs\.google\.com\/forms\/d\/[^/]+\/edit/;
  var $ = function (id) { return document.getElementById(id); };

  var spec = null;
  var tab = null;
  var running = false;

  function setStatus(text, kind) {
    var el = $('tabStatus');
    el.textContent = text;
    el.className = 'status ' + kind;
  }

  function setMessage(text, kind) {
    var el = $('message');
    el.textContent = text || '';
    el.className = 'message' + (kind ? ' ' + kind : '');
  }

  function refreshButton() {
    $('run').disabled = running || !spec || !spec.questions.length || !tab || !FORM_EDIT_URL.test(tab.url || '');
  }

  function setBar(done, total) {
    $('bar').hidden = false;
    $('barFill').style.width = (total ? Math.round(done / total * 100) : 0) + '%';
  }

  // ---------- 지금 보고 있는 탭 확인 ----------
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    tab = tabs && tabs[0];
    if (tab && FORM_EDIT_URL.test(tab.url || '')) {
      setStatus('구글폼 편집 화면이 열려 있어요. 이 폼에 입력합니다.', 'ok');
    } else {
      setStatus('구글폼 편집 화면(docs.google.com/forms/…/edit)을 연 다음 다시 눌러 주세요.', 'warn');
    }
    refreshButton();
  });

  // ---------- 버전 표시 · 양식 내려받기 ----------
  $('version').textContent = 'v' + chrome.runtime.getManifest().version;

  function download(name, bytes) {
    var url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  $('dlBlank').addEventListener('click', function () {
    download('설문지_양식.xlsx', SurveyXlsx.buildTemplate(null));
    setMessage('빈 양식을 내려받았어요. 다운로드 폴더를 확인해 주세요.', 'ok');
  });
  $('dlExample').addEventListener('click', function () {
    download('설문지_양식_예시.xlsx', SurveyXlsx.buildTemplate(SURVEY_TEMPLATE.example));
    setMessage('예시가 들어 있는 양식을 내려받았어요.', 'ok');
  });

  // ---------- 파일 읽기 ----------
  function handleParsed(parsed, fileName) {
    spec = parsed;
    renderPreview(fileName);
    refreshButton();
  }

  function handleFile(file) {
    if (!file) return;
    setMessage('');
    spec = null;
    refreshButton();
    var isExcel = /\.xlsx$/i.test(file.name);
    var reader = new FileReader();
    reader.onload = async function () {
      try {
        handleParsed(isExcel ? await SurveyXlsx.parse(reader.result) : parseSurveyMarkdown(String(reader.result)), file.name);
      } catch (e) {
        $('preview').hidden = true;
        setMessage(e.message, 'err');
      }
    };
    reader.onerror = function () { setMessage('파일을 열 수 없어요.', 'err'); };
    if (isExcel) reader.readAsArrayBuffer(file);
    else reader.readAsText(file, 'utf-8');
  }

  function renderPreview(fileName) {
    var box = $('preview');
    var list = $('pvList');
    list.textContent = '';
    if (!spec || !spec.questions.length) {
      box.hidden = true;
      setMessage('문항을 찾지 못했어요. "**Q1. 질문**" 형식인지 확인해 주세요. (' + fileName + ')', 'err');
      spec = null;
      return;
    }
    box.hidden = false;
    $('pvTitle').textContent = spec.title || fileName;
    $('pvCount').textContent = spec.questions.length + '문항';
    var typeName = { single: '객관식', multi: '체크박스', text: '주관식' };
    spec.questions.forEach(function (q) {
      var li = document.createElement('li');
      li.appendChild(document.createTextNode(q.title));
      var tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = typeName[q.type] + (q.type !== 'text' ? ' ' + q.options.length + '개' : '') + (q.max ? ' · 최대 ' + q.max : '');
      li.appendChild(tag);
      if (q.required) {
        var req = document.createElement('span');
        req.className = 'tag req';
        req.textContent = '필수';
        li.appendChild(req);
      }
      list.appendChild(li);
    });
  }

  $('file').addEventListener('change', function (e) { handleFile(e.target.files && e.target.files[0]); });

  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (t) {
    drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (t) {
    drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); });
  });
  drop.addEventListener('drop', function (e) { handleFile(e.dataTransfer && e.dataTransfer.files[0]); });

  // ---------- 폼에 입력 ----------
  function send(tabId, message) {
    return new Promise(function (resolve, reject) {
      chrome.tabs.sendMessage(tabId, message, function (res) {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(res);
      });
    });
  }

  async function ensureContentScript(tabId) {
    try {
      await send(tabId, { type: 'JEJU_PING' });
    } catch (e) {
      // 확장 프로그램을 켜기 전에 열어 둔 탭이면 스크립트가 아직 없다. 직접 넣어 준다.
      await chrome.scripting.executeScript({ target: { tabId: tabId }, files: ['content.js'] });
      await send(tabId, { type: 'JEJU_PING' });
    }
  }

  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && msg.type === 'JEJU_PROGRESS') {
      setBar(msg.done, msg.total);
      setMessage(msg.text);
    }
  });

  $('run').addEventListener('click', async function () {
    if (!spec || !tab) return;
    running = true;
    refreshButton();
    setBar(0, spec.questions.length);
    setMessage('입력을 시작해요…');
    try {
      await ensureContentScript(tab.id);
      var res = await send(tab.id, { type: 'JEJU_FILL', spec: spec });
      if (res && res.ok) {
        setBar(res.count, res.count);
        setMessage('완료! 폼 화면에서 내용을 확인해 주세요. (' + res.count + '문항)', 'ok');
      } else {
        setMessage('입력 실패: ' + ((res && res.error) || '알 수 없는 오류'), 'err');
      }
    } catch (e) {
      setMessage('입력 실패: ' + e.message, 'err');
    }
    running = false;
    refreshButton();
  });
})();
