const KEY = 'air-chat-v1';
let state = load() || fresh();

function fresh(){
  return { convs: [], current: null, settings: { base: '', key: '', model: '' } };
}

function load(){
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.convs)) return null;
    if (!s.settings) s.settings = { base: '', key: '', model: '' };
    if (!s.convs.some(c => c.id === s.current)) s.current = s.convs[0] ? s.convs[0].id : null;
    return s;
  } catch (e) { return null; }
}

function save(){
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
}

function newConv(){
  const c = { id: Date.now().toString(36), title: '新对话', msgs: [] };
  state.convs.unshift(c);
  state.current = c.id;
  save(); render();
}

function el(tag, cls){ const e = document.createElement(tag); if (cls) e.className = cls; return e; }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>\"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }

function bubble(m){
  const wrap = el('div', 'msg ' + (m.role === 'user' ? 'me' : 'you'));
  const meta = el('div', 'meta');
  const time = new Date(m.at || Date.now()).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  meta.textContent = (m.role === 'user' ? '你' : '桉') + ' · ' + time;
  const b = el('div', 'bub');
  b.textContent = m.content || '';
  wrap.append(meta, b);
  return wrap;
}

function render(){
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = '';

  const c = state.convs.find(function(x){ return x.id === state.current; });

  const top = el('div', 'top');
  const brand = el('div', 'brand');
  brand.innerHTML = '<span class="dot"></span><div><small>Air</small><h1>' + (c ? esc(c.title) : 'Air') + '</h1></div>';
  const actions = el('div', 'row');

  const btnList = el('button', 'btn btn-outline');
  btnList.textContent = '对话';
  btnList.onclick = openList;

  const btnSet = el('button', 'btn btn-outline');
  btnSet.textContent = '设置';
  btnSet.onclick = openSettings;

  actions.append(btnList, btnSet);
  top.append(brand, actions);
  app.appendChild(top);

  if (!c){
    const empty = el('div', 'empty');
    empty.textContent = '还没有对话，点右上角「对话」里新建一个。';
    app.appendChild(empty);
    return;
  }

  const msgs = el('div', 'msgs');
  c.msgs.forEach(function(m){ msgs.appendChild(bubble(m)); });
  app.appendChild(msgs);

  const compose = el('div', 'compose');
  const ta = el('textarea');
  ta.rows = 1;
  ta.placeholder = '说点什么……';
  ta.oninput = function(){ ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; };
  const send = el('button', 'btn btn-primary');
  send.textContent = '发送';
  send.onclick = function(){ sendMsg(c, ta, send); };
  ta.onkeydown = function(e){
    if (e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); sendMsg(c, ta, send); }
  };
  compose.append(ta, send);
  app.appendChild(compose);

  msgs.scrollTop = msgs.scrollHeight;
}

async function sendMsg(c, ta, btn){
  const text = ta.value.trim();
  if (!text) return;
  const s = state.settings;
  if (!s.base || !s.model){ openSettings(); return; }

  c.msgs.push({ role: 'user', content: text, at: Date.now() });
  if (c.msgs.length === 1) c.title = text.slice(0, 16);
  ta.value = '';
  ta.style.height = 'auto';

  const reply = { role: 'assistant', content: '', at: Date.now() };
  c.msgs.push(reply);
  save();
  render();

  const btn2 = document.querySelector('.compose .btn-primary');
  if (btn2) btn2.disabled = true;

  try {
    const res = await fetch(s.base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + s.key
      },
      body: JSON.stringify({
        model: s.model,
        messages: c.msgs.slice(0, -1).map(function(m){ return { role: m.role, content: m.content }; }),
        stream: true
      })
    });

    if (!res.ok){
      let detail = '';
      try { detail = (await res.text()).slice(0, 300); } catch (e) {}
      throw new Error(res.status + ' ' + detail);
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';

    while (true){
      const r = await reader.read();
      if (r.done) break;
      buf += dec.decode(r.value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const raw of lines){
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          const delta = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
          if (delta){
            reply.content += delta;
            const nodes = document.querySelectorAll('.msgs .bub');
            const last = nodes[nodes.length - 1];
            if (last) last.textContent = reply.content;
          }
        } catch (e) {}
      }
    }

    if (!reply.content) reply.content = '（没有收到内容）';
    save();
    render();
  } catch (e){
    reply.content = '（请求失败：' + (e && e.message ? e.message : e) + '）';
    save();
    render();
  }
}

function openList(){
  const ov = el('div', 'overlay open');
  const p = el('div', 'panel');
  let html = '<h3>对话</h3><p>点一条继续聊。</p>';
  if (!state.convs.length){
    html += '<p class="muted">还没有对话。</p>';
  } else {
    html += '<div class="list">';
    state.convs.forEach(function(c){ html += '<button class="list-item" data-id="' + esc(c.id) + '">' + esc(c.title) + '</button>'; });
    html += '</div>';
  }
  html += '<div class="row"><button class="btn btn-outline" id="c-new">新对话</button><button class="btn btn-primary" id="c-close">关闭</button></div>';
  p.innerHTML = html;
  ov.appendChild(p);
  document.body.appendChild(ov);
  const close = function(){ ov.remove(); };
  p.querySelector('#c-close').onclick = close;
  p.querySelector('#c-new').onclick = function(){ close(); newConv(); };
  p.querySelectorAll('.list-item').forEach(function(b){
    b.onclick = function(){ state.current = b.dataset.id; close(); render(); };
  });
}

function openSettings(){
  const ov = el('div', 'overlay open');
  const p = el('div', 'panel');
  p.innerHTML = '<h3>设置</h3><p>填 OpenAI 兼容的接口，存在本机，不上传。</p>' +
    '<div class="fld"><label>接口地址 base URL</label><input id="s-base" placeholder="https://api.deepseek.com/v1" value="' + esc(state.settings.base) + '"></div>' +
    '<div class="fld"><label>API Key</label><input id="s-key" type="password" placeholder="sk-..." value="' + esc(state.settings.key) + '"></div>' +
    '<div class="fld"><label>模型</label><input id="s-model" placeholder="deepseek-chat" value="' + esc(state.settings.model) + '"></div>' +
    '<div class="row"><button class="btn btn-outline" id="s-cancel">取消</button><button class="btn btn-primary" id="s-ok">保存</button></div>';
  ov.appendChild(p);
  document.body.appendChild(ov);
  const close = function(){ ov.remove(); };
  p.querySelector('#s-cancel').onclick = close;
  p.querySelector('#s-ok').onclick = function(){
    state.settings.base = p.querySelector('#s-base').value.trim();
    state.settings.key = p.querySelector('#s-key').value.trim();
    state.settings.model = p.querySelector('#s-model').value.trim();
    save(); close(); render();
  };
}

if (!state.convs.length) newConv();
else render();
